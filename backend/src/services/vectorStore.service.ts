import { DataType, IndexType, MetricType, MilvusClient } from '@zilliz/milvus2-sdk-node';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { DocumentChunkModel } from '../models/DocumentChunk.js';

export interface VectorChunkRecord {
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
  embedding: number[];
  embeddingModel: string;
}

export interface VectorSearchQuery {
  ownerId: string;
  queryVector: number[];
  documentType?: string;
  jurisdiction?: string;
  documentIds?: string[];
  limit?: number;
}

export interface VectorSearchHit {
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
  score: number;
  rank: number;
}

export interface VectorStoreAdapter {
  readonly backendName: 'local-mongo-vector' | 'milvus';
  ensureReady(dimensions: number): Promise<void>;
  upsertChunks(chunks: VectorChunkRecord[]): Promise<void>;
  deleteByDocument(documentId: string, ownerId: string): Promise<void>;
  search(params: VectorSearchQuery): Promise<VectorSearchHit[]>;
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  const len = Math.min(vecA.length, vecB.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export class LocalMongoVectorAdapter implements VectorStoreAdapter {
  public readonly backendName = 'local-mongo-vector' as const;

  public async ensureReady(_dimensions: number): Promise<void> {
    // Vectors are persisted in DocumentChunkModel in MongoDB.
  }

  public async upsertChunks(chunks: VectorChunkRecord[]): Promise<void> {
    if (chunks.length === 0) return;

    await DocumentChunkModel.bulkWrite(
      chunks.map((chunk) => ({
        updateOne: {
          filter: {
            _id: new Types.ObjectId(chunk.chunkId),
            ownerId: new Types.ObjectId(chunk.ownerId)
          },
          update: {
            $set: {
              embedding: chunk.embedding,
              embeddingModel: chunk.embeddingModel,
              embeddingDimensions: chunk.embedding.length
            }
          }
        }
      }))
    );
  }

  public async deleteByDocument(_documentId: string, _ownerId: string): Promise<void> {
    // DocumentChunk deletion removes embeddings atomically with chunks.
  }

  public async search(params: VectorSearchQuery): Promise<VectorSearchHit[]> {
    const limit = Math.min(50, Math.max(1, params.limit ?? 10));
    const filter: Record<string, unknown> = {
      ownerId: new Types.ObjectId(params.ownerId),
      embeddingDimensions: params.queryVector.length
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
      .select('+embedding documentId documentTitle documentType jurisdiction pageNumber pageStart pageEnd sectionHeading text')
      .lean();

    const scored: Array<Omit<VectorSearchHit, 'rank'>> = [];
    for (const chunk of candidates) {
      if (!Array.isArray(chunk.embedding) || chunk.embedding.length !== params.queryVector.length) {
        continue;
      }
      const similarity = cosineSimilarity(params.queryVector, chunk.embedding);
      if (similarity <= 0) continue;

      scored.push({
        chunkId: String(chunk._id),
        documentId: String(chunk.documentId),
        documentTitle: chunk.documentTitle,
        documentType: chunk.documentType,
        jurisdiction: chunk.jurisdiction,
        pageNumber: chunk.pageNumber,
        pageStart: chunk.pageStart,
        pageEnd: chunk.pageEnd,
        sectionHeading: chunk.sectionHeading,
        text: chunk.text,
        score: Number(similarity.toFixed(6))
      });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((hit, index) => ({
      ...hit,
      rank: index + 1
    }));
  }
}

export interface MilvusClientLike {
  hasCollection(params: { collection_name: string }): Promise<{ value: boolean }>;
  createCollection(params: Record<string, unknown>): Promise<unknown>;
  createIndex(params: Record<string, unknown>): Promise<unknown>;
  loadCollectionSync(params: { collection_name: string }): Promise<unknown>;
  upsert(params: Record<string, unknown>): Promise<unknown>;
  delete(params: Record<string, unknown>): Promise<unknown>;
  search(params: Record<string, unknown>): Promise<{
    results?: Array<Record<string, unknown>>;
  }>;
}

export const MILVUS_CHUNKS_COLLECTION = 'lexisearch_chunks';

function escapeMilvusString(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export class MilvusVectorAdapter implements VectorStoreAdapter {
  public readonly backendName = 'milvus' as const;
  private readonly client: MilvusClientLike;
  private readonly collectionName: string;

  constructor(client?: MilvusClientLike, collectionName = MILVUS_CHUNKS_COLLECTION) {
    this.client =
      client ??
      (new MilvusClient({
        address: env.milvusAddress
      }) as unknown as MilvusClientLike);
    this.collectionName = collectionName;
  }

  public async ensureReady(dimensions: number): Promise<void> {
    const exists = await this.client.hasCollection({ collection_name: this.collectionName });
    if (!exists.value) {
      await this.client.createCollection({
        collection_name: this.collectionName,
        fields: [
          {
            name: 'chunk_id',
            data_type: DataType.VarChar,
            is_primary_key: true,
            max_length: 64
          },
          {
            name: 'owner_id',
            data_type: DataType.VarChar,
            max_length: 64
          },
          {
            name: 'document_id',
            data_type: DataType.VarChar,
            max_length: 64
          },
          {
            name: 'document_type',
            data_type: DataType.VarChar,
            max_length: 32
          },
          {
            name: 'jurisdiction',
            data_type: DataType.VarChar,
            max_length: 128
          },
          {
            name: 'page_number',
            data_type: DataType.Int64
          },
          {
            name: 'embedding',
            data_type: DataType.FloatVector,
            dim: dimensions
          }
        ]
      });

      await this.client.createIndex({
        collection_name: this.collectionName,
        field_name: 'embedding',
        index_type: IndexType.HNSW,
        metric_type: MetricType.COSINE,
        params: { M: 16, efConstruction: 128 }
      });
    }

    await this.client.loadCollectionSync({ collection_name: this.collectionName });
  }

  public async upsertChunks(chunks: VectorChunkRecord[]): Promise<void> {
    if (chunks.length === 0) return;
    await this.ensureReady(chunks[0].embedding.length);

    await this.client.upsert({
      collection_name: this.collectionName,
      data: chunks.map((c) => ({
        chunk_id: c.chunkId,
        owner_id: c.ownerId,
        document_id: c.documentId,
        document_type: c.documentType,
        jurisdiction: c.jurisdiction ?? '',
        page_number: c.pageNumber,
        embedding: c.embedding
      }))
    });
  }

  public async deleteByDocument(documentId: string, ownerId: string): Promise<void> {
    const exists = await this.client.hasCollection({ collection_name: this.collectionName });
    if (!exists.value) return;

    await this.client.delete({
      collection_name: this.collectionName,
      filter: `owner_id == "${escapeMilvusString(ownerId)}" and document_id == "${escapeMilvusString(documentId)}"`
    });
  }

  public async search(params: VectorSearchQuery): Promise<VectorSearchHit[]> {
    const limit = Math.min(50, Math.max(1, params.limit ?? 10));
    const exists = await this.client.hasCollection({ collection_name: this.collectionName });
    if (!exists.value) return [];

    await this.client.loadCollectionSync({ collection_name: this.collectionName });

    const clauses: string[] = [`owner_id == "${escapeMilvusString(params.ownerId)}"`];
    if (params.documentType) {
      clauses.push(`document_type == "${escapeMilvusString(params.documentType)}"`);
    }
    if (params.jurisdiction) {
      clauses.push(`jurisdiction == "${escapeMilvusString(params.jurisdiction)}"`);
    }
    if (params.documentIds && params.documentIds.length > 0) {
      const list = params.documentIds.map((id) => `"${escapeMilvusString(id)}"`).join(', ');
      clauses.push(`document_id in [${list}]`);
    }

    const searchRes = await this.client.search({
      collection_name: this.collectionName,
      data: [params.queryVector],
      filter: clauses.join(' and '),
      limit,
      output_fields: ['chunk_id', 'document_id', 'page_number'],
      params: { ef: 64 }
    });

    const rawHits = searchRes.results ?? [];
    const chunkIds = rawHits
      .map((r) => String(r.chunk_id ?? r.id ?? ''))
      .filter((id) => Types.ObjectId.isValid(id));

    if (chunkIds.length === 0) return [];

    const chunkDocs = await DocumentChunkModel.find({
      _id: { $in: chunkIds.map((id) => new Types.ObjectId(id)) },
      ownerId: new Types.ObjectId(params.ownerId)
    }).lean();

    const chunkById = new Map(chunkDocs.map((doc) => [String(doc._id), doc]));
    const hits: VectorSearchHit[] = [];

    for (const raw of rawHits) {
      const id = String(raw.chunk_id ?? raw.id ?? '');
      const doc = chunkById.get(id);
      if (!doc) continue;

      hits.push({
        chunkId: id,
        documentId: String(doc.documentId),
        documentTitle: doc.documentTitle,
        documentType: doc.documentType,
        jurisdiction: doc.jurisdiction,
        pageNumber: doc.pageNumber,
        pageStart: doc.pageStart,
        pageEnd: doc.pageEnd,
        sectionHeading: doc.sectionHeading,
        text: doc.text,
        score: Number(raw.score ?? 0),
        rank: hits.length + 1
      });
    }

    return hits;
  }
}

let customVectorAdapter: VectorStoreAdapter | null = null;

export function getVectorStoreAdapter(): VectorStoreAdapter {
  if (customVectorAdapter) return customVectorAdapter;
  return env.vectorBackend === 'milvus'
    ? new MilvusVectorAdapter()
    : new LocalMongoVectorAdapter();
}

export function setVectorStoreAdapterForTesting(adapter: VectorStoreAdapter | null): void {
  customVectorAdapter = adapter;
}
