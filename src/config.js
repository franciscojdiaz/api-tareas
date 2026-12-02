const REQUIRED_VARS = ['MONGO_URL', 'JWT_SECRET', 'AUTH_USER', 'AUTH_PASSWORD'];

/**
 * Lee la configuración desde variables de entorno.
 * Falla al arrancar si falta alguna variable obligatoria (mejor que fallar en mitad de una petición).
 */
export function loadConfig(env = process.env) {
  const missing = REQUIRED_VARS.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Faltan variables de entorno obligatorias: ${missing.join(', ')}`);
  }

  return {
    port: Number(env.PORT ?? 3001),
    mongo: {
      url: env.MONGO_URL,
      dbName: env.MONGO_DB ?? 'api_tareas',
    },
    cors: {
      origin: parseCorsOrigin(env.CORS_ORIGIN),
    },
    rateLimit: {
      windowMs: Number(env.RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000),
      limit: Number(env.RATE_LIMIT_MAX ?? 100),
    },
    auth: {
      user: env.AUTH_USER,
      password: env.AUTH_PASSWORD,
      jwtSecret: env.JWT_SECRET,
      jwtExpiresIn: env.JWT_EXPIRES_IN ?? '1h',
    },
  };
}

/** "*" (o vacío) permite cualquier origen; si no, lista separada por comas. */
function parseCorsOrigin(value) {
  if (!value || value.trim() === '*') return '*';
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
