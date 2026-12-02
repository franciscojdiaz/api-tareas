import jwt from 'jsonwebtoken';

/** Exige un header `Authorization: Bearer <token>` con un JWT válido y no expirado. */
export function requireAuth(jwtSecret) {
  return (req, res, next) => {
    const [scheme, token] = (req.get('authorization') ?? '').split(' ');

    if (scheme !== 'Bearer' || !token) {
      res.set('WWW-Authenticate', 'Bearer');
      return res.status(401).json({ error: 'Token de autenticación requerido' });
    }

    try {
      req.user = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
      next();
    } catch {
      res.set('WWW-Authenticate', 'Bearer error="invalid_token"');
      res.status(401).json({ error: 'Token inválido o expirado' });
    }
  };
}
