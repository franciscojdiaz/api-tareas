import { Router } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';

/** Comparación en tiempo constante (evita ataques de temporización). */
function safeEqual(a, b) {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * POST /auth/login  { username, password }  ->  { token, tokenType, expiresIn }
 * Las credenciales válidas se configuran con AUTH_USER y AUTH_PASSWORD.
 */
export function createAuthRouter({ user, password, jwtSecret, jwtExpiresIn }) {
  const router = Router();

  router.post('/login', (req, res) => {
    const { username, password: givenPassword } = req.body ?? {};

    if (typeof username !== 'string' || typeof givenPassword !== 'string' || !username || !givenPassword) {
      return res.status(400).json({ error: 'username y password son obligatorios' });
    }

    // Se comparan ambos siempre (sin cortocircuito) para no revelar cuál falló.
    const userOk = safeEqual(username, user);
    const passwordOk = safeEqual(givenPassword, password);
    if (!userOk || !passwordOk) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const token = jwt.sign({ sub: username }, jwtSecret, {
      algorithm: 'HS256',
      expiresIn: jwtExpiresIn,
    });
    res.json({ token, tokenType: 'Bearer', expiresIn: jwtExpiresIn });
  });

  return router;
}
