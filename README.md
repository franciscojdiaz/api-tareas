# api-tareas

API REST para gestionar tareas, hecha con **Express 4** y **MongoDB** (driver nativo 6.x) y testeada con **Jest 30 + Supertest**.

Incluye autenticación con **JWT**, **CORS**, **rate limit** y documentación **OpenAPI 3 / Swagger UI**.

## Requisitos

- Node.js 20 o superior (probado con Node 24).
- MongoDB en marcha. En local se usa el contenedor `cc-mongodb` del proyecto Docker `micro-infra`, publicado en el puerto **27018** del host.

## Puesta en marcha

```bash
npm install
cp .env.example .env     # y ajusta los valores (sobre todo JWT_SECRET y AUTH_PASSWORD)
npm run dev              # desarrollo, se reinicia al guardar (node --watch)
npm start                # producción
```

La API queda en `http://localhost:3001` y la documentación en **`http://localhost:3001/docs`**.

### Variables de entorno

| Variable | Obligatoria | Por defecto | Descripción |
|----------|:-----------:|-------------|-------------|
| `MONGO_URL` | ✅ | — | Cadena de conexión, p. ej. `mongodb://mongo:change_me_mongo@localhost:27018/?authSource=admin` |
| `MONGO_DB` | | `api_tareas` | Base de datos que usa la API |
| `MONGO_DB_TEST` | | `api_tareas_test` | Prefijo de las bases de datos temporales de los tests |
| `AUTH_USER` | ✅ | — | Usuario que acepta `POST /auth/login` |
| `AUTH_PASSWORD` | ✅ | — | Contraseña que acepta `POST /auth/login` |
| `JWT_SECRET` | ✅ | — | Secreto con el que se firman los tokens |
| `JWT_EXPIRES_IN` | | `1h` | Validez del token (`15m`, `1h`, `7d`…) |
| `CORS_ORIGIN` | | `*` | `*` o lista de orígenes separados por comas |
| `RATE_LIMIT_WINDOW_MS` | | `900000` | Ventana del rate limit (15 min) |
| `RATE_LIMIT_MAX` | | `100` | Peticiones máximas por IP en la ventana |
| `PORT` | | `3001` | Puerto HTTP |

Si falta una variable obligatoria, la API no arranca y muestra cuál falta.

## Endpoints

| Método | Ruta | Auth | Acción | Respuestas |
|--------|------|:----:|--------|------------|
| GET | `/health` | | Health check (hace ping a MongoDB) | 200, 503 |
| POST | `/auth/login` | | Obtener un token `{ username, password }` | 200, 400, 401 |
| GET | `/tasks` | 🔒 | Listar todas las tareas (las más recientes primero) | 200 |
| GET | `/tasks/:id` | 🔒 | Obtener una tarea | 200, 400, 404 |
| POST | `/tasks` | 🔒 | Crear tarea `{ title, description?, completed? }` | 201, 400 |
| PUT | `/tasks/:id` | 🔒 | Actualizar los campos enviados | 200, 400, 404 |
| DELETE | `/tasks/:id` | 🔒 | Eliminar una tarea | 204, 400, 404 |
| GET | `/docs` | | Swagger UI | 200 |
| GET | `/openapi.json` | | Especificación OpenAPI en JSON | 200 |

🔒 = requiere `Authorization: Bearer <token>`. Sin token o con uno inválido o expirado se devuelve **401**. Si se supera el rate limit, **429**.

Los errores tienen siempre el formato `{ "error": "mensaje", "details": ["..."] }` (`details` solo aparece en los errores de validación).

### Esquema de una tarea

```javascript
{
  _id: ObjectId,
  title: String,        // obligatorio, 1-200 caracteres
  description: String,  // opcional, hasta 2000 caracteres (por defecto "")
  completed: Boolean,   // por defecto false
  createdAt: Date,
  updatedAt: Date
}
```

### Ejemplo de uso

```bash
# 1. Obtener el token
TOKEN=$(curl -s -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "admin123"}' | jq -r .token)

# 2. Crear una tarea
curl -X POST http://localhost:3001/tasks \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title": "Aprender Express"}'

# 3. Listar las tareas
curl http://localhost:3001/tasks -H "Authorization: Bearer $TOKEN"
```

En Swagger UI (`/docs`): ejecuta `POST /auth/login`, copia el `token`, pulsa **Authorize** y pégalo. A partir de ahí puedes probar todas las rutas de `/tasks` desde el navegador.

## Tests

```bash
npm test                                   # todos los tests
npm run test:coverage                      # con informe de cobertura
npm test -- src/__tests__/auth.test.js     # un solo fichero
npm test -- -t "devuelve 404"              # tests cuyo nombre coincida
```

Los tests usan el MongoDB real indicado en `MONGO_URL`. Cada fichero de test crea su propia base de datos temporal (`api_tareas_test_<aleatorio>`) y la borra al terminar, así que pueden ejecutarse en paralelo y no tocan los datos de la API.

| Fichero | Qué cubre |
|---------|-----------|
| `tasks.test.js` | CRUD completo, validaciones (incluida la inyección NoSQL), IDs inválidos, 404, JSON mal formado, cuerpo demasiado grande, error 500 y ciclo completo |
| `auth.test.js` | Login (200/400/401) y middleware JWT (sin token, otro esquema, firma incorrecta, expirado, `alg: none`, mal formado) |
| `app.test.js` | Health check (200/503), CORS (preflight y lista de orígenes), rate limit (429), Swagger, 404 de rutas y `loadConfig` |

## Estructura

```
src/
  index.js                    # Punto de entrada: conecta a Mongo y llama a app.listen()
  app.js                      # createApp({ db, config }): monta la app SIN arrancarla
  config.js                   # Lee y valida las variables de entorno
  routes/
    auth.routes.js            # POST /auth/login -> JWT
    tasks.routes.js           # CRUD de /tasks
    health.routes.js          # GET /health
  middlewares/
    auth.js                   # requireAuth: verifica el Bearer token
    errors.js                 # asyncHandler, 404 y manejador de errores
  validation/
    task.validation.js        # validateTask y parseObjectId
  docs/
    openapi.js                # Especificación OpenAPI 3
  __tests__/
    helpers/testApp.js        # Config de test, BD temporal y obtención de token
    tasks.test.js
    auth.test.js
    app.test.js
jest.config.js
```

## Decisiones de diseño

- **`app.js` separado de `index.js`.** `createApp` construye la app sin llamar a `listen()`, así Supertest la prueba en memoria. Además recibe `db` y `config` como parámetros (inyección de dependencias): los tests pasan una base de datos temporal, una configuración con un rate limit bajo o una BD que falla, sin tocar variables globales.
- **Driver nativo de MongoDB, sin Mongoose**, tal como pide el enunciado. La validación de la entrada se hace a mano en `task.validation.js`.
- **Validación estricta de tipos.** Se rechazan los campos desconocidos y cualquier valor que no sea del tipo esperado. Así se evita la inyección NoSQL (por ejemplo `{"title": {"$gt": ""}}`) y que se sobrescriban `_id` o `createdAt` con un `PUT`.
- **Los IDs se validan con una regex de 24 caracteres hexadecimales**, porque `ObjectId.isValid` también acepta cualquier cadena de 12 caracteres.
- **`PUT` actualiza solo los campos enviados** (`$set`) y siempre actualiza `updatedAt`. Si el cuerpo viene vacío, devuelve 400.
- **Autenticación con un único usuario configurado por variables de entorno.** El enunciado no pide gestionar usuarios. La comparación de credenciales se hace en tiempo constante (`timingSafeEqual`) y el JWT se verifica fijando `HS256`, así se rechazan los tokens con `alg: none`.
- **Rate limit global por IP**, que protege `/auth/login` de ataques de fuerza bruta y `/tasks` de abusos. `/health` y `/docs` quedan fuera del límite para que los sistemas de monitorización no se bloqueen.
- **Errores controlados.** Los errores inesperados devuelven un 500 genérico sin detalles internos y se registran en la consola. El JSON mal formado da 400 y los cuerpos de más de 10 kb dan 413.
