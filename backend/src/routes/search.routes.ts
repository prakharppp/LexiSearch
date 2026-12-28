import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { executeHybridSearch } from '../services/hybridSearch.service.js';

export const searchRouter = Router();

searchRouter.use(requireAuth);

const searchBodySchema = z.object({
  query: z.string().trim().min(1, 'Search query is required').max(500),
  mode: z.enum(['hybrid', 'keyword', 'semantic']).default('hybrid'),
  documentType: z
    .enum(['judgment', 'statute', 'contract', 'regulation', 'brief', 'other'])
    .optional(),
  jurisdiction: z.string().trim().max(120).optional(),
  documentIds: z.array(z.string().min(1)).max(20).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
  semanticWeight: z.coerce.number().min(0).max(1).optional(),
  keywordWeight: z.coerce.number().min(0).max(1).optional()
});

searchRouter.post(
  '/',
  validate({ body: searchBodySchema }),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await executeHybridSearch({
        ownerId: req.user!.id,
        ...req.body
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);
