import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { AuditActivityModel } from '../models/AuditActivity.js';
import { UserModel } from '../models/User.js';
import { type TestMongoInstance, startTestMongo } from './helpers/mongoTestHarness.js';

describe('Authentication API', () => {
  let mongo: TestMongoInstance;
  const app = createApp();

  beforeAll(async () => {
    mongo = await startTestMongo();
  });

  beforeEach(async () => {
    await Promise.all([UserModel.deleteMany({}), AuditActivityModel.deleteMany({})]);
  });

  afterAll(async () => {
    await mongo.stop();
  });

  it('registers a user, hashes password, returns JWT, and records audit activity', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Adv. Meera Nair',
      email: 'Meera.Nair@example.edu',
      password: 'Password123',
      organization: 'National Law Clinic'
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user.email).toBe('meera.nair@example.edu');
    expect(res.body.user.passwordHash).toBeUndefined();

    const stored = await UserModel.findOne({ email: 'meera.nair@example.edu' }).select('+passwordHash');
    expect(stored).not.toBeNull();
    expect(stored!.passwordHash).not.toBe('Password123');
    expect(stored!.passwordHash.startsWith('$2')).toBe(true);

    const activities = await AuditActivityModel.find({ userId: stored!._id });
    expect(activities).toHaveLength(1);
    expect(activities[0].actionType).toBe('auth.register');
  });

  it('rejects duplicate email registration with 409 Conflict', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'User One',
      email: 'dup@example.edu',
      password: 'Password123'
    });

    const dup = await request(app).post('/api/auth/register').send({
      name: 'User Two',
      email: 'DUP@example.edu',
      password: 'Password123'
    });

    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONFLICT');
  });

  it('rejects weak passwords during registration', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Short Pass',
      email: 'weak@example.edu',
      password: 'weak'
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('logs in valid user and denies invalid credentials', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Rohan Sharma',
      email: 'rohan@example.edu',
      password: 'LegalPass99'
    });

    const ok = await request(app).post('/api/auth/login').send({
      email: 'rohan@example.edu',
      password: 'LegalPass99'
    });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTypeOf('string');
    expect(ok.body.user.email).toBe('rohan@example.edu');

    const bad = await request(app).post('/api/auth/login').send({
      email: 'rohan@example.edu',
      password: 'WrongPassword1'
    });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('UNAUTHORIZED');
  });

  it('protects /api/auth/me and rejects missing or tampered tokens', async () => {
    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);

    const badToken = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(badToken.status).toBe(401);

    const reg = await request(app).post('/api/auth/register').send({
      name: 'Priya Verma',
      email: 'priya@example.edu',
      password: 'SecurePass1'
    });

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reg.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('priya@example.edu');

    // Verify deleted user token is immediately rejected
    await UserModel.deleteOne({ _id: new mongoose.Types.ObjectId(reg.body.user.id) });
    const afterDelete = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reg.body.token}`);
    expect(afterDelete.status).toBe(401);
  });
});
