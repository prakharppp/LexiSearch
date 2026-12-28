import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './db/mongoose.js';
import { logger } from './utils/logger.js';

async function bootstrap(): Promise<void> {
  if (env.jwtSecretEphemeral) {
    logger.warn(
      'JWT_SECRET is not set or uses a placeholder; using an ephemeral per-process secret for development'
    );
  }

  if (!env.isGeminiConfigured) {
    logger.warn(
      'GEMINI_API_KEY is not configured; AI generation and embedding endpoints will return 503 until configured'
    );
  }

  await connectDatabase(env.mongodbUri);

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info('LexiSearch API server started', {
      port: env.port,
      nodeEnv: env.nodeEnv,
      searchBackend: env.searchBackend,
      vectorBackend: env.vectorBackend,
      pdfProcessorMode: env.pdfProcessorMode
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('Received shutdown signal, closing server', { signal });
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start LexiSearch API server', {
    error: err instanceof Error ? err : { message: String(err) }
  });
  process.exit(1);
});
