import { jest } from '@jest/globals';
import request from 'supertest';
import { ObjectId } from 'mongodb';

import { buildTestConfig, connectTestDb, createApp, getToken } from './helpers/testApp.js';

let testDb;
let app;
let auth;

beforeAll(async () => {
  testDb = await connectTestDb();
  app = createApp({ db: testDb.db, config: buildTestConfig() });
  auth = { Authorization: `Bearer ${await getToken(app)}` };
});

afterAll(async () => {
  await testDb.close();
});

beforeEach(async () => {
  await testDb.db.collection('tasks').deleteMany({});
});

const createTask = (body) => request(app).post('/tasks').set(auth).send(body);

describe('Rutas /tasks protegidas', () => {
  it.each([
    ['get', '/tasks'],
    ['post', '/tasks'],
    ['get', `/tasks/${new ObjectId()}`],
    ['put', `/tasks/${new ObjectId()}`],
    ['delete', `/tasks/${new ObjectId()}`],
  ])('%s %s sin token devuelve 401', async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
  });
});

describe('POST /tasks', () => {
  it('crea una tarea con valores por defecto y devuelve 201', async () => {
    const res = await createTask({ title: '  Aprender Express  ' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ title: 'Aprender Express', description: '', completed: false });
    expect(res.body._id).toMatch(/^[a-f\d]{24}$/);
    expect(res.headers.location).toBe(`/tasks/${res.body._id}`);
    expect(new Date(res.body.createdAt).toString()).not.toBe('Invalid Date');
    expect(res.body.updatedAt).toBe(res.body.createdAt);

    const stored = await testDb.db.collection('tasks').findOne({ _id: new ObjectId(res.body._id) });
    expect(stored.title).toBe('Aprender Express');
  });

  it('acepta description y completed', async () => {
    const res = await createTask({ title: 'Tests', description: 'Con Jest', completed: true });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ title: 'Tests', description: 'Con Jest', completed: true });
  });

  it.each([
    ['sin title', {}, 'title es obligatorio'],
    ['title vacío', { title: '   ' }, 'title debe ser un texto no vacío'],
    ['title no string', { title: 123 }, 'title debe ser un texto no vacío'],
    ['title demasiado largo', { title: 'a'.repeat(201) }, 'title no puede superar 200 caracteres'],
    ['description no string', { title: 'x', description: 5 }, 'description debe ser un texto'],
    [
      'description demasiado larga',
      { title: 'x', description: 'a'.repeat(2001) },
      'description no puede superar 2000 caracteres',
    ],
    ['completed no booleano', { title: 'x', completed: 'si' }, 'completed debe ser booleano'],
    ['campos desconocidos', { title: 'x', owner: 'yo' }, 'Campos no permitidos: owner'],
    ['operador NoSQL en title', { title: { $gt: '' } }, 'title debe ser un texto no vacío'],
  ])('devuelve 400 con %s', async (_case, body, detail) => {
    const res = await createTask(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Datos inválidos');
    expect(res.body.details).toContain(detail);
  });

  it('devuelve 400 si el cuerpo es un array', async () => {
    const res = await createTask([{ title: 'x' }]);
    expect(res.status).toBe(400);
  });

  it('devuelve 400 si el JSON está mal formado', async () => {
    const res = await request(app)
      .post('/tasks')
      .set(auth)
      .set('Content-Type', 'application/json')
      .send('{"title": ');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('JSON mal formado');
  });

  it('devuelve 413 si el cuerpo supera 10kb', async () => {
    const res = await createTask({ title: 'x', description: 'a'.repeat(11 * 1024) });
    expect(res.status).toBe(413);
  });
});

describe('Errores de base de datos', () => {
  it('devuelve 500 sin filtrar detalles internos', async () => {
    const failingCollection = {
      find: () => {
        throw new Error('detalle interno de Mongo');
      },
    };
    const failingDb = { collection: () => failingCollection, command: async () => ({ ok: 1 }) };
    const failingApp = createApp({ db: failingDb, config: buildTestConfig() });
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(failingApp).get('/tasks').set(auth);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Error interno del servidor' });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('GET /tasks', () => {
  it('devuelve una lista vacía si no hay tareas', async () => {
    const res = await request(app).get('/tasks').set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('lista todas las tareas, las más recientes primero', async () => {
    await createTask({ title: 'Primera' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await createTask({ title: 'Segunda' });

    const res = await request(app).get('/tasks').set(auth);

    expect(res.status).toBe(200);
    expect(res.body.map((t) => t.title)).toEqual(['Segunda', 'Primera']);
  });
});

describe('GET /tasks/:id', () => {
  it('devuelve la tarea', async () => {
    const created = await createTask({ title: 'Buscar' });

    const res = await request(app).get(`/tasks/${created.body._id}`).set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(created.body);
  });

  it('devuelve 404 si no existe', async () => {
    const res = await request(app).get(`/tasks/${new ObjectId()}`).set(auth);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Tarea no encontrada');
  });

  it.each(['123', 'abcdefghijkl', 'zzzzzzzzzzzzzzzzzzzzzzzz'])('devuelve 400 con ID inválido "%s"', async (id) => {
    const res = await request(app).get(`/tasks/${id}`).set(auth);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('ID inválido');
  });
});

describe('PUT /tasks/:id', () => {
  it('actualiza solo los campos enviados y cambia updatedAt', async () => {
    const created = await createTask({ title: 'Original', description: 'Se mantiene' });
    await new Promise((resolve) => setTimeout(resolve, 5));

    const res = await request(app).put(`/tasks/${created.body._id}`).set(auth).send({ completed: true });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: 'Original', description: 'Se mantiene', completed: true });
    expect(res.body.createdAt).toBe(created.body.createdAt);
    expect(new Date(res.body.updatedAt) > new Date(created.body.updatedAt)).toBe(true);
  });

  it('devuelve 400 si el cuerpo está vacío', async () => {
    const created = await createTask({ title: 'x' });

    const res = await request(app).put(`/tasks/${created.body._id}`).set(auth).send({});

    expect(res.status).toBe(400);
    expect(res.body.details).toContain('Debe enviar al menos un campo: title, description o completed');
  });

  it('devuelve 400 si los datos son inválidos', async () => {
    const created = await createTask({ title: 'x' });

    const res = await request(app).put(`/tasks/${created.body._id}`).set(auth).send({ title: '' });

    expect(res.status).toBe(400);
  });

  it('no permite modificar _id ni createdAt', async () => {
    const created = await createTask({ title: 'x' });

    const res = await request(app)
      .put(`/tasks/${created.body._id}`)
      .set(auth)
      .send({ _id: new ObjectId().toString(), createdAt: '2000-01-01' });

    expect(res.status).toBe(400);
    expect(res.body.details).toContain('Campos no permitidos: _id, createdAt');
  });

  it('devuelve 404 si no existe', async () => {
    const res = await request(app).put(`/tasks/${new ObjectId()}`).set(auth).send({ title: 'nuevo' });
    expect(res.status).toBe(404);
  });

  it('devuelve 400 con ID inválido', async () => {
    const res = await request(app).put('/tasks/no-es-un-id').set(auth).send({ title: 'nuevo' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /tasks/:id', () => {
  it('elimina la tarea y devuelve 204', async () => {
    const created = await createTask({ title: 'Borrar' });

    const res = await request(app).delete(`/tasks/${created.body._id}`).set(auth);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    const after = await request(app).get(`/tasks/${created.body._id}`).set(auth);
    expect(after.status).toBe(404);
  });

  it('devuelve 404 si no existe', async () => {
    const res = await request(app).delete(`/tasks/${new ObjectId()}`).set(auth);
    expect(res.status).toBe(404);
  });

  it('devuelve 400 con ID inválido', async () => {
    const res = await request(app).delete('/tasks/123').set(auth);
    expect(res.status).toBe(400);
  });
});

describe('Ciclo completo', () => {
  it('crear → listar → obtener → actualizar → borrar', async () => {
    const created = await createTask({ title: 'Ciclo' });
    expect(created.status).toBe(201);
    const id = created.body._id;

    const list = await request(app).get('/tasks').set(auth);
    expect(list.body.map((t) => t._id)).toContain(id);

    const got = await request(app).get(`/tasks/${id}`).set(auth);
    expect(got.body.title).toBe('Ciclo');

    const updated = await request(app).put(`/tasks/${id}`).set(auth).send({ title: 'Ciclo hecho', completed: true });
    expect(updated.body).toMatchObject({ title: 'Ciclo hecho', completed: true });

    const deleted = await request(app).delete(`/tasks/${id}`).set(auth);
    expect(deleted.status).toBe(204);

    const finalList = await request(app).get('/tasks').set(auth);
    expect(finalList.body).toEqual([]);
  });
});
