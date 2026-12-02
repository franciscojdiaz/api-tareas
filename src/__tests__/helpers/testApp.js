import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import request from 'supertest';

import { createApp } from '../../app.js';

export const TEST_USER = 'test-user';
export const TEST_PASSWORD = 'test-password';
export const TEST_SECRET = 'test-secret-solo-para-tests';

export function buildTestConfig(overrides = {}) {
  return {
    port: 0,
    mongo: { url: process.env.MONGO_URL, dbName: 'unused' },
    cors: { origin: '*' },
    rateLimit: { windowMs: 60_000, limit: 10_000 },
    auth: { user: TEST_USER, password: TEST_PASSWORD, jwtSecret: TEST_SECRET, jwtExpiresIn: '1h' },
    ...overrides,
  };
}

/**
 * Conecta a MongoDB y crea una base de datos temporal y única para cada fichero de test,
 * de modo que los ficheros pueden ejecutarse en paralelo sin pisarse.
 */
export async function connectTestDb() {
  if (!process.env.MONGO_URL) {
    throw new Error('Define MONGO_URL (ver .env.example) para ejecutar los tests');
  }
  const client = new MongoClient(process.env.MONGO_URL);
  await client.connect();
  const prefix = process.env.MONGO_DB_TEST ?? 'api_tareas_test';
  const db = client.db(`${prefix}_${randomUUID().slice(0, 8)}`);

  return {
    db,
    async close() {
      await db.dropDatabase();
      await client.close();
    },
  };
}

export async function getToken(app) {
  const res = await request(app).post('/auth/login').send({ username: TEST_USER, password: TEST_PASSWORD });
  return res.body.token;
}

export { createApp };
