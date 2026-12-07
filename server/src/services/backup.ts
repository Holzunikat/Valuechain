import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { DB } from '../db/database.js';
import { nowIso } from '../db/database.js';
import type { ProjectBackup } from '../../../shared/types.js';
import { looksLikeBpmn } from '../../../shared/bpmnText.js';
import { getProject } from '../repositories/projects.js';
import { listActivities } from '../repositories/activities.js';
import { getProcess } from '../repositories/processes.js';
import { json } from '../repositories/rows.js';
import { HttpError, parse } from '../http.js';

export function exportProject(db: DB, projectId: string): ProjectBackup {
  const project = getProject(db, projectId);
  if (!project) throw new HttpError(404, 'Projekt nicht gefunden.', 'not_found');
  const processIds = (db.prepare('SELECT id FROM processes WHERE project_id = ? ORDER BY display_order').all(projectId) as { id: string }[]).map(
    (r) => r.id,
  );
  const diagrams = (db.prepare('SELECT * FROM bpmn_diagrams WHERE project_id = ? ORDER BY created_at').all(projectId) as Array<
    Record<string, string | number>
  >).map((r) => ({
    id: r.id as string,
    projectId: r.project_id as string,
    name: r.name as string,
    description: r.description as string,
    version: r.version as string,
    revision: r.revision as number,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    xml: r.bpmn_xml as string,
  }));
  const links = (db
    .prepare(
      `SELECT l.process_id, l.diagram_id, l.display_order FROM process_diagram_links l
       JOIN processes p ON p.id = l.process_id WHERE p.project_id = ?`,
    )
    .all(projectId) as Array<Record<string, string | number>>).map((r) => ({
    processId: r.process_id as string,
    diagramId: r.diagram_id as string,
    displayOrder: r.display_order as number,
  }));
  const elementMetadata = (db
    .prepare(
      `SELECT m.diagram_id, m.element_id, m.data FROM diagram_element_metadata m
       JOIN bpmn_diagrams d ON d.id = m.diagram_id WHERE d.project_id = ?`,
    )
    .all(projectId) as Array<Record<string, string>>).map((r) => ({ diagramId: r.diagram_id, elementId: r.element_id, data: json(r.data, {}) }));
  const layouts = (db
    .prepare(`SELECT l.process_id, l.layout FROM diagram_layouts l JOIN processes p ON p.id = l.process_id WHERE p.project_id = ?`)
    .all(projectId) as Array<Record<string, string>>).map((r) => ({ processId: r.process_id, layout: json(r.layout, { mode: 'single' as const, visible: [] }) }));

  return {
    format: 'valuechain-backup',
    formatVersion: 1,
    exportedAt: nowIso(),
    project,
    activities: listActivities(db, projectId),
    processes: processIds.map((id) => getProcess(db, id)!),
    diagrams,
    links,
    elementMetadata,
    layouts,
  };
}

const str = (max = 20000) => z.string().max(max);
const id = z.string().min(1).max(100);

const backupSchema = z.object({
  format: z.literal('valuechain-backup'),
  formatVersion: z.literal(1),
  project: z.object({ name: str(200), description: str().optional().default(''), settings: z.record(z.unknown()).optional().default({}) }),
  activities: z
    .array(
      z.object({
        id,
        name: str(200),
        description: str().optional().default(''),
        activityType: z.enum(['primary', 'supporting']),
        displayOrder: z.number().int(),
        color: str(30).optional().default('#e2e8f0'),
        displayConfig: z.record(z.unknown()).optional().default({}),
      }),
    )
    .max(500),
  processes: z
    .array(
      z.object({
        id,
        activityId: id,
        name: str(300),
        description: str().optional().default(''),
        owner: str(200).optional().default(''),
        status: z.enum(['draft', 'in_review', 'released', 'archived']).optional().default('draft'),
        displayOrder: z.number().int(),
        metadata: z.record(z.unknown()).optional().default({}),
      }),
    )
    .max(10000),
  diagrams: z
    .array(
      z.object({
        id,
        name: str(300),
        description: str().optional().default(''),
        version: str(50).optional().default('1.0'),
        xml: z.string().max(10_000_000),
      }),
    )
    .max(5000),
  links: z.array(z.object({ processId: id, diagramId: id, displayOrder: z.number().int() })).max(50000),
  elementMetadata: z.array(z.object({ diagramId: id, elementId: str(200), data: z.record(z.unknown()) })).max(200000),
  layouts: z.array(z.object({ processId: id, layout: z.record(z.unknown()) })).max(10000),
});

/**
 * Restores a JSON backup into an existing project, replacing its complete content.
 * All IDs are re-generated; relationships are re-mapped. Runs in one transaction.
 */
export function importProject(db: DB, projectId: string, data: unknown): { activities: number; processes: number; diagrams: number } {
  const b = parse(backupSchema, data);
  for (const d of b.diagrams) {
    if (!looksLikeBpmn(d.xml)) throw new HttpError(400, `Diagramm „${d.name}" enthält kein gültiges BPMN-2.0-XML.`, 'invalid_bpmn');
  }
  const now = nowIso();
  db.transaction(() => {
    db.prepare('DELETE FROM value_chain_activities WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM bpmn_diagrams WHERE project_id = ?').run(projectId);
    db.prepare('UPDATE projects SET name = ?, description = ?, settings = ?, updated_at = ? WHERE id = ?').run(
      b.project.name,
      b.project.description,
      JSON.stringify(b.project.settings),
      now,
      projectId,
    );
    const actMap = new Map<string, string>();
    const insA = db.prepare(
      `INSERT INTO value_chain_activities (id, project_id, name, description, activity_type, display_order, color, display_config, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const a of b.activities) {
      const nid = randomUUID();
      actMap.set(a.id, nid);
      insA.run(nid, projectId, a.name, a.description, a.activityType, a.displayOrder, a.color, JSON.stringify(a.displayConfig), now, now);
    }
    const procMap = new Map<string, string>();
    const insP = db.prepare(
      `INSERT INTO processes (id, project_id, activity_id, name, description, owner, status, display_order, metadata, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const p of b.processes) {
      const aid = actMap.get(p.activityId);
      if (!aid) throw new HttpError(400, `Prozess „${p.name}" verweist auf eine unbekannte Aktivität.`, 'invalid_backup');
      const nid = randomUUID();
      procMap.set(p.id, nid);
      insP.run(nid, projectId, aid, p.name, p.description, p.owner, p.status, p.displayOrder, JSON.stringify(p.metadata), now, now);
    }
    // re-map related process references inside process metadata
    for (const [, nid] of procMap) {
      const r = db.prepare('SELECT metadata FROM processes WHERE id = ?').get(nid) as { metadata: string };
      const md = json<{ relatedProcessIds?: string[] }>(r.metadata, {});
      if (md.relatedProcessIds?.length) {
        md.relatedProcessIds = md.relatedProcessIds.map((x) => procMap.get(x)).filter(Boolean) as string[];
        db.prepare('UPDATE processes SET metadata = ? WHERE id = ?').run(JSON.stringify(md), nid);
      }
    }
    const diaMap = new Map<string, string>();
    const insD = db.prepare(
      `INSERT INTO bpmn_diagrams (id, project_id, name, description, bpmn_xml, version, revision, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    );
    for (const d of b.diagrams) {
      const nid = randomUUID();
      diaMap.set(d.id, nid);
      insD.run(nid, projectId, d.name, d.description, d.xml, d.version, now, now);
    }
    const insL = db.prepare('INSERT OR IGNORE INTO process_diagram_links (process_id, diagram_id, display_order, created_at) VALUES (?, ?, ?, ?)');
    for (const l of b.links) {
      const p = procMap.get(l.processId);
      const d = diaMap.get(l.diagramId);
      if (p && d) insL.run(p, d, l.displayOrder, now);
    }
    const insM = db.prepare('INSERT OR REPLACE INTO diagram_element_metadata (diagram_id, element_id, data, updated_at) VALUES (?, ?, ?, ?)');
    for (const m of b.elementMetadata) {
      const d = diaMap.get(m.diagramId);
      if (!d) continue;
      const data = { ...m.data } as Record<string, unknown>;
      if (typeof data.linkedDiagramId === 'string') data.linkedDiagramId = diaMap.get(data.linkedDiagramId);
      insM.run(d, m.elementId, JSON.stringify(data), now);
    }
    const insLay = db.prepare('INSERT OR REPLACE INTO diagram_layouts (process_id, layout, updated_at) VALUES (?, ?, ?)');
    for (const l of b.layouts) {
      const p = procMap.get(l.processId);
      if (!p) continue;
      const layout = l.layout as { visible?: string[] };
      const mapped = { ...l.layout, visible: (layout.visible ?? []).map((x) => diaMap.get(x)).filter(Boolean) };
      insLay.run(p, JSON.stringify(mapped), now);
    }
  })();
  return { activities: b.activities.length, processes: b.processes.length, diagrams: b.diagrams.length };
}

/** Creates a consistent SQLite snapshot using the online backup API. Returns temp file path. */
export async function createDatabaseSnapshot(db: DB, targetDir = os.tmpdir()): Promise<string> {
  const file = path.join(targetDir, `valuechain-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.sqlite`);
  await db.backup(file);
  return file;
}

export function removeFileQuietly(file: string): void {
  fs.promises.unlink(file).catch(() => undefined);
}
