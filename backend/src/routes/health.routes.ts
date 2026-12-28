import { Router } from 'express';
import { env } from '../config/env.js';
import { getDatabaseStatus } from '../db/mongoose.js';
import { getAiProvider } from '../services/gemini.service.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'lexisearch-api',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime())
  });
});

healthRouter.get('/ready', (_req, res) => {
  const dbStatus = getDatabaseStatus();
  const isReady = dbStatus === 'connected';

  res.status(isReady ? 200 : 503).json({
    status: isReady ? 'ready' : 'degraded',
    database: {
      status: dbStatus
    },
    engines: {
      searchBackend: env.searchBackend,
      vectorBackend: env.vectorBackend,
      pdfProcessorMode: env.pdfProcessorMode,
      geminiConfigured: getAiProvider().isConfigured(),
      geminiModel: env.geminiModel,
      embeddingModel: env.geminiEmbeddingModel,
      embeddingDimensions: env.geminiEmbeddingDimensions
    },
    disclaimer:
      'LexiSearch is an educational AI legal research assistant. Outputs do not constitute professional legal advice.'
  });
});
