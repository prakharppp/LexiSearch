import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose, { Types } from 'mongoose';
import { env } from '../config/env.js';
import { AuditActivityModel } from '../models/AuditActivity.js';
import { DocumentChunkModel, type IDocumentChunk } from '../models/DocumentChunk.js';
import {
  type ILegalDocument,
  LegalDocumentModel,
  type LegalDocumentType
} from '../models/LegalDocument.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { chunkCleanedPages, cleanPages } from './chunking.service.js';
import {
  type DocumentComparisonBaseline,
  buildBaselineComparison,
  extractLegalIntelligenceBaseline
} from './intelligence.service.js';
import { extractPdfFromBuffer, sha256Buffer } from './pdf.service.js';

export interface IndexHooks {
  onDocumentIndexed?: (document: ILegalDocument, chunks: IDocumentChunk[]) => Promise<{
    lexical: 'indexed' | 'failed';
    vector: 'indexed' | 'failed';
  }>;
  onDocumentDeleted?: (documentId: string, ownerId: string) => Promise<void>;
}

let registeredHooks: IndexHooks = {};

export function registerDocumentIndexHooks(hooks: IndexHooks): void {
  registeredHooks = hooks;
}

export interface UploadDocumentInput {
  ownerId: string;
  file: Express.Multer.File;
  title?: string;
  documentType?: LegalDocumentType;
  jurisdiction?: string;
  court?: string;
  caseCitation?: string;
  decisionDate?: string;
}

export async function ingestUploadedPdf(input: UploadDocumentInput): Promise<ILegalDocument> {
  const { ownerId, file } = input;
  const ownerObjectId = new Types.ObjectId(ownerId);

  await fs.mkdir(env.uploadDir, { recursive: true });
  const storedFilename = `${Date.now()}-${cryptoRandomHex(8)}.pdf`;
  const targetPath = path.join(env.uploadDir, storedFilename);

  const fileHash = sha256Buffer(file.buffer);
  const baseTitle =
    input.title?.trim() || file.originalname.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();

  const doc = await LegalDocumentModel.create({
    ownerId: ownerObjectId,
    title: baseTitle || 'Untitled Legal Document',
    originalFilename: file.originalname,
    storedFilename,
    fileSizeBytes: file.size,
    fileHash,
    mimeType: file.mimetype || 'application/pdf',
    documentType: input.documentType ?? 'other',
    jurisdiction: input.jurisdiction?.trim() || undefined,
    court: input.court?.trim() || undefined,
    caseCitation: input.caseCitation?.trim() || undefined,
    decisionDate: input.decisionDate?.trim() || undefined,
    processingStatus: 'uploaded',
    indexStatus: { lexical: 'pending', vector: 'pending' }
  });

  try {
    doc.processingStatus = 'extracting';
    await doc.save();

    const extracted = await extractPdfFromBuffer(file.buffer, file.originalname);
    await fs.writeFile(targetPath, file.buffer);

    const cleanedPages = cleanPages(extracted.pages);
    const totalChars = cleanedPages.reduce((acc, p) => acc + p.charCount, 0);
    if (totalChars === 0) {
      throw new BadRequestError(
        'No extractable text was found in this PDF (scanned image-only PDFs require OCR)'
      );
    }

    doc.processingStatus = 'chunking';
    await doc.save();

    const chunkDrafts = chunkCleanedPages(cleanedPages);
    const signals = extractLegalIntelligenceBaseline(cleanedPages, doc.title);

    if (!input.title?.trim() && signals.inferredTitle) {
      doc.title = signals.inferredTitle;
    }
    if (!input.documentType && signals.inferredDocumentType !== 'other') {
      doc.documentType = signals.inferredDocumentType;
    }
    doc.court = doc.court || signals.court;
    doc.caseCitation = doc.caseCitation || signals.caseCitation;
    doc.decisionDate = doc.decisionDate || signals.decisionDate;

    doc.pages = cleanedPages;
    doc.pageCount = extracted.pageCount;
    doc.wordCount = cleanedPages
      .map((p) => p.text.split(/\s+/).filter(Boolean).length)
      .reduce((a, b) => a + b, 0);
    doc.chunkCount = chunkDrafts.length;
    doc.intelligence = {
      summary: signals.summary,
      keyConcepts: signals.keyConcepts,
      importantSections: signals.importantSections,
      statutesReferenced: signals.statutesReferenced,
      parties: signals.parties,
      analysisMode: 'extractive',
      analyzedAt: new Date()
    };

    const chunkDocs = await DocumentChunkModel.insertMany(
      chunkDrafts.map((draft) => ({
        documentId: doc._id,
        ownerId: ownerObjectId,
        documentTitle: doc.title,
        documentType: doc.documentType,
        jurisdiction: doc.jurisdiction,
        chunkIndex: draft.chunkIndex,
        pageNumber: draft.pageNumber,
        pageStart: draft.pageStart,
        pageEnd: draft.pageEnd,
        sectionHeading: draft.sectionHeading,
        text: draft.text,
        tokenEstimate: draft.tokenEstimate,
        charStart: draft.charStart,
        charEnd: draft.charEnd
      }))
    );

    if (registeredHooks.onDocumentIndexed) {
      doc.processingStatus = 'indexing';
      await doc.save();
      const indexResult = await registeredHooks.onDocumentIndexed(doc, chunkDocs);
      doc.indexStatus = indexResult;
    }

    doc.processingStatus = 'ready';
    await doc.save();

    await AuditActivityModel.create({
      userId: ownerObjectId,
      actionType: 'document.upload',
      summary: `Uploaded and processed "${doc.title}" (${doc.pageCount} pages, ${doc.chunkCount} chunks)`,
      documentIds: [doc._id],
      metadata: {
        extractor: extracted.extractor,
        pageCount: doc.pageCount,
        chunkCount: doc.chunkCount
      }
    });

    return doc;
  } catch (err) {
    await fs.rm(targetPath, { force: true }).catch(() => undefined);
    await DocumentChunkModel.deleteMany({ documentId: doc._id }).catch(() => undefined);

    doc.processingStatus = 'failed';
    doc.processingError = err instanceof Error ? err.message : 'PDF processing failed';
    await doc.save().catch(() => undefined);

    throw err;
  }
}

function cryptoRandomHex(bytes: number): string {
  return Array.from({ length: bytes }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
}

export interface ListDocumentsFilter {
  ownerId: string;
  documentType?: LegalDocumentType;
  status?: string;
  jurisdiction?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export async function listUserDocuments(filter: ListDocumentsFilter) {
  const page = Math.max(1, filter.page ?? 1);
  const limit = Math.min(50, Math.max(1, filter.limit ?? 20));
  const query: Record<string, unknown> = {
    ownerId: new Types.ObjectId(filter.ownerId)
  };

  if (filter.documentType) query.documentType = filter.documentType;
  if (filter.status) query.processingStatus = filter.status;
  if (filter.jurisdiction) {
    query.jurisdiction = new RegExp(escapeRegex(filter.jurisdiction), 'i');
  }
  if (filter.search) {
    query.title = new RegExp(escapeRegex(filter.search), 'i');
  }

  const [items, total] = await Promise.all([
    LegalDocumentModel.find(query)
      .select('-pages')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    LegalDocumentModel.countDocuments(query)
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

export async function getUserDocumentById(documentId: string, ownerId: string) {
  assertValidObjectId(documentId, 'documentId');
  const doc = await LegalDocumentModel.findOne({
    _id: new Types.ObjectId(documentId),
    ownerId: new Types.ObjectId(ownerId)
  }).lean();

  if (!doc) {
    throw new NotFoundError('Legal document not found');
  }
  return doc;
}

export async function getDocumentChunks(
  documentId: string,
  ownerId: string,
  page = 1,
  limit = 25
) {
  assertValidObjectId(documentId, 'documentId');
  const docExists = await LegalDocumentModel.exists({
    _id: new Types.ObjectId(documentId),
    ownerId: new Types.ObjectId(ownerId)
  });

  if (!docExists) {
    throw new NotFoundError('Legal document not found');
  }

  const safePage = Math.max(1, page);
  const safeLimit = Math.min(100, Math.max(1, limit));

  const query = {
    documentId: new Types.ObjectId(documentId),
    ownerId: new Types.ObjectId(ownerId)
  };

  const [chunks, total] = await Promise.all([
    DocumentChunkModel.find(query)
      .sort({ chunkIndex: 1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    DocumentChunkModel.countDocuments(query)
  ]);

  return {
    chunks,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit))
    }
  };
}

export async function getDocumentPdfFilePath(
  documentId: string,
  ownerId: string
): Promise<{ filePath: string; originalFilename: string }> {
  assertValidObjectId(documentId, 'documentId');
  const doc = await LegalDocumentModel.findOne({
    _id: new Types.ObjectId(documentId),
    ownerId: new Types.ObjectId(ownerId)
  })
    .select('storedFilename originalFilename')
    .lean<{ storedFilename: string; originalFilename: string }>();

  if (!doc) {
    throw new NotFoundError('Legal document not found');
  }

  const resolvedUploadDir = path.resolve(env.uploadDir);
  const candidatePath = path.resolve(resolvedUploadDir, path.basename(doc.storedFilename));
  if (!candidatePath.startsWith(resolvedUploadDir + path.sep)) {
    throw new BadRequestError('Invalid stored file path');
  }

  try {
    await fs.access(candidatePath);
  } catch {
    throw new NotFoundError('Original PDF file is unavailable on disk');
  }

  return {
    filePath: candidatePath,
    originalFilename: doc.originalFilename
  };
}

export async function deleteUserDocument(documentId: string, ownerId: string): Promise<void> {
  assertValidObjectId(documentId, 'documentId');
  const doc = await LegalDocumentModel.findOne({
    _id: new Types.ObjectId(documentId),
    ownerId: new Types.ObjectId(ownerId)
  });

  if (!doc) {
    throw new NotFoundError('Legal document not found');
  }

  const storedPath = path.resolve(env.uploadDir, path.basename(doc.storedFilename));
  await fs.rm(storedPath, { force: true }).catch((err) => {
    logger.warn('Failed to remove document PDF from disk', {
      documentId,
      error: err instanceof Error ? err.message : String(err)
    });
  });

  await DocumentChunkModel.deleteMany({
    documentId: doc._id,
    ownerId: doc.ownerId
  });

  if (registeredHooks.onDocumentDeleted) {
    await registeredHooks.onDocumentDeleted(String(doc._id), ownerId).catch((err) => {
      logger.warn('Index cleanup hook reported an error', {
        documentId,
        error: err instanceof Error ? err.message : String(err)
      });
    });
  }

  const title = doc.title;
  await doc.deleteOne();

  await AuditActivityModel.create({
    userId: new Types.ObjectId(ownerId),
    actionType: 'document.delete',
    summary: `Deleted document "${title}"`,
    documentIds: [new Types.ObjectId(documentId)]
  });
}

export async function compareUserDocumentsBaseline(
  documentIds: string[],
  ownerId: string
): Promise<DocumentComparisonBaseline> {
  if (documentIds.length < 2 || documentIds.length > 5) {
    throw new BadRequestError('Select between 2 and 5 documents to compare');
  }
  for (const id of documentIds) {
    assertValidObjectId(id, 'documentIds');
  }

  const uniqueIds = [...new Set(documentIds)];
  const docs = await LegalDocumentModel.find({
    _id: { $in: uniqueIds.map((id) => new Types.ObjectId(id)) },
    ownerId: new Types.ObjectId(ownerId),
    processingStatus: 'ready'
  })
    .select('-pages')
    .lean();

  if (docs.length !== uniqueIds.length) {
    throw new NotFoundError('One or more selected documents were not found or are not ready');
  }

  await AuditActivityModel.create({
    userId: new Types.ObjectId(ownerId),
    actionType: 'intelligence.compare',
    summary: `Compared ${docs.length} legal documents`,
    documentIds: docs.map((d) => d._id)
  });

  return buildBaselineComparison(
    docs.map((d) => ({
      id: String(d._id),
      title: d.title,
      documentType: d.documentType,
      pageCount: d.pageCount,
      wordCount: d.wordCount,
      intelligence: d.intelligence
    }))
  );
}

function assertValidObjectId(id: string, field: string): void {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new BadRequestError(`Invalid identifier format for "${field}"`);
  }
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
