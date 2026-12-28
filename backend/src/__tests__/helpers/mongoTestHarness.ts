import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { connectDatabase, disconnectDatabase } from '../../db/mongoose.js';

const CANDIDATE_MONGOD_PATHS = [
  process.env.MONGOD_BIN,
  'C:\\Program Files\\MongoDB\\Server\\9.0\\bin\\mongod.exe',
  'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe',
  'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
  'mongod'
].filter((p): p is string => Boolean(p));

function findMongodBinary(): string {
  for (const candidate of CANDIDATE_MONGOD_PATHS) {
    if (candidate === 'mongod' || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error('Could not locate mongod binary for integration tests');
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Failed to obtain free port')));
        return;
      }
      const port = addr.port;
      server.close(() => resolve(port));
    });
  });
}

function waitForPort(port: number, host = '127.0.0.1', timeoutMs = 15000): Promise<void> {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const tryConnect = () => {
      const socket = net.connect(port, host);
      socket.on('connect', () => {
        socket.destroy();
        resolve();
      });
      socket.on('error', () => {
        socket.destroy();
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Timed out waiting for MongoDB on ${host}:${port}`));
          return;
        }
        setTimeout(tryConnect, 150);
      });
    };
    tryConnect();
  });
}

export interface TestMongoInstance {
  uri: string;
  stop: () => Promise<void>;
}

export async function startTestMongo(): Promise<TestMongoInstance> {
  if (process.env.TEST_MONGODB_URI) {
    await connectDatabase(process.env.TEST_MONGODB_URI);
    return {
      uri: process.env.TEST_MONGODB_URI,
      stop: async () => {
        await disconnectDatabase();
      }
    };
  }

  const bin = findMongodBinary();
  const port = await getFreePort();
  const dbPath = fs.mkdtempSync(path.join(os.tmpdir(), 'lexisearch-mongo-'));
  const child: ChildProcess = spawn(
    bin,
    ['--dbpath', dbPath, '--port', String(port), '--bind_ip', '127.0.0.1', '--noauth'],
    { stdio: 'ignore', windowsHide: true }
  );

  await waitForPort(port);
  const uri = `mongodb://127.0.0.1:${port}/lexisearch_test`;
  await connectDatabase(uri);

  return {
    uri,
    stop: async () => {
      await disconnectDatabase();
      if (!child.killed) {
        child.kill('SIGTERM');
      }
      await new Promise((r) => setTimeout(r, 400));
      fs.rmSync(dbPath, { recursive: true, force: true });
    }
  };
}
