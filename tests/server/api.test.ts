import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { setup } from './helpers';
import type { ActivityWithProcesses, Diagram, DiagramSummary, ProcessDetail } from '../../shared/types';

type Ctx = Awaited<ReturnType<typeof setup>>;
let t: Ctx;
beforeEach(async () => {
  t = await setup();
});
afterEach(() => t.close());

const valueChain = async () => (await t.get(`/api/projects/${t.projectId}/value-chain`)).body.activities as ActivityWithProcesses[];
const find = (list: ActivityWithProcesses[], name: string) => list.find((a) => a.name === name)!;
const diagrams = async () => (await t.get(`/api/projects/${t.projectId}/diagrams`)).body as DiagramSummary[];
const xmlOf = async (id: string) => ((await t.get(`/api/diagrams/${id}`)).body as Diagram).xml;

describe('security', () => {
  it('rejects unauthenticated access to company data', async () => {
    const anon = request(t.app);
    expect((await anon.get('/api/projects')).status).toBe(401);
    expect((await anon.get(`/api/projects/${t.projectId}/diagrams`)).status).toBe(401);
    expect((await anon.get('/api/backup/database')).status).toBe(401);
    expect((await anon.get('/api/health')).status).toBe(200);
  });
  it('rejects wrong passwords and requires CSRF token for mutations', async () => {
    const anon = request(t.app);
    const bad = await anon.post('/api/auth/login').set('X-Requested-With', 'valuechain').send({ username: 'admin', password: 'falsch' });
    expect(bad.status).toBe(401);
    const noCsrf = await t.agent.post(`/api/projects/${t.projectId}/activities`).send({ name: 'X', activityType: 'primary' });
    expect(noCsrf.status).toBe(403);
  });
  it('rate-limits login attempts', async () => {
    const anon = request(t.app);
    let last = 0;
    for (let i = 0; i < 12; i++) {
      last = (await anon.post('/api/auth/login').set('X-Requested-With', 'valuechain').send({ username: 'x', password: 'y' })).status;
    }
    expect(last).toBe(429);
  });
  it('rejects BPMN with entity declarations', async () => {
    const r = await t.post(`/api/projects/${t.projectId}/diagrams`, {
      name: 'evil',
      xml: '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"/>',
    });
    expect(r.status).toBe(400);
  });
});

describe('carpentry template and examples', () => {
  it('seeds the carpentry value chain and 10 example diagrams', async () => {
    const vc = await valueChain();
    expect(vc.filter((a) => a.activityType === 'primary')).toHaveLength(5);
    expect(vc.filter((a) => a.activityType === 'supporting')).toHaveLength(4);
    expect(find(vc, 'Produktion').processes).toHaveLength(19);
    const ds = await diagrams();
    expect(ds).toHaveLength(10);
    expect(ds.find((d) => d.name === 'Qualitätskontrolle')!.usage.length).toBeGreaterThan(1);
    const qc = find(vc, 'Produktion').processes.find((p) => p.name === 'Qualitätskontrolle')!;
    expect(qc.diagramCount).toBe(2);
    const detail = (await t.get(`/api/processes/${qc.id}`)).body as ProcessDetail;
    expect(detail.layout?.mode).toBe('horizontal');
    expect(detail.layout?.visible).toHaveLength(2);
  });
});

describe('separation of company structure and process library', () => {
  it('restructuring never modifies BPMN XML', async () => {
    const before = await Promise.all((await diagrams()).map(async (d) => [d.id, await xmlOf(d.id)] as const));
    let vc = await valueChain();
    const prod = find(vc, 'Produktion');
    await t.patch(`/api/activities/${prod.id}`, { name: 'Fertigung', color: '#ffffff' });
    const primary = vc.filter((a) => a.activityType === 'primary').map((a) => a.id).reverse();
    const supporting = vc.filter((a) => a.activityType === 'supporting').map((a) => a.id);
    // move one supporting activity to primary
    primary.push(supporting.pop()!);
    expect((await t.put(`/api/projects/${t.projectId}/value-chain/order`, { primary, supporting })).status).toBe(200);
    vc = await valueChain();
    expect(vc.filter((a) => a.activityType === 'primary')).toHaveLength(6);
    // move a process between activities
    const proc = find(vc, 'Fertigung').processes.find((p) => p.name === 'Qualitätskontrolle')!;
    await t.patch(`/api/processes/${proc.id}`, { activityId: find(vc, 'Kundenservice').id, name: 'QK neu' });
    vc = await valueChain();
    expect(find(vc, 'Kundenservice').processes.some((p) => p.name === 'QK neu' && p.diagramCount === 2)).toBe(true);
    for (const [id, xml] of before) expect(await xmlOf(id)).toBe(xml);
  });

  it('deleting an activity keeps its diagrams in the library', async () => {
    const vc = await valueChain();
    const service = find(vc, 'Kundenservice');
    expect((await t.del(`/api/activities/${service.id}`)).status).toBe(200);
    const d = (await diagrams()).find((x) => x.name === 'Reklamationsmanagement')!;
    expect(d).toBeDefined();
    expect(d.usage).toHaveLength(0);
  });

  it('restoring a template keeps diagrams', async () => {
    await t.post(`/api/projects/${t.projectId}/value-chain/template`, { template: 'empty' });
    expect(await valueChain()).toHaveLength(0);
    expect(await diagrams()).toHaveLength(10);
    await t.post(`/api/projects/${t.projectId}/value-chain/template`, { template: 'porter' });
    expect(await valueChain()).toHaveLength(9);
    await t.post(`/api/projects/${t.projectId}/value-chain/template`, { template: 'carpentry' });
    expect((await diagrams()).every((d) => d.usage.length > 0)).toBe(true);
  });

  it('distinguishes removing a reference, duplicating and deleting', async () => {
    const vc = await valueChain();
    const proc = find(vc, 'Produktion').processes.find((p) => p.name === 'Qualitätskontrolle')!;
    const detail = (await t.get(`/api/processes/${proc.id}`)).body as ProcessDetail;
    const d = detail.diagrams[0];
    // remove reference
    await t.del(`/api/processes/${proc.id}/links/${d.id}`);
    expect((await diagrams()).some((x) => x.id === d.id)).toBe(true);
    // link it to two processes
    const other = find(vc, 'Produktion').processes.find((p) => p.name === 'Zuschnitt')!;
    await t.post(`/api/processes/${proc.id}/links`, { diagramId: d.id });
    await t.post(`/api/processes/${other.id}/links`, { diagramId: d.id });
    expect((await t.get(`/api/diagrams/${d.id}`)).body.usage.length).toBeGreaterThanOrEqual(2);
    // duplicate = independent copy
    const copy = (await t.post(`/api/diagrams/${d.id}/duplicate`, {})).body as Diagram;
    expect(copy.id).not.toBe(d.id);
    expect(copy.xml).toBe(await xmlOf(d.id));
    expect(copy.usage).toHaveLength(0);
    // delete permanently
    expect((await t.del(`/api/diagrams/${d.id}`)).status).toBe(200);
    expect((await t.get(`/api/diagrams/${d.id}`)).status).toBe(404);
    expect((await t.get(`/api/diagrams/${copy.id}`)).status).toBe(200);
  });
});

describe('diagram persistence', () => {
  it('saves with revision conflict detection and versions', async () => {
    const d = (await diagrams())[0];
    const xml = await xmlOf(d.id);
    const changed = xml.replace('</bpmn:definitions>', '<!-- x --></bpmn:definitions>');
    const ok = await t.put(`/api/diagrams/${d.id}/xml`, { xml: changed, revision: d.revision, createVersion: true });
    expect(ok.status).toBe(200);
    expect(ok.body.revision).toBe(d.revision + 1);
    const conflict = await t.put(`/api/diagrams/${d.id}/xml`, { xml, revision: d.revision });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('revision_conflict');
    const versions = (await t.get(`/api/diagrams/${d.id}/versions`)).body;
    expect(versions.length).toBeGreaterThan(0);
    const restored = await t.post(`/api/diagrams/${d.id}/versions/${versions[0].id}/restore`);
    expect(restored.status).toBe(200);
  });

  it('stores element metadata per diagram element', async () => {
    const d = (await diagrams()).find((x) => x.name === 'Qualitätskontrolle')!;
    const r = await t.put(`/api/diagrams/${d.id}/elements/Activity_freigabe/metadata`, { machines: 'CNC-Fräse XY', checklist: [{ id: 'a', text: 'ok' }] });
    expect(r.status).toBe(200);
    const full = (await t.get(`/api/diagrams/${d.id}`)).body as Diagram;
    expect(full.metadata.Activity_freigabe.machines).toBe('CNC-Fräse XY');
    expect(full.metadata.Activity_pruefung.qc?.criteria).toContain('Maßhaltigkeit');
  });

  it('creates processes with blank diagrams and multiple diagrams per process', async () => {
    const vc = await valueChain();
    const act = find(vc, 'Kundenservice');
    const p = (await t.post(`/api/activities/${act.id}/processes`, { name: 'Testprozess' })).body;
    await t.post(`/api/processes/${p.id}/diagrams`, { name: 'Teil A' });
    await t.post(`/api/processes/${p.id}/diagrams`, { name: 'Teil B' });
    const detail = (await t.get(`/api/processes/${p.id}`)).body as ProcessDetail;
    expect(detail.diagrams.map((d) => d.name)).toEqual(['Teil A', 'Teil B']);
    await t.put(`/api/processes/${p.id}/diagram-order`, { ids: [detail.diagrams[1].id, detail.diagrams[0].id] });
    expect(((await t.get(`/api/processes/${p.id}`)).body as ProcessDetail).diagrams[0].name).toBe('Teil B');
  });
});

describe('search', () => {
  it('finds activities, processes, BPMN elements and metadata', async () => {
    const r = (await t.get(`/api/projects/${t.projectId}/search?q=Holzfeuchte`)).body;
    expect(r.some((x: { kind: string }) => x.kind === 'element')).toBe(true);
    const m = (await t.get(`/api/projects/${t.projectId}/search?q=Kantenanleimmaschine`)).body;
    expect(m[0].elementId).toBe('Activity_kante');
    const a = (await t.get(`/api/projects/${t.projectId}/search?q=Beschaffung`)).body;
    expect(a[0].kind).toBe('activity');
  });
});

describe('backup and restore', () => {
  it('restores a complete JSON backup', async () => {
    const backup = (await t.get(`/api/projects/${t.projectId}/backup`)).body;
    expect(backup.format).toBe('valuechain-backup');
    await t.post(`/api/projects/${t.projectId}/value-chain/template`, { template: 'empty' });
    await Promise.all((await diagrams()).map((d) => t.del(`/api/diagrams/${d.id}`)));
    expect(await diagrams()).toHaveLength(0);
    const r = await t.post(`/api/projects/${t.projectId}/restore`, backup);
    expect(r.status).toBe(200);
    expect(r.body.diagrams).toBe(10);
    const vc = await valueChain();
    expect(vc).toHaveLength(9);
    const qc = find(vc, 'Produktion').processes.find((p) => p.name === 'Qualitätskontrolle')!;
    const detail = (await t.get(`/api/processes/${qc.id}`)).body as ProcessDetail;
    expect(detail.diagrams).toHaveLength(2);
    expect(detail.layout?.visible).toHaveLength(2);
    const ds = await diagrams();
    const qcd = ds.find((d) => d.name === 'Qualitätskontrolle')!;
    expect(((await t.get(`/api/diagrams/${qcd.id}`)).body as Diagram).metadata.Activity_pruefung).toBeDefined();
  });

  it('rejects invalid backups', async () => {
    const r = await t.post(`/api/projects/${t.projectId}/restore`, { format: 'other' });
    expect(r.status).toBe(400);
  });

  it('downloads a SQLite snapshot', async () => {
    const r = await t.get('/api/backup/database').buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(r.status).toBe(200);
    expect((r.body as Buffer).subarray(0, 15).toString()).toBe('SQLite format 3');
  });
});
