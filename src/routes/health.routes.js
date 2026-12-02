import { Router } from 'express';

export function createHealthRouter(db) {
  const router = Router();

  router.get('/', async (req, res) => {
    try {
      await db.command({ ping: 1 });
      res.json({ status: 'ok', db: 'up' });
    } catch {
      res.status(503).json({ status: 'error', db: 'down' });
    }
  });

  return router;
}
