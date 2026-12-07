import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db/database.js';
import { HttpError, parse } from '../http.js';
import { createRateLimiter, newCsrfToken, requireAuth } from '../auth/middleware.js';
import { PASSWORD_MIN_LENGTH, verifyPassword } from '../auth/password.js';
import { deleteSessionsOfUser, findUserById, findUserByUsername, setPassword, toUser } from '../repositories/users.js';

// Dummy hash so that unknown users take the same time as wrong passwords.
const DUMMY_HASH = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');

export function authRouter(db: DB): Router {
  const r = Router();
  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Zu viele Anmeldeversuche. Bitte warten Sie 15 Minuten.',
  });

  r.post('/login', loginLimiter, async (req, res, next) => {
    // Custom header forces a CORS preflight for cross-site requests (login CSRF protection).
    if (req.get('x-requested-with') !== 'valuechain') throw new HttpError(403, 'Ungültige Anfrage.', 'csrf');
    const body = parse(z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(500) }), req.body);
    const user = findUserByUsername(db, body.username);
    const ok = await verifyPassword(body.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'Benutzername oder Passwort ist falsch.', 'invalid_credentials');
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = user.id;
      req.session.csrfToken = newCsrfToken();
      req.session.save((err2) => {
        if (err2) return next(err2);
        res.json({ user: toUser(user), csrfToken: req.session.csrfToken });
      });
    });
  });

  r.get('/me', (req, res) => {
    const user = req.session.userId ? findUserById(db, req.session.userId) : undefined;
    if (!user) {
      res.status(401).json({ error: { code: 'unauthenticated', message: 'Nicht angemeldet.' } });
      return;
    }
    if (!req.session.csrfToken) req.session.csrfToken = newCsrfToken();
    res.json({ user: toUser(user), csrfToken: req.session.csrfToken });
  });

  r.post('/logout', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie('vc.sid');
      res.json({ ok: true });
    });
  });

  r.post('/password', requireAuth, async (req, res) => {
    const body = parse(
      z.object({ currentPassword: z.string().min(1).max(500), newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(500) }),
      req.body,
    );
    const user = findUserById(db, req.session.userId!);
    if (!user || !(await verifyPassword(body.currentPassword, user.password_hash))) {
      throw new HttpError(400, 'Das aktuelle Passwort ist falsch.', 'invalid_credentials');
    }
    await setPassword(db, user.id, body.newPassword);
    deleteSessionsOfUser(db, user.id, req.sessionID);
    res.json({ ok: true });
  });

  return r;
}
