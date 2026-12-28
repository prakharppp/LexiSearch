import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  askLegalResearchQuestion,
  deleteUserConversation,
  getUserConversationById,
  listUserConversations
} from '../services/rag.service.js';

export const chatRouter = Router();

chatRouter.use(requireAuth);

const askSchema = z.object({
  question: z.string().trim().min(3, 'Please enter a research question').max(1500),
  conversationId: z.string().trim().min(1).optional(),
  documentIds: z.array(z.string().min(1)).max(20).optional(),
  documentType: z
    .enum(['judgment', 'statute', 'contract', 'regulation', 'brief', 'other'])
    .optional(),
  jurisdiction: z.string().trim().max(120).optional(),
  topK: z.coerce.number().int().min(2).max(10).default(6)
});

chatRouter.post('/ask', validate({ body: askSchema }), async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await askLegalResearchQuestion({
      ownerId: req.user!.id,
      ...req.body
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/conversations', async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversations = await listUserConversations(req.user!.id);
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/conversations/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const conversation = await getUserConversationById(req.params.id, req.user!.id);
    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

chatRouter.delete('/conversations/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    await deleteUserConversation(req.params.id, req.user!.id);
    res.json({ message: 'Conversation deleted' });
  } catch (err) {
    next(err);
  }
});
