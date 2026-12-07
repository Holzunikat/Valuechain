import session from 'express-session';
import type { DB } from '../db/database.js';

const DEFAULT_TTL_MS = 1000 * 60 * 60 * 12;

/** Persistent express-session store backed by the application's SQLite database. */
export class SqliteSessionStore extends session.Store {
  private cleanupTimer?: NodeJS.Timeout;

  constructor(private db: DB) {
    super();
    this.cleanupTimer = setInterval(() => this.prune(), 15 * 60 * 1000);
    this.cleanupTimer.unref();
  }

  prune(): void {
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  }

  private expiry(sess: session.SessionData): number {
    const exp = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : NaN;
    return Number.isFinite(exp) ? exp : Date.now() + DEFAULT_TTL_MS;
  }

  get(sid: string, cb: (err: unknown, session?: session.SessionData | null) => void): void {
    try {
      const r = this.db.prepare('SELECT data, expires_at FROM sessions WHERE sid = ?').get(sid) as
        | { data: string; expires_at: number }
        | undefined;
      if (!r || r.expires_at < Date.now()) return cb(null, null);
      cb(null, JSON.parse(r.data));
    } catch (e) {
      cb(e);
    }
  }

  set(sid: string, sess: session.SessionData, cb?: (err?: unknown) => void): void {
    try {
      this.db
        .prepare(
          `INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, ?)
           ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at`,
        )
        .run(sid, JSON.stringify(sess), this.expiry(sess));
      cb?.();
    } catch (e) {
      cb?.(e);
    }
  }

  touch(sid: string, sess: session.SessionData, cb?: (err?: unknown) => void): void {
    try {
      this.db.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?').run(this.expiry(sess), sid);
      cb?.();
    } catch (e) {
      cb?.(e);
    }
  }

  destroy(sid: string, cb?: (err?: unknown) => void): void {
    try {
      this.db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      cb?.();
    } catch (e) {
      cb?.(e);
    }
  }

  close(): void {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }
}
