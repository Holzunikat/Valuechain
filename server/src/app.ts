import fs from 'node:fs';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import type { AppConfig } from './config.js';
import type { DB } from './db/database.js';
import { SqliteSessionStore } from './auth/sessionStore.js';
import { csrfProtection, requireAuth } from './auth/middleware.js';
import { authRouter } from './routes/auth.js';
import { apiRouter } from './routes/api.js';
import { syncRouter } from './routes/sync.js';
import { SyncState } from './services/syncState.js';
import { errorHandler, HttpError } from './http.js';
import { TemplateService } from './services/templates.js';
import { createDatabaseSnapshot, removeFileQuietly } from './services/backup.js';

export interface AppOptions {
  /** Zustand der externen Datenspeicherung (S3 oder OneDrive) für den Health-Check. */
  storageStatus?: () => { lastSuccessAt?: string; error?: string; pending: boolean };
  /** Sofortiger Upload in den externen Speicher (Sync-Knopf). */
  flushStorage?: () => Promise<{ error?: string } | void>;
}

export function createApp(db: DB, config: AppConfig, options: AppOptions = {}) {
  const app = express();
  const store = new SqliteSessionStore(db);
  const templates = new TemplateService(config.appRoot);
  const syncState = new SyncState();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render terminates TLS at its proxy

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"], // bpmn-js sets inline styles
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.secureCookies ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      const storage = options.storageStatus?.();
      res.json({
        status: 'ok',
        ...(storage && { sync: { ok: !storage.error, pending: storage.pending, lastSuccessAt: storage.lastSuccessAt ?? null } }),
      });
    } catch {
      res.status(503).json({ status: 'error' });
    }
  });

  // Token-protected database download for automated off-site backups (no session needed).
  app.get('/api/backup/database/token', async (req, res, next) => {
    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const expected = config.backupToken;
    if (!expected || token.length !== expected.length || !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
      return next(new HttpError(401, 'Ungültiges Backup-Token.', 'unauthenticated'));
    }
    const file = await createDatabaseSnapshot(db);
    res.download(file, 'valuechain-db.sqlite', () => removeFileQuietly(file));
  });

  app.use(express.json({ limit: '25mb' }));
  app.use(
    session({
      name: 'vc.sid',
      secret: config.sessionSecret,
      store,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        secure: config.secureCookies,
        sameSite: 'strict',
        maxAge: 1000 * 60 * 60 * 12,
      },
    }),
  );

  app.use('/api/auth', (req, res, next) => (req.path === '/login' ? next() : csrfProtection(req, res, next)), authRouter(db));
  app.use('/api/sync', requireAuth, csrfProtection, syncRouter({ state: syncState, flushStorage: options.flushStorage }));
  app.use('/api', requireAuth, csrfProtection, apiRouter(db, templates));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'API-Endpunkt nicht gefunden.', 'not_found')));

  // Serve the compiled React client (single origin).
  const clientDir = path.join(config.appRoot, 'dist', 'client');
  if (fs.existsSync(clientDir)) {
    app.use(express.static(clientDir, { index: false, maxAge: '1y', immutable: true }));
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return { app, store, templates };
}
