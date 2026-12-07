#!/usr/bin/env node
/**
 * Creates the admin account or resets its password directly in the SQLite database.
 *
 *   DATABASE_PATH=/var/data/valuechain.sqlite NEW_PASSWORD='…' node scripts/reset-admin-password.mjs [username]
 *
 * On Render: open the service "Shell" tab and run the command there (the persistent disk is mounted).
 * All sessions of the user are invalidated.
 */
import Database from 'better-sqlite3';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import path from 'node:path';

const username = process.argv[2] || process.env.ADMIN_USERNAME || 'admin';
const password = process.env.NEW_PASSWORD;
const file = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'valuechain.sqlite');

if (!password || password.length < 10) {
  console.error('Bitte NEW_PASSWORD (mindestens 10 Zeichen) als Umgebungsvariable setzen.');
  process.exit(1);
}
const db = new Database(file, { fileMustExist: true });
db.pragma('foreign_keys = ON');
const salt = randomBytes(16);
const N = 16384, r = 8, p = 1;
const hash = scryptSync(password, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 });
const stored = ['scrypt', N, r, p, salt.toString('base64'), hash.toString('base64')].join('$');
const now = new Date().toISOString();
const user = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(username);
if (user) {
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(stored, now, user.id);
  const sessions = db.prepare('SELECT sid, data FROM sessions').all();
  for (const s of sessions) {
    try {
      if (JSON.parse(s.data).userId === user.id) db.prepare('DELETE FROM sessions WHERE sid = ?').run(s.sid);
    } catch {
      /* ignore */
    }
  }
  console.log(`Passwort für „${username}" wurde zurückgesetzt.`);
} else {
  db.prepare('INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), username, stored, 'admin', now, now);
  console.log(`Administrator „${username}" wurde angelegt.`);
}
db.close();
