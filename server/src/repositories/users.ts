import { randomUUID } from 'node:crypto';
import type { DB } from '../db/database.js';
import { nowIso } from '../db/database.js';
import type { User } from '../../../shared/types.js';
import { hashPassword } from '../auth/password.js';
import { json } from './rows.js';

interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  role: string;
}

export function countUsers(db: DB): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
}

export function findUserByUsername(db: DB, username: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username) as UserRow | undefined;
}

export function findUserById(db: DB, id: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
}

export const toUser = (r: UserRow): User => ({ id: r.id, username: r.username, role: r.role });

export async function createUser(db: DB, username: string, password: string, role = 'admin'): Promise<User> {
  const id = randomUUID();
  const now = nowIso();
  db.prepare('INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    username,
    await hashPassword(password),
    role,
    now,
    now,
  );
  return { id, username, role };
}

export async function setPassword(db: DB, userId: string, password: string): Promise<void> {
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(await hashPassword(password), nowIso(), userId);
}

/** Invalidates all sessions of a user (e.g. after password change). */
export function deleteSessionsOfUser(db: DB, userId: string, exceptSid?: string): void {
  const rows = db.prepare('SELECT sid, data FROM sessions').all() as Array<{ sid: string; data: string }>;
  const del = db.prepare('DELETE FROM sessions WHERE sid = ?');
  for (const r of rows) {
    if (r.sid === exceptSid) continue;
    if (json<{ userId?: string }>(r.data, {}).userId === userId) del.run(r.sid);
  }
}

export function getUserSettings(db: DB, userId: string): Record<string, unknown> {
  const r = db.prepare('SELECT settings FROM user_settings WHERE user_id = ?').get(userId) as { settings: string } | undefined;
  return json(r?.settings, {});
}

export function saveUserSettings(db: DB, userId: string, settings: Record<string, unknown>): void {
  db.prepare(
    `INSERT INTO user_settings (user_id, settings, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET settings = excluded.settings, updated_at = excluded.updated_at`,
  ).run(userId, JSON.stringify(settings), nowIso());
}
