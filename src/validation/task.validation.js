import { ObjectId } from 'mongodb';

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 2000;
const ALLOWED_FIELDS = ['title', 'description', 'completed'];

/** Solo acepta los 24 caracteres hex de un ObjectId (ObjectId.isValid también acepta strings de 12 chars). */
export function parseObjectId(id) {
  return /^[a-f\d]{24}$/i.test(id) ? new ObjectId(id) : null;
}

/**
 * Valida el cuerpo de una tarea.
 * - partial=false (POST): `title` obligatorio.
 * - partial=true  (PUT):  al menos un campo.
 * Comprobar tipos estrictamente también evita inyección NoSQL (p. ej. `{ "title": { "$gt": "" } }`).
 *
 * @returns {{ errors: string[], value: object }}
 */
export function validateTask(body, { partial }) {
  const errors = [];
  const value = {};

  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { errors: ['El cuerpo debe ser un objeto JSON'], value };
  }

  const unknown = Object.keys(body).filter((key) => !ALLOWED_FIELDS.includes(key));
  if (unknown.length > 0) {
    errors.push(`Campos no permitidos: ${unknown.join(', ')}`);
  }

  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim() === '') {
      errors.push('title debe ser un texto no vacío');
    } else if (body.title.trim().length > TITLE_MAX) {
      errors.push(`title no puede superar ${TITLE_MAX} caracteres`);
    } else {
      value.title = body.title.trim();
    }
  } else if (!partial) {
    errors.push('title es obligatorio');
  }

  if (body.description !== undefined) {
    if (typeof body.description !== 'string') {
      errors.push('description debe ser un texto');
    } else if (body.description.length > DESCRIPTION_MAX) {
      errors.push(`description no puede superar ${DESCRIPTION_MAX} caracteres`);
    } else {
      value.description = body.description.trim();
    }
  }

  if (body.completed !== undefined) {
    if (typeof body.completed !== 'boolean') {
      errors.push('completed debe ser booleano');
    } else {
      value.completed = body.completed;
    }
  }

  if (partial && Object.keys(body).length === 0) {
    errors.push('Debe enviar al menos un campo: title, description o completed');
  }

  return { errors, value };
}
