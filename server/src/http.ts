import type { NextFunction, Request, Response } from 'express';
import { z, ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'error',
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Eintrag') => new HttpError(404, `${what} nicht gefunden.`, 'not_found');

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new HttpError(400, 'Ungültige Eingabe: ' + formatZod(r.error), 'validation_error', r.error.issues);
  }
  return r.data;
}

function formatZod(err: ZodError): string {
  return err.issues
    .slice(0, 3)
    .map((i) => (i.path.length ? `${i.path.join('.')}: ` : '') + i.message)
    .join('; ');
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  const anyErr = err as { type?: string; status?: number };
  if (anyErr?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'too_large', message: 'Die Datei ist zu groß.' } });
    return;
  }
  if (anyErr?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'invalid_json', message: 'Ungültiges JSON.' } });
    return;
  }
  // Never log request bodies (may contain confidential process data).
  console.error('[error]', err instanceof Error ? err.stack : String(err));
  res.status(500).json({ error: { code: 'internal', message: 'Interner Serverfehler.' } });
}
