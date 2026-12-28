import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../config/env.js';
import { ServiceUnavailableError } from '../utils/errors.js';

export type EmbeddingPurpose = 'document' | 'query';

export interface StructuredGenerationRequest<TSchema extends z.ZodTypeAny> {
  systemInstruction: string;
  input: string;
  jsonSchema: Record<string, unknown>;
  validator: TSchema;
  temperature?: number;
}

export interface StructuredGenerationResult<T> {
  data: T;
  model: string;
  totalTokens?: number;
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

export class GeminiAiProvider implements AiProvider {
  private client: GoogleGenAI | null = null;

  public isConfigured(): boolean {
    return Boolean(env.geminiApiKey);
  }

  private getClient(): GoogleGenAI {
    if (!env.geminiApiKey) {
      throw new ServiceUnavailableError(
        'GEMINI_API_KEY is not configured. Add a valid key to backend/.env to enable Gemini embeddings and AI legal research.'
      );
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: env.geminiApiKey });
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

    const response = await ai.models.embedContent({
      model,
      contents,
      config
    });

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

    const interaction = await ai.interactions.create({
      model: env.geminiModel,
      system_instruction: request.systemInstruction,
      input: request.input,
      store: false,
      generation_config: {
        temperature: request.temperature ?? 0.1
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: request.jsonSchema
      }
    });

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

    return {
      data: validated,
      model: env.geminiModel,
      totalTokens: interaction.usage?.total_tokens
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
