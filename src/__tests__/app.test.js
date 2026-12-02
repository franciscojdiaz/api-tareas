import request from 'supertest';

import { buildTestConfig, connectTestDb, createApp } from './helpers/testApp.js';
import { loadConfig } from '../config.js';

let testDb;
let app;

beforeAll(async () => {
  testDb = await connectTestDb();
  app = createApp({ db: testDb.db, config: buildTestConfig() });
});

afterAll(async () => {
  await testDb.close();
});

describe('GET /health', () => {
  it('devuelve ok cuando MongoDB responde', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
  });

  it('devuelve 503 cuando MongoDB no responde', async () => {
    const brokenDb = {
      command: async () => {
        throw new Error('sin conexión');
      },
      collection: () => ({}),
    };
    const brokenApp = createApp({ db: brokenDb, config: buildTestConfig() });

    const res = await request(brokenApp).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', db: 'down' });
  });
});

describe('CORS', () => {
  it('permite cualquier origen por defecto', async () => {
    const res = await request(app).get('/health').set('Origin', 'http://ejemplo.com');
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });

  it('responde al preflight OPTIONS', async () => {
    const res = await request(app)
      .options('/tasks')
      .set('Origin', 'http://ejemplo.com')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Authorization, Content-Type');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-methods']).toContain('POST');
  });

  it('con una lista de orígenes solo permite los configurados', async () => {
    const restrictedApp = createApp({
      db: testDb.db,
      config: buildTestConfig({ cors: { origin: ['http://permitido.com'] } }),
    });

    const allowed = await request(restrictedApp).get('/health').set('Origin', 'http://permitido.com');
    const denied = await request(restrictedApp).get('/health').set('Origin', 'http://otro.com');

    expect(allowed.headers['access-control-allow-origin']).toBe('http://permitido.com');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('Rate limit', () => {
  it('devuelve 429 al superar el límite de peticiones', async () => {
    const limitedApp = createApp({
      db: testDb.db,
      config: buildTestConfig({ rateLimit: { windowMs: 60_000, limit: 3 } }),
    });
    const login = () => request(limitedApp).post('/auth/login').send({ username: 'x', password: 'y' });

    for (let i = 0; i < 3; i++) {
      const res = await login();
      expect(res.status).toBe(401);
      expect(res.headers.ratelimit).toBeDefined();
    }

    const blocked = await login();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('Demasiadas peticiones, inténtalo más tarde');
  });

  it('no limita el health check', async () => {
    const limitedApp = createApp({
      db: testDb.db,
      config: buildTestConfig({ rateLimit: { windowMs: 60_000, limit: 1 } }),
    });

    for (let i = 0; i < 3; i++) {
      const res = await request(limitedApp).get('/health');
      expect(res.status).toBe(200);
    }
  });
});

describe('Documentación OpenAPI', () => {
  it('sirve la especificación en /openapi.json con todas las rutas', async () => {
    const res = await request(app).get('/openapi.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/health', '/auth/login', '/tasks', '/tasks/{id}']),
    );
    expect(Object.keys(res.body.paths['/tasks/{id}'])).toEqual(
      expect.arrayContaining(['get', 'put', 'delete']),
    );
    expect(res.body.components.securitySchemes.bearerAuth.scheme).toBe('bearer');
  });

  it('sirve Swagger UI en /docs', async () => {
    const res = await request(app).get('/docs/');

    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });
});

describe('Rutas desconocidas', () => {
  it('devuelve 404 en JSON', async () => {
    const res = await request(app).get('/no-existe');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Ruta no encontrada: GET /no-existe');
  });
});

describe('loadConfig', () => {
  const baseEnv = { MONGO_URL: 'mongodb://x', JWT_SECRET: 's', AUTH_USER: 'u', AUTH_PASSWORD: 'p' };

  it('falla si faltan variables obligatorias', () => {
    expect(() => loadConfig({ MONGO_URL: 'mongodb://x' })).toThrow(
      'Faltan variables de entorno obligatorias: JWT_SECRET, AUTH_USER, AUTH_PASSWORD',
    );
  });

  it('aplica valores por defecto', () => {
    const config = loadConfig(baseEnv);

    expect(config.port).toBe(3001);
    expect(config.cors.origin).toBe('*');
    expect(config.rateLimit).toEqual({ windowMs: 900000, limit: 100 });
    expect(config.auth.jwtExpiresIn).toBe('1h');
  });

  it('parsea la lista de orígenes CORS', () => {
    const config = loadConfig({ ...baseEnv, CORS_ORIGIN: 'http://a.com, http://b.com' });
    expect(config.cors.origin).toEqual(['http://a.com', 'http://b.com']);
  });
});
