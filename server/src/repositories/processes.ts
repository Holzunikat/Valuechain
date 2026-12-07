import { randomUUID } from 'node:crypto';
import type { DB } from '../db/database.js';
import { nowIso } from '../db/database.js';
import type { DiagramLayout, Process, ProcessMetadata, ProcessStatus, ProcessSummary } from '../../../shared/types.js';
import { mapLayout, mapProcess, mapProcessSummary } from './rows.js';

const SELECT_WITH_COUNT = `SELECT p.*, (SELECT COUNT(*) FROM process_diagram_links l WHERE l.process_id = p.id) AS diagram_count FROM processes p`;

export function listProcessesForProject(db: DB, projectId: string): ProcessSummary[] {
  return db
    .prepare(`${SELECT_WITH_COUNT} WHERE p.project_id = ? ORDER BY p.display_order, p.created_at`)
    .all(projectId)
    .map(mapProcessSummary);
}

export function listProcessesForActivity(db: DB, activityId: string): ProcessSummary[] {
  return db
    .prepare(`${SELECT_WITH_COUNT} WHERE p.activity_id = ? ORDER BY p.display_order, p.created_at`)
    .all(activityId)
    .map(mapProcessSummary);
}

export function getProcess(db: DB, id: string): Process | undefined {
  const r = db.prepare(`${SELECT_WITH_COUNT} WHERE p.id = ?`).get(id);
  return r ? mapProcess(r) : undefined;
}

export interface NewProcess {
  name: string;
  description?: string;
  owner?: string;
  status?: ProcessStatus;
  metadata?: ProcessMetadata;
  displayOrder?: number;
}

export function createProcess(db: DB, activityId: string, input: NewProcess): Process {
  const activity = db.prepare('SELECT project_id FROM value_chain_activities WHERE id = ?').get(activityId) as
    | { project_id: string }
    | undefined;
  if (!activity) throw new Error('activity not found');
  const id = randomUUID();
  const now = nowIso();
  const order =
    input.displayOrder ??
    (db.prepare('SELECT COALESCE(MAX(display_order), -1) + 1 AS n FROM processes WHERE activity_id = ?').get(activityId) as { n: number }).n;
  db.prepare(
    `INSERT INTO processes (id, project_id, activity_id, name, description, owner, status, display_order, metadata, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    activity.project_id,
    activityId,
    input.name,
    input.description ?? '',
    input.owner ?? '',
    input.status ?? 'draft',
    order,
    JSON.stringify(input.metadata ?? {}),
    now,
    now,
  );
  return getProcess(db, id)!;
}

export interface ProcessPatch {
  name?: string;
  description?: string;
  owner?: string;
  status?: ProcessStatus;
  metadata?: ProcessMetadata;
  activityId?: string;
}

export function updateProcess(db: DB, id: string, patch: ProcessPatch): Process | undefined {
  const p = getProcess(db, id);
  if (!p) return undefined;
  let order = p.displayOrder;
  if (patch.activityId && patch.activityId !== p.activityId) {
    order = (db.prepare('SELECT COALESCE(MAX(display_order), -1) + 1 AS n FROM processes WHERE activity_id = ?').get(patch.activityId) as { n: number }).n;
  }
  db.prepare(
    `UPDATE processes SET name = ?, description = ?, owner = ?, status = ?, metadata = ?, activity_id = ?, display_order = ?, updated_at = ? WHERE id = ?`,
  ).run(
    patch.name ?? p.name,
    patch.description ?? p.description,
    patch.owner ?? p.owner,
    patch.status ?? p.status,
    JSON.stringify(patch.metadata ? { ...p.metadata, ...patch.metadata } : p.metadata),
    patch.activityId ?? p.activityId,
    order,
    nowIso(),
    id,
  );
  return getProcess(db, id);
}

/** Deletes a process. Linked diagrams remain in the process library. */
export function deleteProcess(db: DB, id: string): boolean {
  return db.prepare('DELETE FROM processes WHERE id = ?').run(id).changes > 0;
}

export function reorderProcesses(db: DB, activityId: string, ids: string[]): void {
  const stmt = db.prepare('UPDATE processes SET display_order = ? WHERE id = ? AND activity_id = ?');
  db.transaction(() => ids.forEach((id, i) => stmt.run(i, id, activityId)))();
}

/** Duplicates process information and its diagram references (diagrams are shared, not copied). */
export function duplicateProcess(
  db: DB,
  id: string,
  opts: { targetActivityId?: string; keepName?: boolean } = {},
): Process | undefined {
  const p = getProcess(db, id);
  if (!p) return undefined;
  return db.transaction(() => {
    const copy = createProcess(db, opts.targetActivityId ?? p.activityId, {
      name: opts.keepName ? p.name : `${p.name} (Kopie)`,
      description: p.description,
      owner: p.owner,
      status: p.status,
      metadata: p.metadata,
    });
    db.prepare(
      `INSERT INTO process_diagram_links (process_id, diagram_id, display_order, created_at)
       SELECT ?, diagram_id, display_order, ? FROM process_diagram_links WHERE process_id = ?`,
    ).run(copy.id, nowIso(), id);
    const layout = getLayout(db, id);
    if (layout) saveLayout(db, copy.id, layout);
    return getProcess(db, copy.id)!;
  })();
}

export function getLayout(db: DB, processId: string): DiagramLayout | null {
  return mapLayout(db.prepare('SELECT layout FROM diagram_layouts WHERE process_id = ?').get(processId));
}

export function saveLayout(db: DB, processId: string, layout: DiagramLayout): void {
  db.prepare(
    `INSERT INTO diagram_layouts (process_id, layout, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(process_id) DO UPDATE SET layout = excluded.layout, updated_at = excluded.updated_at`,
  ).run(processId, JSON.stringify(layout), nowIso());
}
