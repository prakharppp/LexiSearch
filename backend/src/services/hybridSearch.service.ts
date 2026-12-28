import { env } from '../config/env.js';
import { AuditActivityModel } from '../models/AuditActivity.js';
import { DocumentChunkModel, type IDocumentChunk } from '../models/DocumentChunk.js';
import { type ILegalDocument, LegalDocumentModel } from '../models/LegalDocument.js';
import { NotFoundError, ServiceUnavailableError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { Types } from 'mongoose';
import { getAiProvider } from './gemini.service.js';
import {
  type KeywordSearchHit,
  buildSafeHighlightedSnippet,
  getKeywordSearchAdapter,
  tokenizeLegalText
} from './keywordSearch.service.js';
import { type VectorSearchHit, getVectorStoreAdapter } from './vectorStore.service.js';

export type SearchMode = 'hybrid' | 'keyword' | 'semantic';

export interface HybridSearchParams {
  ownerId: string;
  query: string;
  mode?: SearchMode;
  documentType?: string;
  jurisdiction?: string;
  documentIds?: string[];
  limit?: number;
  semanticWeight?: number;
  keywordWeight?: number;
  recordActivity?: boolean;
}

export interface HybridSearchResultItem {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  documentType: string;
  jurisdiction?: string;
  pageNumber: number;
  pageStart: number;
  pageEnd: number;
  sectionHeading?: string;
  text: string;
  highlight: string;
  hybridScore: number;
  lexicalScore?: number;
  semanticScore?: number;
  matchedBy: Array<'keyword' | 'semantic'>;
}

export interface HybridSearchResponse {
  query: string;
  requestedMode: SearchMode;
  effectiveMode: SearchMode | 'lexical-fallback';
  engines: {
    keywordBackend: 'local-bm25' | 'elasticsearch';
    vectorBackend: 'local-mongo-vector' | 'milvus';
  };
  notice?: string;
  results: HybridSearchResultItem[];
}

export async function indexDocumentChunks(
  document: ILegalDocument,
  chunks: IDocumentChunk[]
): Promise<{ lexical: 'indexed' | 'failed'; vector: 'indexed' | 'failed' }> {
  const keywordAdapter = getKeywordSearchAdapter();
  const vectorAdapter = getVectorStoreAdapter();
  const aiProvider = getAiProvider();

  let lexicalStatus: 'indexed' | 'failed' = 'failed';
  let vectorStatus: 'indexed' | 'failed' = 'failed';

  try {
    await keywordAdapter.indexChunks(
      chunks.map((c) => ({
        chunkId: String(c._id),
        documentId: String(document._id),
        ownerId: String(document.ownerId),
        documentTitle: document.title,
        documentType: document.documentType,
        jurisdiction: document.jurisdiction,
        pageNumber: c.pageNumber,
        pageStart: c.pageStart,
        pageEnd: c.pageEnd,
        sectionHeading: c.sectionHeading,
        text: c.text
      }))
    );
    lexicalStatus = 'indexed';
  } catch (err) {
    logger.error('Lexical indexing failed for document', {
      documentId: String(document._id),
      error: err instanceof Error ? err.message : String(err)
    });
  }

  if (aiProvider.isConfigured() && chunks.length > 0) {
    try {
      const vectors = await aiProvider.embedBatch(
        chunks.map((c) => ({
          text: c.text,
          title: c.sectionHeading ? `${document.title} - ${c.sectionHeading}` : document.title
        })),
        'document'
      );

      await vectorAdapter.upsertChunks(
        chunks.map((c, idx) => ({
          chunkId: String(c._id),
          documentId: String(document._id),
          ownerId: String(document.ownerId),
          documentTitle: document.title,
          documentType: document.documentType,
          jurisdiction: document.jurisdiction,
          pageNumber: c.pageNumber,
          pageStart: c.pageStart,
          pageEnd: c.pageEnd,
          sectionHeading: c.sectionHeading,
          text: c.text,
          embedding: vectors[idx],
          embeddingModel: env.geminiEmbeddingModel
        }))
      );
      vectorStatus = 'indexed';
    } catch (err) {
      logger.error('Vector embedding/indexing failed for document', {
        documentId: String(document._id),
        error: err instanceof Error ? err.message : String(err)
      });
    }
  } else {
    // Gemini API key not yet set; leave vectorStatus pending rather than failing document upload
    vectorStatus = 'failed';
  }

  return { lexical: lexicalStatus, vector: vectorStatus };
}

export async function deleteDocumentFromIndexes(documentId: string, ownerId: string): Promise<void> {
  await Promise.all([
    getKeywordSearchAdapter().deleteByDocument(documentId, ownerId),
    getVectorStoreAdapter().deleteByDocument(documentId, ownerId)
  ]);
}

export async function reindexUserDocument(documentId: string, ownerId: string) {
  const doc = await LegalDocumentModel.findOne({
    _id: new Types.ObjectId(documentId),
    ownerId: new Types.ObjectId(ownerId)
  });

  if (!doc) {
    throw new NotFoundError('Legal document not found');
  }

  const aiProvider = getAiProvider();
  if (!aiProvider.isConfigured()) {
    throw new ServiceUnavailableError(
      'GEMINI_API_KEY is not configured. Configure it before generating vector embeddings.'
    );
  }

  const chunks = await DocumentChunkModel.find({
    documentId: doc._id,
    ownerId: doc.ownerId
  }).sort({ chunkIndex: 1 });

  doc.processingStatus = 'indexing';
  await doc.save();

  const status = await indexDocumentChunks(doc, chunks);
  doc.indexStatus = status;
  doc.processingStatus = 'ready';
  await doc.save();

  return {
    documentId: String(doc._id),
    indexStatus: doc.indexStatus
  };
}

export function fuseHybridHits(
  keywordHits: KeywordSearchHit[],
  vectorHits: VectorSearchHit[],
  query: string,
  limit: number,
  semanticWeight = 0.55,
  keywordWeight = 0.45
): HybridSearchResultItem[] {
  const k = 60;
  const queryTerms = tokenizeLegalText(query);

  const combined = new Map<
    string,
    {
      chunkId: string;
      documentId: string;
      documentTitle: string;
      documentType: string;
      jurisdiction?: string;
      pageNumber: number;
      pageStart: number;
      pageEnd: number;
      sectionHeading?: string;
      text: string;
      highlight?: string;
      lexicalScore?: number;
      semanticScore?: number;
      rrfRaw: number;
      matchedBy: Set<'keyword' | 'semantic'>;
    }
  >();

  for (const hit of keywordHits) {
    const rrfContribution = keywordWeight * (1 / (k + hit.rank));
    combined.set(hit.chunkId, {
      chunkId: hit.chunkId,
      documentId: hit.documentId,
      documentTitle: hit.documentTitle,
      documentType: hit.documentType,
      jurisdiction: hit.jurisdiction,
      pageNumber: hit.pageNumber,
      pageStart: hit.pageStart,
      pageEnd: hit.pageEnd,
      sectionHeading: hit.sectionHeading,
      text: hit.text,
      highlight: hit.highlight,
      lexicalScore: hit.score,
      rrfRaw: rrfContribution,
      matchedBy: new Set(['keyword'])
    });
  }

  for (const hit of vectorHits) {
    const rrfContribution = semanticWeight * (1 / (k + hit.rank));
    const existing = combined.get(hit.chunkId);
    if (existing) {
      existing.semanticScore = hit.score;
      existing.rrfRaw += rrfContribution;
      existing.matchedBy.add('semantic');
    } else {
      combined.set(hit.chunkId, {
        chunkId: hit.chunkId,
        documentId: hit.documentId,
        documentTitle: hit.documentTitle,
        documentType: hit.documentType,
        jurisdiction: hit.jurisdiction,
        pageNumber: hit.pageNumber,
        pageStart: hit.pageStart,
        pageEnd: hit.pageEnd,
        sectionHeading: hit.sectionHeading,
        text: hit.text,
        semanticScore: hit.score,
        rrfRaw: rrfContribution,
        matchedBy: new Set(['semantic'])
      });
    }
  }

  const maxTheoreticalRrf = (semanticWeight + keywordWeight) / (k + 1);
  const results = [...combined.values()].map((item) => ({
    chunkId: item.chunkId,
    documentId: item.documentId,
    documentTitle: item.documentTitle,
    documentType: item.documentType,
    jurisdiction: item.jurisdiction,
    pageNumber: item.pageNumber,
    pageStart: item.pageStart,
    pageEnd: item.pageEnd,
    sectionHeading: item.sectionHeading,
    text: item.text,
    highlight: item.highlight ?? buildSafeHighlightedSnippet(item.text, queryTerms),
    hybridScore: Number(Math.min(1, item.rrfRaw / maxTheoreticalRrf).toFixed(4)),
    lexicalScore: item.lexicalScore,
    semanticScore: item.semanticScore,
    matchedBy: [...item.matchedBy]
  }));

  results.sort((a, b) => b.hybridScore - a.hybridScore);
  return results.slice(0, limit);
}

export async function executeHybridSearch(params: HybridSearchParams): Promise<HybridSearchResponse> {
  const requestedMode: SearchMode = params.mode ?? 'hybrid';
  const limit = Math.min(30, Math.max(1, params.limit ?? 8));
  const candidatePool = Math.min(40, limit * 2);

  const keywordAdapter = getKeywordSearchAdapter();
  const vectorAdapter = getVectorStoreAdapter();
  const aiProvider = getAiProvider();

  if (requestedMode === 'semantic' && !aiProvider.isConfigured()) {
    throw new ServiceUnavailableError(
      'GEMINI_API_KEY is required for semantic embedding search. Configure it in backend/.env or use keyword search.'
    );
  }

  let effectiveMode: HybridSearchResponse['effectiveMode'] = requestedMode;
  let notice: string | undefined;

  const runKeyword = requestedMode === 'keyword' || requestedMode === 'hybrid';
  const canRunSemantic =
    (requestedMode === 'semantic' || requestedMode === 'hybrid') && aiProvider.isConfigured();

  if (requestedMode === 'hybrid' && !aiProvider.isConfigured()) {
    effectiveMode = 'lexical-fallback';
    notice =
      'GEMINI_API_KEY is not configured; returning keyword (BM25) retrieval results without semantic vector fusion.';
  }

  const keywordPromise = runKeyword
    ? keywordAdapter.search({
        ownerId: params.ownerId,
        query: params.query,
        documentType: params.documentType,
        jurisdiction: params.jurisdiction,
        documentIds: params.documentIds,
        limit: candidatePool
      })
    : Promise.resolve<KeywordSearchHit[]>([]);

  const vectorPromise = canRunSemantic
    ? aiProvider
        .embedText(params.query, 'query')
        .then((queryVector) =>
          vectorAdapter.search({
            ownerId: params.ownerId,
            queryVector,
            documentType: params.documentType,
            jurisdiction: params.jurisdiction,
            documentIds: params.documentIds,
            limit: candidatePool
          })
        )
        .catch((err) => {
          if (requestedMode === 'semantic') throw err;
          effectiveMode = 'lexical-fallback';
          notice = 'Semantic embedding search unavailable; fell back to keyword retrieval.';
          logger.warn('Semantic search degraded to lexical fallback', {
            error: err instanceof Error ? err.message : String(err)
          });
          return [] as VectorSearchHit[];
        })
    : Promise.resolve<VectorSearchHit[]>([]);

  const [keywordHits, vectorHits] = await Promise.all([keywordPromise, vectorPromise]);

  const results = fuseHybridHits(
    keywordHits,
    vectorHits,
    params.query,
    limit,
    params.semanticWeight ?? 0.55,
    params.keywordWeight ?? 0.45
  );

  if (params.recordActivity !== false) {
    await AuditActivityModel.create({
      userId: new Types.ObjectId(params.ownerId),
      actionType: 'search.query',
      summary: `Executed ${effectiveMode} search (${results.length} hits)`,
      queryText: params.query.slice(0, 500),
      documentIds: [...new Set(results.map((r) => r.documentId))]
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id)),
      metadata: {
        requestedMode,
        effectiveMode,
        resultCount: results.length
      }
    });
  }

  return {
    query: params.query,
    requestedMode,
    effectiveMode,
    engines: {
      keywordBackend: keywordAdapter.backendName,
      vectorBackend: vectorAdapter.backendName
    },
    notice,
    results
  };
}
