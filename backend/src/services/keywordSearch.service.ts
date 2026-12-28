import { Client as ElasticsearchClient } from '@elastic/elasticsearch';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { DocumentChunkModel } from '../models/DocumentChunk.js';

export interface IndexedChunkDocument {
  chunkId: string;
  documentId: string;
  ownerId: string;
  documentTitle: string;
  documentType: string;
  jurisdiction?: string;
  pageNumber: number;
  pageStart: number;
  pageEnd: number;
  sectionHeading?: string;
  text: string;
}

export interface KeywordSearchQuery {
  ownerId: string;
  query: string;
  documentType?: string;
  jurisdiction?: string;
  documentIds?: string[];
  limit?: number;
}

export interface KeywordSearchHit {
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
  score: number;
  rank: number;
}

export interface KeywordSearchAdapter {
  readonly backendName: 'local-bm25' | 'elasticsearch';
  ensureReady(): Promise<void>;
  indexChunks(chunks: IndexedChunkDocument[]): Promise<void>;
  deleteByDocument(documentId: string, ownerId: string): Promise<void>;
  search(params: KeywordSearchQuery): Promise<KeywordSearchHit[]>;
}

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have', 'he',
  'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'to', 'was', 'were', 'will',
  'with', 'this', 'these', 'those', 'their', 'they', 'we', 'you', 'your', 'which', 'what',
  'who', 'whom', 'where', 'when', 'why', 'how', 'can', 'could', 'would', 'should', 'shall'
]);

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function tokenizeLegalText(text: string): string[] {
  const rawTokens = text.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
  return rawTokens.filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

export function buildSafeHighlightedSnippet(
  text: string,
  queryTerms: string[],
  maxLength = 340
): string {
  const normalizedTerms = [...new Set(queryTerms.filter((t) => t.length >= 2))];
  if (normalizedTerms.length === 0) {
    return escapeHtml(text.slice(0, maxLength)) + (text.length > maxLength ? '...' : '');
  }

  const lower = text.toLowerCase();
  let bestStart = 0;
  let bestHits = -1;

  // Slide window over candidate match positions to center the snippet on highest keyword density
  const step = 60;
  for (let start = 0; start < Math.max(1, text.length - Math.floor(maxLength / 2)); start += step) {
    const windowSlice = lower.slice(start, start + maxLength);
    let hits = 0;
    for (const term of normalizedTerms) {
      if (windowSlice.includes(term)) hits++;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestStart = start;
    }
  }

  // Snap start back to word boundary if mid-document
  if (bestStart > 0) {
    const nextSpace = text.indexOf(' ', bestStart);
    if (nextSpace !== -1 && nextSpace - bestStart < 30) {
      bestStart = nextSpace + 1;
    }
  }

  const rawSlice = text.slice(bestStart, bestStart + maxLength);
  const escaped = escapeHtml(rawSlice);

  const escapedPattern = normalizedTerms
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  const regex = new RegExp(`\\b(${escapedPattern})\\b`, 'gi');
  const highlighted = escaped.replace(regex, '<mark>$1</mark>');

  const prefix = bestStart > 0 ? '...' : '';
  const suffix = bestStart + maxLength < text.length ? '...' : '';
  return `${prefix}${highlighted}${suffix}`;
}

export class LocalBm25KeywordAdapter implements KeywordSearchAdapter {
  public readonly backendName = 'local-bm25' as const;

  public async ensureReady(): Promise<void> {
    // Uses MongoDB DocumentChunk collection directly; no separate daemon needed.
  }

  public async indexChunks(_chunks: IndexedChunkDocument[]): Promise<void> {
    // Chunks are already persisted in DocumentChunkModel during ingestion.
  }

  public async deleteByDocument(_documentId: string, _ownerId: string): Promise<void> {
    // Chunks are deleted by document.service.ts from DocumentChunkModel.
  }

  public async search(params: KeywordSearchQuery): Promise<KeywordSearchHit[]> {
    const limit = Math.min(50, Math.max(1, params.limit ?? 10));
    const queryTerms = tokenizeLegalText(params.query);
    if (queryTerms.length === 0) {
      return [];
    }

    const filter: Record<string, unknown> = {
      ownerId: new Types.ObjectId(params.ownerId)
    };
    if (params.documentType) {
      filter.documentType = params.documentType;
    }
    if (params.jurisdiction) {
      filter.jurisdiction = new RegExp(
        params.jurisdiction.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i'
      );
    }
    if (params.documentIds && params.documentIds.length > 0) {
      filter.documentId = {
        $in: params.documentIds
          .filter((id) => Types.ObjectId.isValid(id))
          .map((id) => new Types.ObjectId(id))
      };
    }

    const candidates = await DocumentChunkModel.find(filter)
      .select('documentId documentTitle documentType jurisdiction pageNumber pageStart pageEnd sectionHeading text')
      .lean();

    if (candidates.length === 0) return [];

    const docTokensList = candidates.map((doc) => {
      const combined = `${doc.documentTitle ?? ''} ${doc.sectionHeading ?? ''} ${doc.text}`;
      const tokens = tokenizeLegalText(combined);
      const tf = new Map<string, number>();
      for (const token of tokens) {
        tf.set(token, (tf.get(token) ?? 0) + 1);
      }
      return { doc, tokens, tf };
    });

    const totalDocs = docTokensList.length;
    const avgDocLen =
      docTokensList.reduce((sum, item) => sum + item.tokens.length, 0) / Math.max(1, totalDocs);

    const uniqueQueryTerms = [...new Set(queryTerms)];
    const docFreq = new Map<string, number>();
    for (const term of uniqueQueryTerms) {
      let count = 0;
      for (const item of docTokensList) {
        if (item.tf.has(term)) count++;
      }
      docFreq.set(term, count);
    }

    const k1 = 1.5;
    const b = 0.75;
    const normalizedPhrase = params.query.trim().toLowerCase();

    const scored: Array<Omit<KeywordSearchHit, 'rank'>> = [];

    for (const item of docTokensList) {
      let bm25Score = 0;
      const docLen = Math.max(1, item.tokens.length);

      for (const term of uniqueQueryTerms) {
        const tf = item.tf.get(term) ?? 0;
        if (tf === 0) continue;
        const df = docFreq.get(term) ?? 0;
        const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
        const numerator = tf * (k1 + 1);
        const denominator = tf + k1 * (1 - b + (b * docLen) / avgDocLen);
        bm25Score += idf * (numerator / denominator);
      }

      if (bm25Score <= 0) continue;

      // Exact multi-word phrase & heading relevance boost
      const lowerText = item.doc.text.toLowerCase();
      const lowerHeading = (item.doc.sectionHeading ?? '').toLowerCase();
      if (uniqueQueryTerms.length >= 2 && lowerText.includes(normalizedPhrase)) {
        bm25Score *= 1.25;
      }
      if (uniqueQueryTerms.some((t) => lowerHeading.includes(t))) {
        bm25Score *= 1.15;
      }

      scored.push({
        chunkId: String(item.doc._id),
        documentId: String(item.doc.documentId),
        documentTitle: item.doc.documentTitle,
        documentType: item.doc.documentType,
        jurisdiction: item.doc.jurisdiction,
        pageNumber: item.doc.pageNumber,
        pageStart: item.doc.pageStart,
        pageEnd: item.doc.pageEnd,
        sectionHeading: item.doc.sectionHeading,
        text: item.doc.text,
        highlight: buildSafeHighlightedSnippet(item.doc.text, uniqueQueryTerms),
        score: Number(bm25Score.toFixed(6))
      });
    }

    scored.sort((a, bScore) => bScore.score - a.score);
    return scored.slice(0, limit).map((hit, index) => ({
      ...hit,
      rank: index + 1
    }));
  }
}

export interface ElasticsearchClientLike {
  indices: {
    exists(params: { index: string }): Promise<boolean>;
    create(params: Record<string, unknown>): Promise<unknown>;
  };
  bulk(params: Record<string, unknown>): Promise<{ errors?: boolean }>;
  deleteByQuery(params: Record<string, unknown>): Promise<unknown>;
  search(params: Record<string, unknown>): Promise<{
    hits?: {
      hits?: Array<{
        _id?: string;
        _score?: number | null;
        _source?: Record<string, unknown>;
        highlight?: Record<string, string[]>;
      }>;
    };
  }>;
}

export const ELASTICSEARCH_CHUNKS_INDEX = 'lexisearch_chunks';

export class ElasticsearchKeywordAdapter implements KeywordSearchAdapter {
  public readonly backendName = 'elasticsearch' as const;
  private readonly client: ElasticsearchClientLike;
  private readonly indexName: string;

  constructor(client?: ElasticsearchClientLike, indexName = ELASTICSEARCH_CHUNKS_INDEX) {
    this.client =
      client ??
      (new ElasticsearchClient({
        node: env.elasticsearchUrl
      }) as unknown as ElasticsearchClientLike);
    this.indexName = indexName;
  }

  public async ensureReady(): Promise<void> {
    const exists = await this.client.indices.exists({ index: this.indexName });
    if (exists) return;

    await this.client.indices.create({
      index: this.indexName,
      mappings: {
        properties: {
          chunkId: { type: 'keyword' },
          documentId: { type: 'keyword' },
          ownerId: { type: 'keyword' },
          documentType: { type: 'keyword' },
          jurisdiction: { type: 'keyword' },
          pageNumber: { type: 'integer' },
          pageStart: { type: 'integer' },
          pageEnd: { type: 'integer' },
          documentTitle: { type: 'text', analyzer: 'english' },
          sectionHeading: { type: 'text', analyzer: 'english' },
          text: { type: 'text', analyzer: 'english' }
        }
      }
    });
  }

  public async indexChunks(chunks: IndexedChunkDocument[]): Promise<void> {
    if (chunks.length === 0) return;
    await this.ensureReady();

    const operations: Array<Record<string, unknown>> = [];
    for (const chunk of chunks) {
      operations.push({ index: { _index: this.indexName, _id: chunk.chunkId } });
      operations.push({
        chunkId: chunk.chunkId,
        documentId: chunk.documentId,
        ownerId: chunk.ownerId,
        documentTitle: chunk.documentTitle,
        documentType: chunk.documentType,
        jurisdiction: chunk.jurisdiction ?? '',
        pageNumber: chunk.pageNumber,
        pageStart: chunk.pageStart,
        pageEnd: chunk.pageEnd,
        sectionHeading: chunk.sectionHeading ?? '',
        text: chunk.text
      });
    }

    const result = await this.client.bulk({
      refresh: 'wait_for',
      operations
    });

    if (result.errors) {
      throw new Error('Elasticsearch bulk indexing reported partial item errors');
    }
  }

  public async deleteByDocument(documentId: string, ownerId: string): Promise<void> {
    const exists = await this.client.indices.exists({ index: this.indexName });
    if (!exists) return;

    await this.client.deleteByQuery({
      index: this.indexName,
      refresh: true,
      query: {
        bool: {
          filter: [
            { term: { ownerId } },
            { term: { documentId } }
          ]
        }
      }
    });
  }

  public async search(params: KeywordSearchQuery): Promise<KeywordSearchHit[]> {
    const limit = Math.min(50, Math.max(1, params.limit ?? 10));
    const exists = await this.client.indices.exists({ index: this.indexName });
    if (!exists) return [];

    const filters: Array<Record<string, unknown>> = [{ term: { ownerId: params.ownerId } }];
    if (params.documentType) {
      filters.push({ term: { documentType: params.documentType } });
    }
    if (params.jurisdiction) {
      filters.push({ term: { jurisdiction: params.jurisdiction } });
    }
    if (params.documentIds && params.documentIds.length > 0) {
      filters.push({ terms: { documentId: params.documentIds } });
    }

    const response = await this.client.search({
      index: this.indexName,
      size: limit,
      query: {
        bool: {
          must: [
            {
              multi_match: {
                query: params.query,
                fields: ['text^2', 'sectionHeading^1.5', 'documentTitle^1.2'],
                type: 'best_fields'
              }
            }
          ],
          filter: filters
        }
      },
      highlight: {
        pre_tags: ['<mark>'],
        post_tags: ['</mark>'],
        fields: {
          text: { fragment_size: 320, number_of_fragments: 2 }
        }
      }
    });

    const queryTerms = tokenizeLegalText(params.query);
    const hits = response.hits?.hits ?? [];

    return hits.map((hit, idx) => {
      const src = hit._source ?? {};
      const text = String(src.text ?? '');
      const rawHighlight = hit.highlight?.text?.join(' ... ');
      // Re-sanitize Elasticsearch highlight while preserving <mark> tags
      const sanitizedHighlight = rawHighlight
        ? escapeHtml(rawHighlight)
            .replace(/&lt;mark&gt;/g, '<mark>')
            .replace(/&lt;\/mark&gt;/g, '</mark>')
        : buildSafeHighlightedSnippet(text, queryTerms);

      return {
        chunkId: String(src.chunkId ?? hit._id ?? ''),
        documentId: String(src.documentId ?? ''),
        documentTitle: String(src.documentTitle ?? ''),
        documentType: String(src.documentType ?? 'other'),
        jurisdiction: src.jurisdiction ? String(src.jurisdiction) : undefined,
        pageNumber: Number(src.pageNumber ?? 1),
        pageStart: Number(src.pageStart ?? src.pageNumber ?? 1),
        pageEnd: Number(src.pageEnd ?? src.pageNumber ?? 1),
        sectionHeading: src.sectionHeading ? String(src.sectionHeading) : undefined,
        text,
        highlight: sanitizedHighlight,
        score: Number(hit._score ?? 0),
        rank: idx + 1
      };
    });
  }
}

let customKeywordAdapter: KeywordSearchAdapter | null = null;

export function getKeywordSearchAdapter(): KeywordSearchAdapter {
  if (customKeywordAdapter) return customKeywordAdapter;
  return env.searchBackend === 'elasticsearch'
    ? new ElasticsearchKeywordAdapter()
    : new LocalBm25KeywordAdapter();
}

export function setKeywordSearchAdapterForTesting(adapter: KeywordSearchAdapter | null): void {
  customKeywordAdapter = adapter;
}
