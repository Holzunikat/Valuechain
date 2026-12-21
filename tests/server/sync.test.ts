import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { setup } from './helpers';

type Ctx = Awaited<ReturnType<typeof setup>>;
let t: Ctx | undefined;
afterEach(() => t?.close());

describe('Sync-Knopf', () => {
  it('verlangt Anmeldung und CSRF-Token', async () => {
    t = await setup();
    expect((await request(t.app).get('/api/sync')).status).toBe(401);
    expect((await t.agent.post('/api/sync').send({ clientId: 'ipad', device: 'iPad' })).status).toBe(403);
  });

  it('meldet einen Sync an alle Geräte und lädt sofort in den Speicher hoch', async () => {
    let flushes = 0;
    t = await setup({
      flushStorage: async () => {
        flushes++;
      },
    });
    const before = (await t.get('/api/sync')).body;
    expect(before.clientId).toBeNull();
    expect(before.at).toBeNull();

    const r = await t.post('/api/sync', { clientId: 'ipad-1', device: 'iPad' });
    expect(r.status).toBe(200);
    expect(r.body.storage).toEqual({ ok: true });
    expect(flushes).toBe(1);
    expect(r.body.stamp).not.toBe(before.stamp);

    const after = (await t.get('/api/sync')).body;
    expect(after).toMatchObject({ stamp: r.body.stamp, clientId: 'ipad-1', device: 'iPad' });
    expect(typeof after.at).toBe('string');

    const second = await t.post('/api/sync', { clientId: 'pc-1', device: 'Windows-PC' });
    expect(second.body.stamp).not.toBe(r.body.stamp);
    expect((await t.get('/api/sync')).body.device).toBe('Windows-PC');
  });

  it('meldet einen fehlgeschlagenen Upload zurück', async () => {
    t = await setup({ flushStorage: async () => ({ error: 'HTTP 403, AccessDenied' }) });
    const r = await t.post('/api/sync', { clientId: 'ipad-1', device: 'iPad' });
    expect(r.status).toBe(200);
    expect(r.body.storage).toEqual({ ok: false, error: 'HTTP 403, AccessDenied' });
  });

  it('funktioniert ohne externen Speicher', async () => {
    t = await setup();
    const r = await t.post('/api/sync', { clientId: 'ipad-1', device: 'iPad' });
    expect(r.status).toBe(200);
    expect(r.body.storage).toBeNull();
  });

  it('lehnt ungültige Eingaben ab', async () => {
    t = await setup();
    expect((await t.post('/api/sync', { clientId: '', device: 'iPad' })).status).toBe(400);
  });
});
