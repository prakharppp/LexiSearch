import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { getDashboardSummary } from '../services/dashboard.service.js';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

dashboardRouter.get('/summary', async (req: AuthenticatedRequest, res, next) => {
  try {
    const summary = await getDashboardSummary(req.user!.id);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});
