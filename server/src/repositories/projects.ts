import { randomUUID } from 'node:crypto';
import type { DB } from '../db/database.js';
import { nowIso } from '../db/database.js';
import type { Project, ProjectSettings } from '../../../shared/types.js';
import { mapProject } from './rows.js';

export function listProjects(db: DB): Project[] {
  return db.prepare('SELECT * FROM projects ORDER BY created_at').all().map(mapProject);
}

export function getProject(db: DB, id: string): Project | undefined {
  const r = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  return r ? mapProject(r) : undefined;
}

export function createProject(db: DB, name: string, settings: ProjectSettings = { showMargin: true }): Project {
  const id = randomUUID();
  const now = nowIso();
  db.prepare('INSERT INTO projects (id, name, description, settings, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    name,
    '',
    JSON.stringify(settings),
    now,
    now,
  );
  return getProject(db, id)!;
}

export function updateProject(
  db: DB,
  id: string,
  patch: { name?: string; description?: string; settings?: ProjectSettings },
): Project | undefined {
  const p = getProject(db, id);
  if (!p) return undefined;
  const settings = patch.settings ? { ...p.settings, ...patch.settings } : p.settings;
  db.prepare('UPDATE projects SET name = ?, description = ?, settings = ?, updated_at = ? WHERE id = ?').run(
    patch.name ?? p.name,
    patch.description ?? p.description,
    JSON.stringify(settings),
    nowIso(),
    id,
  );
  return getProject(db, id);
}
