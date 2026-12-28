import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentChunkModel } from '../models/DocumentChunk.js';
import {
  ELASTICSEARCH_CHUNKS_INDEX,
  type ElasticsearchClientLike,
  ElasticsearchKeywordAdapter
} from '../services/keywordSearch.service.js';
import {
  MILVUS_CHUNKS_COLLECTION,
  type MilvusClientLike,
  MilvusVectorAdapter
} from '../services/vectorStore.service.js';
import { type TestMongoInstance, startTestMongo } from './helpers/mongoTestHarness.js';

describe('External Service Adapters (Elasticsearch & Milvus)', () => {
  let mongo: TestMongoInstance;

  beforeAll(async () => {
    mongo = await startTestMongo();
  });

  beforeEach(async () => {
    await DocumentChunkModel.deleteMany({});
  });

  afterAll(async () => {
    await mongo.stop();
  });

  describe('ElasticsearchKeywordAdapter', () => {
    it('creates index mappings, bulk indexes chunks, filters by ownerId, and sanitizes highlights', async () => {
      const existsMock = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
      const createMock = vi.fn().mockResolvedValue({ acknowledged: true });
      const bulkMock = vi.fn().mockResolvedValue({ errors: false });
      const deleteByQueryMock = vi.fn().mockResolvedValue({ deleted: 1 });
      const searchMock = vi.fn().mockResolvedValue({
        hits: {
          hits: [
            {
              _id: 'chunk-1',
              _score: 4.25,
              _source: {
                chunkId: 'chunk-1',
                documentId: 'doc-1',
                documentTitle: 'Privacy Appeal',
                documentType: 'judgment',
                jurisdiction: 'Supreme Court',
                pageNumber: 2,
                pageStart: 2,
                pageEnd: 2,
                sectionHeading: 'SECTION 2',
                text: 'Proportionality applies <script>alert(1)</script> under Article 21.'
              },
              highlight: {
                text: ['<mark>Proportionality</mark> applies <script>alert(1)</script>']
              }
            }
          ]
        }
      });

      const mockClient: ElasticsearchClientLike = {
        indices: { exists: existsMock, create: createMock },
        bulk: bulkMock,
        deleteByQuery: deleteByQueryMock,
        search: searchMock
      };

      const adapter = new ElasticsearchKeywordAdapter(mockClient);

      await adapter.indexChunks([
        {
          chunkId: 'chunk-1',
          documentId: 'doc-1',
          ownerId: 'user-1',
          documentTitle: 'Privacy Appeal',
          documentType: 'judgment',
          jurisdiction: 'Supreme Court',
          pageNumber: 2,
          pageStart: 2,
          pageEnd: 2,
          sectionHeading: 'SECTION 2',
          text: 'Proportionality applies under Article 21.'
        }
      ]);

      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({
          index: ELASTICSEARCH_CHUNKS_INDEX,
          mappings: expect.objectContaining({
            properties: expect.objectContaining({
              ownerId: { type: 'keyword' },
              text: expect.objectContaining({ type: 'text' })
            })
          })
        })
      );
      expect(bulkMock).toHaveBeenCalledTimes(1);

      const hits = await adapter.search({
        ownerId: 'user-1',
        query: 'proportionality',
        documentType: 'judgment',
        documentIds: ['doc-1'],
        limit: 5
      });

      expect(searchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          index: ELASTICSEARCH_CHUNKS_INDEX,
          size: 5,
          query: expect.objectContaining({
            bool: expect.objectContaining({
              filter: expect.arrayContaining([
                { term: { ownerId: 'user-1' } },
                { term: { documentType: 'judgment' } },
                { terms: { documentId: ['doc-1'] } }
              ])
            })
          })
        })
      );

      expect(hits).toHaveLength(1);
      expect(hits[0].highlight).toContain('<mark>Proportionality</mark>');
      expect(hits[0].highlight).not.toContain('<script>');
      expect(hits[0].highlight).toContain('&lt;script&gt;');

      await adapter.deleteByDocument('doc-1', 'user-1');
      expect(deleteByQueryMock).toHaveBeenCalledWith(
        expect.objectContaining({
          index: ELASTICSEARCH_CHUNKS_INDEX,
          query: {
            bool: {
              filter: [{ term: { ownerId: 'user-1' } }, { term: { documentId: 'doc-1' } }]
            }
          }
        })
      );
    });
  });

  describe('MilvusVectorAdapter', () => {
    it('creates collection + HNSW cosine index, upserts vectors, escapes filter expressions, and hydrates chunks', async () => {
      const ownerId = new Types.ObjectId();
      const docId = new Types.ObjectId();
      const chunk = await DocumentChunkModel.create({
        documentId: docId,
        ownerId,
        documentTitle: 'Digital Evidence Act',
        documentType: 'statute',
        jurisdiction: 'National',
        chunkIndex: 0,
        pageNumber: 2,
        pageStart: 2,
        pageEnd: 2,
        sectionHeading: 'Section 7',
        text: 'Secondary electronic records require SHA-256 integrity certificates.',
        tokenEstimate: 12,
        charStart: 0,
        charEnd: 67
      });

      const hasCollection = vi
        .fn()
        .mockResolvedValueOnce({ value: false })
        .mockResolvedValue({ value: true });
      const createCollection = vi.fn().mockResolvedValue({});
      const createIndex = vi.fn().mockResolvedValue({});
      const loadCollectionSync = vi.fn().mockResolvedValue({});
      const upsert = vi.fn().mockResolvedValue({});
      const del = vi.fn().mockResolvedValue({});
      const search = vi.fn().mockResolvedValue({
        results: [
          {
            chunk_id: String(chunk._id),
            document_id: String(docId),
            page_number: 2,
            score: 0.912
          }
        ]
      });

      const mockMilvus: MilvusClientLike = {
        hasCollection,
        createCollection,
        createIndex,
        loadCollectionSync,
        upsert,
        delete: del,
        search
      };

      const adapter = new MilvusVectorAdapter(mockMilvus);

      await adapter.upsertChunks([
        {
          chunkId: String(chunk._id),
          documentId: String(docId),
          ownerId: String(ownerId),
          documentTitle: 'Digital Evidence Act',
          documentType: 'statute',
          jurisdiction: 'National',
          pageNumber: 2,
          pageStart: 2,
          pageEnd: 2,
          sectionHeading: 'Section 7',
          text: chunk.text,
          embedding: [0.6, 0.8],
          embeddingModel: 'gemini-embedding-001'
        }
      ]);

      expect(createCollection).toHaveBeenCalledWith(
        expect.objectContaining({
          collection_name: MILVUS_CHUNKS_COLLECTION
        })
      );
      expect(createIndex).toHaveBeenCalledWith(
        expect.objectContaining({
          collection_name: MILVUS_CHUNKS_COLLECTION,
          field_name: 'embedding'
        })
      );
      expect(upsert).toHaveBeenCalledTimes(1);

      const hits = await adapter.search({
        ownerId: String(ownerId),
        queryVector: [0.6, 0.8],
        documentType: 'statute',
        jurisdiction: 'National" or owner_id != "',
        limit: 4
      });

      expect(search).toHaveBeenCalledWith(
        expect.objectContaining({
          collection_name: MILVUS_CHUNKS_COLLECTION,
          filter: expect.stringContaining('jurisdiction == "National\\" or owner_id != \\""')
        })
      );
      expect(hits).toHaveLength(1);
      expect(hits[0].chunkId).toBe(String(chunk._id));
      expect(hits[0].score).toBe(0.912);

      await adapter.deleteByDocument(String(docId), String(ownerId));
      expect(del).toHaveBeenCalledWith(
        expect.objectContaining({
          collection_name: MILVUS_CHUNKS_COLLECTION,
          filter: `owner_id == "${String(ownerId)}" and document_id == "${String(docId)}"`
        })
      );
    });
  });
});
