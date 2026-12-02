const errorResponse = (description) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

const taskResponse = (description) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Task' } } },
});

const idParam = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'ObjectId de la tarea (24 caracteres hexadecimales)',
  schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '665f1c2a9b1e8a3f4c2d1e0a' },
};

const authErrors = {
  401: errorResponse('Falta el token o es inválido/expirado'),
  429: errorResponse('Demasiadas peticiones (rate limit)'),
};

export const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'API de Tareas',
    version: '1.0.0',
    description:
      'API REST para gestionar tareas con Express y MongoDB.\n\n' +
      '**Autenticación:** obtén un token con `POST /auth/login` y pulsa **Authorize** ' +
      'para enviarlo como `Authorization: Bearer <token>` en las rutas de `/tasks`.',
  },
  servers: [{ url: '/', description: 'Servidor actual' }],
  tags: [
    { name: 'Auth', description: 'Obtención del token JWT' },
    { name: 'Tasks', description: 'CRUD de tareas (requiere token)' },
    { name: 'Health', description: 'Estado del servicio' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Task: {
        type: 'object',
        properties: {
          _id: { type: 'string', example: '665f1c2a9b1e8a3f4c2d1e0a' },
          title: { type: 'string', example: 'Aprender Express' },
          description: { type: 'string', example: 'Rutas, middlewares y tests' },
          completed: { type: 'boolean', example: false },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      TaskCreate: {
        type: 'object',
        required: ['title'],
        additionalProperties: false,
        properties: {
          title: { type: 'string', minLength: 1, maxLength: 200, example: 'Aprender Express' },
          description: { type: 'string', maxLength: 2000, example: 'Rutas, middlewares y tests' },
          completed: { type: 'boolean', default: false },
        },
      },
      TaskUpdate: {
        type: 'object',
        minProperties: 1,
        additionalProperties: false,
        properties: {
          title: { type: 'string', minLength: 1, maxLength: 200 },
          description: { type: 'string', maxLength: 2000 },
          completed: { type: 'boolean', example: true },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['username', 'password'],
        properties: {
          username: { type: 'string', example: 'admin' },
          password: { type: 'string', format: 'password', example: 'admin123' },
        },
      },
      LoginResponse: {
        type: 'object',
        properties: {
          token: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
          tokenType: { type: 'string', example: 'Bearer' },
          expiresIn: { type: 'string', example: '1h' },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string', example: 'Datos inválidos' },
          details: { type: 'array', items: { type: 'string' }, example: ['title es obligatorio'] },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Health check (incluye ping a MongoDB)',
        responses: {
          200: {
            description: 'Servicio y base de datos operativos',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { status: { type: 'string', example: 'ok' }, db: { type: 'string', example: 'up' } },
                },
              },
            },
          },
          503: { description: 'La base de datos no responde' },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Obtener un token JWT con usuario y contraseña',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } },
        },
        responses: {
          200: {
            description: 'Token generado',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginResponse' } } },
          },
          400: errorResponse('Faltan username o password'),
          401: errorResponse('Credenciales inválidas'),
          429: errorResponse('Demasiadas peticiones (rate limit)'),
        },
      },
    },
    '/tasks': {
      get: {
        tags: ['Tasks'],
        summary: 'Listar todas las tareas (más recientes primero)',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Lista de tareas',
            content: {
              'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Task' } } },
            },
          },
          ...authErrors,
        },
      },
      post: {
        tags: ['Tasks'],
        summary: 'Crear una tarea',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/TaskCreate' } } },
        },
        responses: {
          201: taskResponse('Tarea creada'),
          400: errorResponse('Datos inválidos'),
          ...authErrors,
        },
      },
    },
    '/tasks/{id}': {
      parameters: [idParam],
      get: {
        tags: ['Tasks'],
        summary: 'Obtener una tarea por ID',
        security: [{ bearerAuth: [] }],
        responses: {
          200: taskResponse('Tarea encontrada'),
          400: errorResponse('ID inválido'),
          404: errorResponse('Tarea no encontrada'),
          ...authErrors,
        },
      },
      put: {
        tags: ['Tasks'],
        summary: 'Actualizar una tarea (solo los campos enviados)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/TaskUpdate' } } },
        },
        responses: {
          200: taskResponse('Tarea actualizada'),
          400: errorResponse('ID o datos inválidos'),
          404: errorResponse('Tarea no encontrada'),
          ...authErrors,
        },
      },
      delete: {
        tags: ['Tasks'],
        summary: 'Eliminar una tarea',
        security: [{ bearerAuth: [] }],
        responses: {
          204: { description: 'Tarea eliminada' },
          400: errorResponse('ID inválido'),
          404: errorResponse('Tarea no encontrada'),
          ...authErrors,
        },
      },
    },
  },
};
