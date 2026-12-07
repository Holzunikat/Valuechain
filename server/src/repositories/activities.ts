import { randomUUID } from 'node:crypto';
import type { DB } from '../db/database.js';
import { nowIso } from '../db/database.js';
import type { ActivityDisplayConfig, ActivityType, ActivityWithProcesses, ValueChainActivity } from '../../../shared/types.js';
import { mapActivity } from './rows.js';
import { listProcessesForProject, duplicateProcess } from './processes.js';

export function getActivity(db: DB, id: string): ValueChainActivity | undefined {
  const r = db.prepare('SELECT * FROM value_chain_activities WHERE id = ?').get(id);
  return r ? mapActivity(r) : undefined;
}

export function listActivities(db: DB, projectId: string): ValueChainActivity[] {
  return db
    .prepare('SELECT * FROM value_chain_activities WHERE project_id = ? ORDER BY activity_type DESC, display_order, created_at')
    .all(projectId)
    .map(mapActivity);
}

export function getValueChain(db: DB, projectId: string): ActivityWithProcesses[] {
  const processes = listProcessesForProject(db, projectId);
  return listActivities(db, projectId).map((a) => ({ ...a, processes: processes.filter((p) => p.activityId === a.id) }));
}

export interface NewActivity {
  name: string;
  activityType: ActivityType;
  description?: string;
  color?: string;
  displayConfig?: ActivityDisplayConfig;
  displayOrder?: number;
}

export function createActivity(db: DB, projectId: string, input: NewActivity): ValueChainActivity {
  const id = randomUUID();
  const now = nowIso();
  const order =
    input.displayOrder ??
    ((db
      .prepare('SELECT COALESCE(MAX(display_order), -1) + 1 AS n FROM value_chain_activities WHERE project_id = ? AND activity_type = ?')
      .get(projectId, input.activityType) as { n: number }).n);
  db.prepare(
    `INSERT INTO value_chain_activities (id, project_id, name, description, activity_type, display_order, color, display_config, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    projectId,
    input.name,
    input.description ?? '',
    input.activityType,
    order,
    input.color ?? (input.activityType === 'primary' ? '#dbeafe' : '#e2e8f0'),
    JSON.stringify(input.displayConfig ?? {}),
    now,
    now,
  );
  return getActivity(db, id)!;
}

export function updateActivity(
  db: DB,
  id: string,
  patch: Partial<Pick<ValueChainActivity, 'name' | 'description' | 'color' | 'activityType' | 'displayConfig'>>,
): ValueChainActivity | undefined {
  const a = getActivity(db, id);
  if (!a) return undefined;
  let order = a.displayOrder;
  if (patch.activityType && patch.activityType !== a.activityType) {
    order = (db
      .prepare('SELECT COALESCE(MAX(display_order), -1) + 1 AS n FROM value_chain_activities WHERE project_id = ? AND activity_type = ?')
      .get(a.projectId, patch.activityType) as { n: number }).n;
  }
  db.prepare(
    'UPDATE value_chain_activities SET name = ?, description = ?, color = ?, activity_type = ?, display_config = ?, display_order = ?, updated_at = ? WHERE id = ?',
  ).run(
    patch.name ?? a.name,
    patch.description ?? a.description,
    patch.color ?? a.color,
    patch.activityType ?? a.activityType,
    JSON.stringify(patch.displayConfig ? { ...a.displayConfig, ...patch.displayConfig } : a.displayConfig),
    order,
    nowIso(),
    id,
  );
  return getActivity(db, id);
}

/** Deletes an activity and its processes. BPMN diagrams are NOT deleted (only their links). */
export function deleteActivity(db: DB, id: string): boolean {
  return db.prepare('DELETE FROM value_chain_activities WHERE id = ?').run(id).changes > 0;
}

/** Sets order and category of all activities in one transaction. */
export function reorderActivities(db: DB, projectId: string, primary: string[], supporting: string[]): void {
  const stmt = db.prepare(
    'UPDATE value_chain_activities SET activity_type = ?, display_order = ?, updated_at = ? WHERE id = ? AND project_id = ?',
  );
  const now = nowIso();
  db.transaction(() => {
    primary.forEach((id, i) => stmt.run('primary', i, now, id, projectId));
    supporting.forEach((id, i) => stmt.run('supporting', i, now, id, projectId));
  })();
}

export function duplicateActivity(db: DB, id: string): ValueChainActivity | undefined {
  const a = getActivity(db, id);
  if (!a) return undefined;
  return db.transaction(() => {
    // shift following activities to place copy directly after the original
    db.prepare(
      'UPDATE value_chain_activities SET display_order = display_order + 1 WHERE project_id = ? AND activity_type = ? AND display_order > ?',
    ).run(a.projectId, a.activityType, a.displayOrder);
    const copy = createActivity(db, a.projectId, {
      name: `${a.name} (Kopie)`,
      activityType: a.activityType,
      description: a.description,
      color: a.color,
      displayConfig: a.displayConfig,
      displayOrder: a.displayOrder + 1,
    });
    const procs = db.prepare('SELECT id FROM processes WHERE activity_id = ? ORDER BY display_order').all(id) as { id: string }[];
    for (const p of procs) duplicateProcess(db, p.id, { targetActivityId: copy.id, keepName: true });
    return copy;
  })();
}

