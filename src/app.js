import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';

import { openapiSpec } from './docs/openapi.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createTasksRouter } from './routes/tasks.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { requireAuth } from './middlewares/auth.js';
import { notFound, errorHandler } from './middlewares/errors.js';

/**
 * Crea la aplicación Express SIN arrancarla (no llama a listen).
 * Así Supertest puede probarla en memoria y los tests pueden inyectar
 * su propia base de datos y configuración.
 *
 * @param {{ db: import('mongodb').Db, config: ReturnType<import('./config.js').loadConfig> }} deps
 */
export function createApp({ db, config }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors({ origin: config.cors.origin }));
  app.use(express.json({ limit: '10kb' }));

  // Rutas públicas sin rate limit: health check y documentación.
  app.use('/health', createHealthRouter(db));
  app.get('/openapi.json', (req, res) => res.json(openapiSpec));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));

  // A partir de aquí se aplica el rate limit (protege el login de fuerza bruta y el CRUD de abuso).
  app.use(
    rateLimit({
      windowMs: config.rateLimit.windowMs,
      limit: config.rateLimit.limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: 'Demasiadas peticiones, inténtalo más tarde' },
    }),
  );

  app.use('/auth', createAuthRouter(config.auth));
  app.use('/tasks', requireAuth(config.auth.jwtSecret), createTasksRouter(db.collection('tasks')));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
