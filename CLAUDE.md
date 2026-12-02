# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. Keep it in sync with `AGENTS.md` (the same guidance for other AI agents).

`api-tareas` is a REST task API ("API de tareas") with JWT auth, CORS, rate limiting and Swagger docs. The original assignment spec is in `../ref/ref-api-tarea.md`.

## Stack

Node.js (ES modules, `"type": "module"`), Express 4, MongoDB native driver 6 (no Mongoose), Jest 30 + Supertest. Auth with `jsonwebtoken`, `cors`, `express-rate-limit`, `swagger-ui-express`. Config via `dotenv` (`.env`, see `.env.example`).

## Commands

```bash
npm install
npm run dev                                  # node --watch src/index.js
npm start                                    # node src/index.js
npm test                                     # all tests (Jest runs with --experimental-vm-modules for ESM)
npm run test:coverage
npm test -- src/__tests__/auth.test.js       # single file
npm test -- -t "devuelve 404"                # tests matching a name
```

Tests need a real MongoDB at `MONGO_URL` (read from `.env`). Locally it is the `cc-mongodb` container of the Docker project `micro-infra`, on host port **27018** with root auth (`?authSource=admin`). Each test file creates a throwaway DB `${MONGO_DB_TEST}_<random>` and drops it in `afterAll`, so files run in parallel safely.

## Architecture

- `src/app.js` exports `createApp({ db, config })`, which builds the Express app **without** `listen()`. Dependencies are injected so tests can pass a temporary DB, a custom config (e.g. low rate limit, restricted CORS) or a failing fake DB. `src/index.js` is the only place that connects to Mongo and listens.
- `src/config.js` `loadConfig(env)` validates required env vars (`MONGO_URL`, `JWT_SECRET`, `AUTH_USER`, `AUTH_PASSWORD`) and returns a nested config object.
- Middleware order in `createApp`: cors → `express.json({ limit: '10kb' })` → `/health`, `/openapi.json`, `/docs` (not rate-limited) → rate limiter → `/auth` → `/tasks` (behind `requireAuth`) → 404 → error handler.
- Routers are factories (`createTasksRouter(collection)`, `createAuthRouter(authConfig)`, `createHealthRouter(db)`) in `src/routes/`.
- Auth: single user from env; `POST /auth/login { username, password }` returns an HS256 JWT. `src/middlewares/auth.js` verifies `Authorization: Bearer` with `algorithms: ['HS256']`.
- Validation: `src/validation/task.validation.js` (`validateTask(body, { partial })`, `parseObjectId`). Strict types + rejecting unknown fields is what prevents NoSQL injection — keep it that way when adding fields.
- Errors: Express 4 does not catch async errors, so wrap async handlers in `asyncHandler` (`src/middlewares/errors.js`). Error body shape is `{ error, details? }`; unexpected errors become a generic 500.
- OpenAPI spec lives in `src/docs/openapi.js` (hand-written object). **When adding or changing a route, update the spec too**; `app.test.js` checks the documented paths.

## Conventions

- Project documentation (README), API messages and test names are written in Spanish; keep user-facing text in Spanish unless told otherwise.
- Every endpoint change needs Supertest tests in `src/__tests__/`.
