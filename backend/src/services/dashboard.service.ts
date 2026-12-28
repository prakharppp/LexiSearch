import { Types } from 'mongoose';
import { AuditActivityModel } from '../models/AuditActivity.js';
import { ConversationModel } from '../models/Conversation.js';
import { DocumentChunkModel } from '../models/DocumentChunk.js';
import { LegalDocumentModel } from '../models/LegalDocument.js';
import { env } from '../config/env.js';
import { getAiProvider } from './gemini.service.js';

export async function getDashboardSummary(ownerId: string) {
  const ownerObjectId = new Types.ObjectId(ownerId);

  const [
    documents,
    chunkCount,
    conversationCount,
    recentActivities,
    recentSearches,
    actionCounts
  ] = await Promise.all([
    LegalDocumentModel.find({ ownerId: ownerObjectId })
      .select('title documentType processingStatus indexStatus pageCount wordCount chunkCount createdAt')
      .sort({ createdAt: -1 })
      .lean(),
    DocumentChunkModel.countDocuments({ ownerId: ownerObjectId }),
    ConversationModel.countDocuments({ ownerId: ownerObjectId }),
    AuditActivityModel.find({ ownerId: ownerObjectId })
      .sort({ createdAt: -1 })
      .limit(12)
      .lean(),
    AuditActivityModel.find({ ownerId: ownerObjectId, actionType: 'search.query' })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
    AuditActivityModel.aggregate<{ _id: string; count: number }>([
      { $match: { userId: ownerObjectId } },
      { $group: { _id: '$actionType', count: { $sum: 1 } } }
    ])
  ]);

  const byType: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  let totalPages = 0;
  let totalWords = 0;
  let lexicalIndexedDocs = 0;
  let vectorIndexedDocs = 0;

  for (const doc of documents) {
    byType[doc.documentType] = (byType[doc.documentType] ?? 0) + 1;
    byStatus[doc.processingStatus] = (byStatus[doc.processingStatus] ?? 0) + 1;
    totalPages += doc.pageCount ?? 0;
    totalWords += doc.wordCount ?? 0;
    if (doc.indexStatus?.lexical === 'indexed') lexicalIndexedDocs++;
    if (doc.indexStatus?.vector === 'indexed') vectorIndexedDocs++;
  }

  const activityBreakdown: Record<string, number> = {};
  for (const item of actionCounts) {
    activityBreakdown[item._id] = item.count;
  }

  return {
    overview: {
      totalDocuments: documents.length,
      readyDocuments: byStatus.ready ?? 0,
      failedDocuments: byStatus.failed ?? 0,
      totalPages,
      totalWords,
      totalChunks: chunkCount,
      totalConversations: conversationCount,
      totalSearches: activityBreakdown['search.query'] ?? 0,
      totalAiQuestions: activityBreakdown['chat.ask'] ?? 0,
      lexicalIndexedDocuments: lexicalIndexedDocs,
      vectorIndexedDocuments: vectorIndexedDocs
    },
    breakdown: {
      byDocumentType: byType,
      byProcessingStatus: byStatus,
      byActivityType: activityBreakdown
    },
    recentDocuments: documents.slice(0, 5).map((d) => ({
      id: String(d._id),
      title: d.title,
      documentType: d.documentType,
      processingStatus: d.processingStatus,
      indexStatus: d.indexStatus,
      pageCount: d.pageCount,
      chunkCount: d.chunkCount,
      createdAt: d.createdAt
    })),
    recentSearches: recentSearches.map((s) => ({
      id: String(s._id),
      queryText: s.queryText ?? '',
      summary: s.summary,
      metadata: s.metadata,
      createdAt: s.createdAt
    })),
    recentActivity: recentActivities.map((a) => ({
      id: String(a._id),
      actionType: a.actionType,
      summary: a.summary,
      queryText: a.queryText,
      createdAt: a.createdAt
    })),
    runtimeStatus: {
      searchBackend: env.searchBackend,
      vectorBackend: env.vectorBackend,
      pdfProcessorMode: env.pdfProcessorMode,
      geminiConfigured: getAiProvider().isConfigured(),
      geminiModel: env.geminiModel,
      embeddingModel: env.geminiEmbeddingModel
    }
  };
}
