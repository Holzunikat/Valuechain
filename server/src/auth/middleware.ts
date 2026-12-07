import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../http.js';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
    csrfToken?: string;
  }
}

export function newCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.session?.userId) return next(new HttpError(401, 'Bitte melden Sie sich an.', 'unauthenticated'));
  next();
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Synchronizer-token CSRF protection: mutating requests need the session's token in X-CSRF-Token. */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE.has(req.method)) return next();
  const expected = req.session?.csrfToken;
  const got = req.get('x-csrf-token');
  if (!expected || !got || !safeEqual(expected, got)) {
    return next(new HttpError(403, 'Ungültiges Sicherheitstoken. Bitte Seite neu laden.', 'csrf'));
  }
  next();
}

/** Simple in-memory rate limiter (single instance deployment). */
export function createRateLimiter(opts: { windowMs: number; max: number; message: string }) {
  const hits = new Map<string, { count: number; reset: number }>();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, opts.windowMs);
  timer.unref();
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + opts.windowMs });
      return next();
    }
    entry.count++;
    if (entry.count > opts.max) return next(new HttpError(429, opts.message, 'rate_limited'));
    next();
  };
}
