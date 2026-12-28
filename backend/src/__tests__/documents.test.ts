import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { AuditActivityModel } from '../models/AuditActivity.js';
import { DocumentChunkModel } from '../models/DocumentChunk.js';
import { LegalDocumentModel } from '../models/LegalDocument.js';
import { UserModel } from '../models/User.js';
import { SAMPLE_LEGAL_SPECS, buildPdfFromSpec } from '../scripts/generateSampleDocs.js';
import { type TestMongoInstance, startTestMongo } from './helpers/mongoTestHarness.js';

describe('Document Ingestion & Management API', () => {
  let mongo: TestMongoInstance;
  let originalUploadDir: string;
  let tempUploadDir: string;
  const app = createApp();

  beforeAll(async () => {
    mongo = await startTestMongo();
    originalUploadDir = env.uploadDir;
    tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lexisearch-uploads-'));
    env.uploadDir = tempUploadDir;
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      LegalDocumentModel.deleteMany({}),
      DocumentChunkModel.deleteMany({}),
      AuditActivityModel.deleteMany({})
    ]);
  });

  afterAll(async () => {
    env.uploadDir = originalUploadDir;
    await mongo.stop();
    await fs.rm(tempUploadDir, { recursive: true, force: true });
  });

  async function registerAndGetToken(email: string, name = 'Test Counsel'): Promise<string> {
    const res = await request(app).post('/api/auth/register').send({
      name,
      email,
      password: 'Password123'
    });
    return res.body.token as string;
  }

  it('uploads a multi-page PDF, extracts pages, creates chunks, and extracts legal intelligence', async () => {
    const token = await registerAndGetToken('counsel1@example.edu');
    const pdfBuffer = await buildPdfFromSpec(SAMPLE_LEGAL_SPECS[0]);

    const uploadRes = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', pdfBuffer, 'privacy-judgment.pdf')
      .field('jurisdiction', 'Supreme Court');

    expect(uploadRes.status).toBe(201);
    const doc = uploadRes.body.document;
    expect(doc.processingStatus).toBe('ready');
    expect(doc.pageCount).toBe(3);
    expect(doc.chunkCount).toBeGreaterThanOrEqual(3);
    expect(doc.documentType).toBe('judgment');
    expect(doc.intelligence.statutesReferenced).toEqual(
      expect.arrayContaining([expect.stringMatching(/Article 21/i)])
    );
    expect(doc.intelligence.keyConcepts.length).toBeGreaterThan(0);

    const detailRes = await request(app)
      .get(`/api/documents/${doc.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.document.pages).toHaveLength(3);
    expect(detailRes.body.document.pages[1].text).toContain('DOCTRINE OF PROPORTIONALITY');

    const chunksRes = await request(app)
      .get(`/api/documents/${doc.id}/chunks`)
      .set('Authorization', `Bearer ${token}`);
    expect(chunksRes.status).toBe(200);
    expect(chunksRes.body.chunks.length).toBe(doc.chunkCount);
    expect(chunksRes.body.chunks[0].pageNumber).toBe(1);

    const fileRes = await request(app)
      .get(`/api/documents/${doc.id}/file`)
      .set('Authorization', `Bearer ${token}`);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers['content-type']).toContain('application/pdf');
  });

  it('rejects non-PDF files and malformed PDF payloads', async () => {
    const token = await registerAndGetToken('counsel2@example.edu');

    const badExt = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('plain text'), 'notes.txt');
    expect(badExt.status).toBe(400);

    const fakePdf = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('not actually a pdf binary payload'), 'fake.pdf');
    expect(fakePdf.status).toBe(400);
  });

  it('enforces strict per-user document isolation and cleans up files/chunks on deletion', async () => {
    const tokenA = await registerAndGetToken('usera@example.edu', 'User A');
    const tokenB = await registerAndGetToken('userb@example.edu', 'User B');
    const pdfBuffer = await buildPdfFromSpec(SAMPLE_LEGAL_SPECS[1]);

    const uploadA = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', pdfBuffer, 'msa.pdf');
    expect(uploadA.status).toBe(201);
    const docId = uploadA.body.document.id as string;

    const listB = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.status).toBe(200);
    expect(listB.body.items).toHaveLength(0);

    const viewByB = await request(app)
      .get(`/api/documents/${docId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(viewByB.status).toBe(404);

    const deleteByA = await request(app)
      .delete(`/api/documents/${docId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(deleteByA.status).toBe(200);

    const remainingChunks = await DocumentChunkModel.countDocuments({ documentId: docId });
    expect(remainingChunks).toBe(0);
  });

  it('compares multiple uploaded legal documents via /api/documents/compare', async () => {
    const token = await registerAndGetToken('compare@example.edu');
    const pdf1 = await buildPdfFromSpec(SAMPLE_LEGAL_SPECS[0]);
    const pdf2 = await buildPdfFromSpec(SAMPLE_LEGAL_SPECS[1]);

    const res1 = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', pdf1, 'judgment.pdf');
    const res2 = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', pdf2, 'agreement.pdf');

    const compareRes = await request(app)
      .post('/api/documents/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        documentIds: [res1.body.document.id, res2.body.document.id]
      });

    expect(compareRes.status).toBe(200);
    expect(compareRes.body.documents).toHaveLength(2);
    expect(compareRes.body.analysisMode).toBe('extractive');
    expect(compareRes.body.disclaimer).toMatch(/educational/i);
  });
});
