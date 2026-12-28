import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import { authRouter } from './routes/auth.routes.js';
import { chatRouter } from './routes/chat.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { documentsRouter } from './routes/documents.routes.js';
import { healthRouter } from './routes/health.routes.js';
import { searchRouter } from './routes/search.routes.js';
import { registerDocumentIndexHooks } from './services/document.service.js';
import { deleteDocumentFromIndexes, indexDocumentChunks } from './services/hybridSearch.service.js';

export function createApp(): express.Express {
  registerDocumentIndexHooks({
    onDocumentIndexed: indexDocumentChunks,
    onDocumentDeleted: deleteDocumentFromIndexes
  });

  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization']
    })
  );

  if (env.nodeEnv !== 'test') {
    app.use(morgan('tiny'));
  }

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));

  app.use('/api', apiRateLimiter);
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/search', searchRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/dashboard', dashboardRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
