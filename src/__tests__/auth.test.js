import request from 'supertest';
import jwt from 'jsonwebtoken';

import {
  TEST_PASSWORD,
  TEST_SECRET,
  TEST_USER,
  buildTestConfig,
  connectTestDb,
  createApp,
} from './helpers/testApp.js';

let testDb;
let app;

beforeAll(async () => {
  testDb = await connectTestDb();
  app = createApp({ db: testDb.db, config: buildTestConfig() });
});

afterAll(async () => {
  await testDb.close();
});

describe('POST /auth/login', () => {
  it('devuelve un JWT válido con credenciales correctas', async () => {
    const res = await request(app).post('/auth/login').send({ username: TEST_USER, password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: '1h' });
    const payload = jwt.verify(res.body.token, TEST_SECRET);
    expect(payload.sub).toBe(TEST_USER);
    expect(payload.exp - payload.iat).toBe(3600);
  });

  it.each([
    ['password incorrecta', { username: TEST_USER, password: 'mala' }],
    ['usuario incorrecto', { username: 'otro', password: TEST_PASSWORD }],
  ])('devuelve 401 con %s', async (_case, body) => {
    const res = await request(app).post('/auth/login').send(body);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Credenciales inválidas' });
    expect(res.body.token).toBeUndefined();
  });

  it.each([
    ['sin cuerpo', undefined],
    ['sin password', { username: TEST_USER }],
    ['sin username', { password: TEST_PASSWORD }],
    ['tipos no string', { username: { $ne: null }, password: { $ne: null } }],
  ])('devuelve 400 %s', async (_case, body) => {
    const res = await request(app).post('/auth/login').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('username y password son obligatorios');
  });
});

describe('Middleware de autenticación', () => {
  it('acepta un token válido', async () => {
    const token = jwt.sign({ sub: TEST_USER }, TEST_SECRET, { expiresIn: '1h' });
    const res = await request(app).get('/tasks').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it('rechaza peticiones sin header Authorization', async () => {
    const res = await request(app).get('/tasks');

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Token de autenticación requerido');
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  it('rechaza un esquema distinto de Bearer', async () => {
    const res = await request(app).get('/tasks').set('Authorization', 'Basic dXNlcjpwYXNz');
    expect(res.status).toBe(401);
  });

  it('rechaza un token firmado con otro secreto', async () => {
    const token = jwt.sign({ sub: TEST_USER }, 'otro-secreto');
    const res = await request(app).get('/tasks').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Token inválido o expirado');
  });

  it('rechaza un token expirado', async () => {
    const token = jwt.sign({ sub: TEST_USER, exp: Math.floor(Date.now() / 1000) - 60 }, TEST_SECRET);
    const res = await request(app).get('/tasks').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('rechaza un token sin firma (alg "none")', async () => {
    const token = jwt.sign({ sub: TEST_USER }, null, { algorithm: 'none' });
    const res = await request(app).get('/tasks').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('rechaza un token mal formado', async () => {
    const res = await request(app).get('/tasks').set('Authorization', 'Bearer no.es.un.jwt');
    expect(res.status).toBe(401);
  });
});
