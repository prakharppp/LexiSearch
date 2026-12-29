import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  dotenv.config();
  dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });
}

const PLACEHOLDER_SECRET_PREFIXES = ['replace-with', 'your-', 'changeme', 'example'];

function isPlaceholder(val?: string): boolean {
  if (!val) return true;
  const trimmed = val.trim().toLowerCase();
  if (!trimmed) return true;
  return PLACEHOLDER_SECRET_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/lexisearch'),
  JWT_SECRET: z.string().optional(),
  JWT_EXPIRES_IN: z.string().default('7d'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_FAST_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_THINKING_LEVEL: z
    .enum(['minimal', 'low', 'medium', 'high', 'default'])
    .default('minimal'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(5000).max(55000).default(40000),
  GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  GEMINI_EMBEDDING_DIMENSIONS: z.coerce.number().int().min(128).max(3072).default(768),
  SEARCH_BACKEND: z.enum(['local', 'elasticsearch']).default('local'),
  VECTOR_BACKEND: z.enum(['local', 'milvus']).default('local'),
  PDF_PROCESSOR_MODE: z.enum(['local', 'python-service']).default('local'),
  ELASTICSEARCH_URL: z.string().default('http://127.0.0.1:9200'),
  MILVUS_ADDRESS: z.string().default('127.0.0.1:19530'),
  PDF_PROCESSOR_URL: z.string().default('http://127.0.0.1:8001'),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_FILE_SIZE_MB: z.coerce.number().int().min(1).max(100).default(20)
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  corsOrigins: string[];
  mongodbUri: string;
  jwtSecret: string;
  jwtSecretEphemeral: boolean;
  jwtExpiresIn: string;
  geminiApiKey?: string;
  isGeminiConfigured: boolean;
  geminiModel: string;
  geminiFastModel: string;
  geminiThinkingLevel: 'minimal' | 'low' | 'medium' | 'high' | 'default';
  geminiTimeoutMs: number;
  geminiEmbeddingModel: string;
  geminiEmbeddingDimensions: number;
  searchBackend: 'local' | 'elasticsearch';
  vectorBackend: 'local' | 'milvus';
  pdfProcessorMode: 'local' | 'python-service';
  elasticsearchUrl: string;
  milvusAddress: string;
  pdfProcessorUrl: string;
  uploadDir: string;
  maxFileSizeBytes: number;
}

export function loadEnv(input: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = rawEnvSchema.parse(input);

  const hasValidJwt = Boolean(
    parsed.JWT_SECRET && parsed.JWT_SECRET.trim().length >= 32 && !isPlaceholder(parsed.JWT_SECRET)
  );

  if (parsed.NODE_ENV === 'production' && !hasValidJwt) {
    throw new Error(
      'FATAL: JWT_SECRET must be set to a non-placeholder value of at least 32 characters in production.'
    );
  }

  const jwtSecret = hasValidJwt
    ? parsed.JWT_SECRET!.trim()
    : crypto.randomBytes(48).toString('hex');

  const geminiApiKey = !isPlaceholder(parsed.GEMINI_API_KEY)
    ? parsed.GEMINI_API_KEY!.trim()
    : undefined;

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    corsOrigins: parsed.CORS_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    mongodbUri: parsed.MONGODB_URI,
    jwtSecret,
    jwtSecretEphemeral: !hasValidJwt,
    jwtExpiresIn: parsed.JWT_EXPIRES_IN,
    geminiApiKey,
    isGeminiConfigured: Boolean(geminiApiKey),
    geminiModel: parsed.GEMINI_MODEL,
    geminiFastModel: parsed.GEMINI_FAST_MODEL,
    geminiThinkingLevel: parsed.GEMINI_THINKING_LEVEL,
    geminiTimeoutMs: parsed.GEMINI_TIMEOUT_MS,
    geminiEmbeddingModel: parsed.GEMINI_EMBEDDING_MODEL,
    geminiEmbeddingDimensions: parsed.GEMINI_EMBEDDING_DIMENSIONS,
    searchBackend: parsed.SEARCH_BACKEND,
    vectorBackend: parsed.VECTOR_BACKEND,
    pdfProcessorMode: parsed.PDF_PROCESSOR_MODE,
    elasticsearchUrl: parsed.ELASTICSEARCH_URL,
    milvusAddress: parsed.MILVUS_ADDRESS,
    pdfProcessorUrl: parsed.PDF_PROCESSOR_URL,
    uploadDir: path.resolve(parsed.UPLOAD_DIR),
    maxFileSizeBytes: parsed.MAX_FILE_SIZE_MB * 1024 * 1024
  };
}

export const env: AppConfig = loadEnv();
