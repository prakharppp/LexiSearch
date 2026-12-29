import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { type TestMongoInstance, startTestMongo } from './helpers/mongoTestHarness.js';

describe('Health and Error Handling Endpoints', () => {
  let mongo: TestMongoInstance;
  const app = createApp();

  beforeAll(async () => {
    mongo = await startTestMongo();
  });

  afterAll(async () => {
    await mongo.stop();
  });

  it('GET /api/health returns service liveness metadata', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('lexisearch-api');
    expect(typeof res.body.uptimeSeconds).toBe('number');
  });

  it('GET /api/health/ready reports connected MongoDB and active backends without leaking secrets', async () => {
    const res = await request(app).get('/api/health/ready');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.database.status).toBe('connected');
    expect(res.body.engines.searchBackend).toBe('local');
    expect(res.body.engines.vectorBackend).toBe('local');
    expect(res.body.engines.geminiModel).toBe('gemini-3.5-flash-lite');
    expect(res.body.disclaimer).toMatch(/educational/i);
    expect(JSON.stringify(res.body)).not.toMatch(/jwtSecret|geminiApiKey/i);
  });

  it('returns structured 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nonexistent-endpoint');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns structured 400 for malformed JSON payloads', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"invalid": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});
