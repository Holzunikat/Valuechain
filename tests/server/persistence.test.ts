import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../../server/src/db/database';
import { createProject, listProjects } from '../../server/src/repositories/projects';

describe('database file persistence', () => {
  it('keeps data across restarts and does not re-run migrations', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-'));
    const file = path.join(dir, 'db.sqlite');
    const db1 = openDatabase(file);
    createProject(db1, 'Persistenztest');
    db1.close();
    const db2 = openDatabase(file);
    expect(listProjects(db2).map((p) => p.name)).toEqual(['Persistenztest']);
    const versions = db2.prepare('SELECT version FROM schema_migrations').all();
    expect(versions).toHaveLength(1);
    db2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
