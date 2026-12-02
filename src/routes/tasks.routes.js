import { Router } from 'express';

import { asyncHandler } from '../middlewares/errors.js';
import { parseObjectId, validateTask } from '../validation/task.validation.js';

/** @param {import('mongodb').Collection} tasks */
export function createTasksRouter(tasks) {
  const router = Router();

  // Valida el :id una sola vez para todas las rutas que lo usan.
  router.param('id', (req, res, next, id) => {
    const objectId = parseObjectId(id);
    if (!objectId) {
      return res.status(400).json({ error: 'ID inválido' });
    }
    req.taskId = objectId;
    next();
  });

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const list = await tasks.find().sort({ createdAt: -1 }).toArray();
      res.json(list);
    }),
  );

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const task = await tasks.findOne({ _id: req.taskId });
      if (!task) return res.status(404).json({ error: 'Tarea no encontrada' });
      res.json(task);
    }),
  );

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const { errors, value } = validateTask(req.body, { partial: false });
      if (errors.length > 0) return res.status(400).json({ error: 'Datos inválidos', details: errors });

      const now = new Date();
      const task = {
        title: value.title,
        description: value.description ?? '',
        completed: value.completed ?? false,
        createdAt: now,
        updatedAt: now,
      };
      const { insertedId } = await tasks.insertOne(task);
      res.status(201).location(`${req.baseUrl}/${insertedId}`).json({ _id: insertedId, ...task });
    }),
  );

  router.put(
    '/:id',
    asyncHandler(async (req, res) => {
      const { errors, value } = validateTask(req.body, { partial: true });
      if (errors.length > 0) return res.status(400).json({ error: 'Datos inválidos', details: errors });

      const updated = await tasks.findOneAndUpdate(
        { _id: req.taskId },
        { $set: { ...value, updatedAt: new Date() } },
        { returnDocument: 'after' },
      );
      if (!updated) return res.status(404).json({ error: 'Tarea no encontrada' });
      res.json(updated);
    }),
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const { deletedCount } = await tasks.deleteOne({ _id: req.taskId });
      if (deletedCount === 0) return res.status(404).json({ error: 'Tarea no encontrada' });
      res.status(204).end();
    }),
  );

  return router;
}
