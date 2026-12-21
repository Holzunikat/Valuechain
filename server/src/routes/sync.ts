import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../http.js';
import type { SyncState } from '../services/syncState.js';

export interface SyncRouterOptions {
  state: SyncState;
  /** Lädt die Datenbank sofort in den externen Speicher hoch (falls konfiguriert). */
  flushStorage?: () => Promise<{ error?: string } | void>;
}

/**
 * Sync-Knopf: Das Gerät hat vorher alle ausstehenden Änderungen gespeichert. Der Server schreibt die Datenbank
 * sofort in den Speicher (statt nach ~30 s) und erhöht den Sync-Zähler, damit die anderen Geräte neu laden.
 */
export function syncRouter({ state, flushStorage }: SyncRouterOptions) {
  const r = Router();

  r.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(state.get());
  });

  r.post('/', async (req, res) => {
    const body = parse(
      z.object({ clientId: z.string().trim().min(1).max(100), device: z.string().trim().min(1).max(60) }),
      req.body,
    );
    let storage: { ok: boolean; error?: string } | null = null;
    if (flushStorage) {
      const result = await flushStorage();
      storage = result?.error ? { ok: false, error: result.error } : { ok: true };
    }
    const info = state.mark(body.clientId, body.device);
    res.json({ ...info, storage });
  });

  return r;
}
