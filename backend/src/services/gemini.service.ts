import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  GatewayTimeoutError,
  ServiceUnavailableError,
  TooManyRequestsError
} from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export type EmbeddingPurpose = 'document' | 'query';
export type ThinkingLevelOption = 'minimal' | 'low' | 'medium' | 'high';

export interface StructuredGenerationRequest<TSchema extends z.ZodTypeAny> {
  systemInstruction: string;
  input: string;
  jsonSchema: Record<string, unknown>;
  validator: TSchema;
  temperature?: number;
  useFastModel?: boolean;
  thinkingLevel?: ThinkingLevelOption | 'default';
  timeoutMs?: number;
  /** Absolute epoch ms deadline shared across retrieval, retries, and generation. */
  deadlineAt?: number;
}

export interface StructuredGenerationResult<T> {
  data: T;
  model: string;
  totalTokens?: number;
  latencyMs?: number;
}

export interface AiProvider {
  isConfigured(): boolean;
  embedText(text: string, purpose: EmbeddingPurpose, title?: string): Promise<number[]>;
  embedBatch(
    items: Array<{ text: string; title?: string }>,
    purpose: EmbeddingPurpose
  ): Promise<number[][]>;
  generateStructured<TSchema extends z.ZodTypeAny>(
    request: StructuredGenerationRequest<TSchema>
  ): Promise<StructuredGenerationResult<z.infer<TSchema>>>;
}

export function normalizeVector(vector: number[]): number[] {
  let sumSq = 0;
  for (const val of vector) {
    sumSq += val * val;
  }
  if (sumSq === 0) return vector.slice();
  const norm = Math.sqrt(sumSq);
  return vector.map((val) => val / norm);
}

const MINIMAL_THINKING_SUPPORTED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
  'gemini-3-flash-preview'
];

const LOW_PLUS_THINKING_SUPPORTED_MODELS = [
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-4-neon',
  'gemini-4-hydrogen',
  'gemini-3.8-flash'
];

/**
 * Returns a model-supported thinking_level or undefined when a model (e.g. gemini-helium
 * or an unknown model ID) should use its server-side default without passing thinking_level.
 */
export function resolveThinkingLevel(
  model: string,
  requested?: ThinkingLevelOption | 'default'
): ThinkingLevelOption | undefined {
  const effective = requested ?? env.geminiThinkingLevel;
  if (effective === 'default') return undefined;

  const lower = model.trim().toLowerCase();
  if (MINIMAL_THINKING_SUPPORTED_MODELS.some((m) => lower.startsWith(m))) {
    return effective;
  }
  if (LOW_PLUS_THINKING_SUPPORTED_MODELS.some((m) => lower.startsWith(m))) {
    return effective === 'minimal' ? 'low' : effective;
  }

  // Models such as gemini-helium reject explicit thinking_level parameters.
  return undefined;
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    const msg = String(err ?? '').toLowerCase();
    return /\b429\b|resource_exhausted|quota|rate limit|too many requests/.test(msg);
  }
  const maybe = err as { status?: number; statusCode?: number; code?: number | string; message?: string };
  if (maybe.status === 429 || maybe.statusCode === 429 || maybe.code === 429) {
    return true;
  }
  const text = `${String(maybe.code ?? '')} ${maybe.message ?? ''}`.toLowerCase();
  return /\b429\b|resource_exhausted|quota|rate limit|too many requests/.test(text);
}

export function mapGeminiError(err: unknown, model: string): Error {
  if (err instanceof GatewayTimeoutError || err instanceof TooManyRequestsError || err instanceof ServiceUnavailableError) {
    return err;
  }
  if (isQuotaOrRateLimitError(err)) {
    return new TooManyRequestsError(
      `Gemini API quota or rate limit exceeded for model "${model}". Please wait for the quota to reset or configure a different GEMINI_MODEL in backend/.env.`
    );
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/abort|timeout|deadline exceeded/i.test(msg)) {
    return new GatewayTimeoutError(
      `Gemini request (${model}) timed out before completing.`
    );
  }
  return err instanceof Error ? err : new ServiceUnavailableError(msg);
}

export function computeRemainingDeadlineMs(
  deadlineAt: number | undefined,
  fallbackTimeoutMs: number,
  label: string
): number {
  if (deadlineAt === undefined) {
    return fallbackTimeoutMs;
  }
  const remaining = deadlineAt - Date.now();
  if (remaining < 1500) {
    throw new GatewayTimeoutError(
      `${label} exceeded the overall request deadline before completing.`
    );
  }
  return Math.min(fallbackTimeoutMs, remaining);
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  if (timeoutMs <= 0) {
    throw new GatewayTimeoutError(
      `${label} exceeded the overall request deadline before starting.`
    );
  }
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new GatewayTimeoutError(
              `${label} exceeded the ${Math.round(timeoutMs / 1000)}s timeout. Try again or switch to a faster model/lower thinking level.`
            )
          );
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class GeminiAiProvider implements AiProvider {
  private client: GoogleGenAI | null = null;
  private clientTimeoutMs: number | null = null;

  public isConfigured(): boolean {
    return Boolean(env.geminiApiKey);
  }

  private getClient(): GoogleGenAI {
    if (!env.geminiApiKey) {
      throw new ServiceUnavailableError(
        'GEMINI_API_KEY is not configured. Add a valid key to backend/.env to enable Gemini embeddings and AI legal research.'
      );
    }
    if (!this.client || this.clientTimeoutMs !== env.geminiTimeoutMs) {
      this.client = new GoogleGenAI({
        apiKey: env.geminiApiKey,
        httpOptions: { timeout: env.geminiTimeoutMs }
      });
      this.clientTimeoutMs = env.geminiTimeoutMs;
    }
    return this.client;
  }

  public async embedText(
    text: string,
    purpose: EmbeddingPurpose,
    title?: string
  ): Promise<number[]> {
    const ai = this.getClient();
    const model = env.geminiEmbeddingModel;
    const dimensions = env.geminiEmbeddingDimensions;
    const isEmbeddings2 = model.startsWith('gemini-embedding-2');

    let contents: string;
    const config: Record<string, unknown> = {
      outputDimensionality: dimensions
    };

    if (isEmbeddings2) {
      contents =
        purpose === 'query'
          ? `task: question answering | query: ${text}`
          : title
            ? `title: ${title} | text: ${text}`
            : text;
    } else {
      contents = text;
      config.taskType = purpose === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT';
      if (purpose === 'document' && title) {
        config.title = title;
      }
    }

    const embedTimeoutMs = Math.min(env.geminiTimeoutMs, 20000);
    let response;
    try {
      response = await withTimeout(
        ai.models.embedContent({ model, contents, config }),
        embedTimeoutMs,
        'Gemini embedding request'
      );
    } catch (err) {
      throw mapGeminiError(err, model);
    }

    const values = response.embeddings?.[0]?.values;
    if (!values || values.length === 0) {
      throw new ServiceUnavailableError('Gemini embedding endpoint returned an empty embedding vector');
    }

    return dimensions < 3072 || !isEmbeddings2 ? normalizeVector(values) : values;
  }

  public async embedBatch(
    items: Array<{ text: string; title?: string }>,
    purpose: EmbeddingPurpose
  ): Promise<number[][]> {
    const results: number[][] = new Array(items.length);
    const concurrency = 4;
    let cursor = 0;

    const worker = async () => {
      while (cursor < items.length) {
        const index = cursor++;
        const item = items[index];
        results[index] = await this.embedText(item.text, purpose, item.title);
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
    return results;
  }

  public async generateStructured<TSchema extends z.ZodTypeAny>(
    request: StructuredGenerationRequest<TSchema>
  ): Promise<StructuredGenerationResult<z.infer<TSchema>>> {
    const ai = this.getClient();
    const model = request.useFastModel ? env.geminiFastModel : env.geminiModel;
    const baseTimeoutMs = request.timeoutMs ?? env.geminiTimeoutMs;
    const deadlineAt = request.deadlineAt ?? Date.now() + baseTimeoutMs;
    const thinkingLevel = resolveThinkingLevel(
      model,
      request.thinkingLevel ?? (request.useFastModel ? 'minimal' : undefined)
    );

    const startedAt = Date.now();

    const invoke = async (includeThinkingLevel: boolean) => {
      const remainingMs = computeRemainingDeadlineMs(
        deadlineAt,
        baseTimeoutMs,
        `Gemini request (${model})`
      );

      const generationConfig: Record<string, unknown> = {
        temperature: request.temperature ?? 0.1
      };
      if (includeThinkingLevel && thinkingLevel) {
        generationConfig.thinking_level = thinkingLevel;
      }

      return withTimeout(
        ai.interactions.create({
          model,
          system_instruction: request.systemInstruction,
          input: request.input,
          store: false,
          generation_config: generationConfig,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: request.jsonSchema
          }
        }),
        remainingMs,
        `Gemini request (${model})`
      );
    };

    let interaction;
    try {
      interaction = await invoke(Boolean(thinkingLevel));
    } catch (err) {
      if (err instanceof GatewayTimeoutError || isQuotaOrRateLimitError(err)) {
        throw mapGeminiError(err, model);
      }
      const msg = err instanceof Error ? err.message : String(err);
      const isThinkingUnsupported =
        Boolean(thinkingLevel) &&
        /thinking_level|thinking level|unsupported|INVALID_ARGUMENT/i.test(msg);

      if (isThinkingUnsupported) {
        logger.warn('Model rejected thinking_level; retrying once within remaining deadline', {
          model,
          thinkingLevel,
          remainingMs: Math.max(0, deadlineAt - Date.now())
        });
        try {
          interaction = await invoke(false);
        } catch (retryErr) {
          throw mapGeminiError(retryErr, model);
        }
      } else {
        throw mapGeminiError(err, model);
      }
    }

    const latencyMs = Date.now() - startedAt;
    const rawText = interaction.output_text;
    if (!rawText) {
      throw new ServiceUnavailableError('Gemini interaction returned no text output');
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new ServiceUnavailableError('Gemini returned invalid JSON for structured response');
    }

    const validated = request.validator.parse(parsedJson);

    logger.info('Gemini structured generation completed', {
      model,
      thinkingLevel: thinkingLevel ?? 'default',
      latencyMs,
      totalTokens: interaction.usage?.total_tokens
    });

    return {
      data: validated,
      model,
      totalTokens: interaction.usage?.total_tokens,
      latencyMs
    };
  }
}

let activeAiProvider: AiProvider = new GeminiAiProvider();

export function getAiProvider(): AiProvider {
  return activeAiProvider;
}

export function setAiProviderForTesting(provider: AiProvider): void {
  activeAiProvider = provider;
}

export function resetAiProvider(): void {
  activeAiProvider = new GeminiAiProvider();
}
