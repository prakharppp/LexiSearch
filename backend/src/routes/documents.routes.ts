import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { pdfUploadMiddleware } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import {
  compareUserDocumentsBaseline,
  deleteUserDocument,
  getDocumentChunks,
  getDocumentPdfFilePath,
  getUserDocumentById,
  ingestUploadedPdf,
  listUserDocuments
} from '../services/document.service.js';
import { reindexUserDocument } from '../services/hybridSearch.service.js';
import {
  analyzeDocumentWithGemini,
  compareDocumentsWithGemini
} from '../services/intelligence.service.js';
import { BadRequestError } from '../utils/errors.js';

export const documentsRouter = Router();

documentsRouter.use(requireAuth);

const documentTypeEnum = z.enum([
  'judgment',
  'statute',
  'contract',
  'regulation',
  'brief',
  'other'
]);

const uploadMetadataSchema = z.object({
  title: z.string().trim().max(250).optional(),
  documentType: documentTypeEnum.optional(),
  jurisdiction: z.string().trim().max(120).optional(),
  court: z.string().trim().max(160).optional(),
  caseCitation: z.string().trim().max(160).optional(),
  decisionDate: z.string().trim().max(64).optional()
});

const listQuerySchema = z.object({
  documentType: documentTypeEnum.optional(),
  status: z.enum(['uploaded', 'extracting', 'chunking', 'indexing', 'ready', 'failed']).optional(),
  jurisdiction: z.string().trim().max(120).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});

const chunksQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

const compareBodySchema = z.object({
  documentIds: z.array(z.string().min(1)).min(2).max(5),
  mode: z.enum(['extractive', 'ai']).default('extractive')
});

documentsRouter.post(
  '/upload',
  pdfUploadMiddleware.single('file'),
  validate({ body: uploadMetadataSchema }),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.file) {
        throw new BadRequestError('A PDF file is required in form field "file"');
      }
      const doc = await ingestUploadedPdf({
        ownerId: req.user!.id,
        file: req.file,
        title: req.body.title,
        documentType: req.body.documentType,
        jurisdiction: req.body.jurisdiction,
        court: req.body.court,
        caseCitation: req.body.caseCitation,
        decisionDate: req.body.decisionDate
      });

      res.status(201).json({
        document: {
          id: String(doc._id),
          title: doc.title,
          originalFilename: doc.originalFilename,
          fileSizeBytes: doc.fileSizeBytes,
          documentType: doc.documentType,
          jurisdiction: doc.jurisdiction,
          court: doc.court,
          caseCitation: doc.caseCitation,
          decisionDate: doc.decisionDate,
          processingStatus: doc.processingStatus,
          indexStatus: doc.indexStatus,
          pageCount: doc.pageCount,
          wordCount: doc.wordCount,
          chunkCount: doc.chunkCount,
          intelligence: doc.intelligence,
          createdAt: doc.createdAt
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

documentsRouter.get(
  '/',
  validate({ query: listQuerySchema }),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const query = req.query as unknown as z.infer<typeof listQuerySchema>;
      const result = await listUserDocuments({
        ownerId: req.user!.id,
        documentType: query.documentType,
        status: query.status,
        jurisdiction: query.jurisdiction,
        search: query.search,
        page: query.page,
        limit: query.limit
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

documentsRouter.post(
  '/compare',
  validate({ body: compareBodySchema }),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const result =
        req.body.mode === 'ai'
          ? await compareDocumentsWithGemini(req.body.documentIds, req.user!.id)
          : await compareUserDocumentsBaseline(req.body.documentIds, req.user!.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

documentsRouter.post('/:id/analyze', async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await analyzeDocumentWithGemini(req.params.id, req.user!.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

documentsRouter.post('/:id/reindex', async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await reindexUserDocument(req.params.id, req.user!.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

documentsRouter.get('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const document = await getUserDocumentById(req.params.id, req.user!.id);
    res.json({ document });
  } catch (err) {
    next(err);
  }
});

documentsRouter.get(
  '/:id/chunks',
  validate({ query: chunksQuerySchema }),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const query = req.query as unknown as z.infer<typeof chunksQuerySchema>;
      const result = await getDocumentChunks(
        req.params.id,
        req.user!.id,
        query.page,
        query.limit
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

documentsRouter.get('/:id/file', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { filePath, originalFilename } = await getDocumentPdfFilePath(
      req.params.id,
      req.user!.id
    );
    const safeDownloadName = originalFilename.replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName}"`);
    res.sendFile(filePath);
  } catch (err) {
    next(err);
  }
});

documentsRouter.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    await deleteUserDocument(req.params.id, req.user!.id);
    res.status(200).json({ message: 'Document and indexed chunks deleted' });
  } catch (err) {
    next(err);
  }
});
