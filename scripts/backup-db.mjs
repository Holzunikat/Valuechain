#!/usr/bin/env node
/**
 * Creates a consistent SQLite backup using SQLite's online backup API (safe while the app is running).
 *
 *   DATABASE_PATH=/var/data/valuechain.sqlite BACKUP_DIR=/var/data/backups node scripts/backup-db.mjs
 *
 * Keeps the newest BACKUP_KEEP (default 14) files. NOTE: backups on the same Render disk do not protect
 * against loss of that disk – download them regularly (see docs/backup.md, scripts/remote-backup.sh).
 */
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const file = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'valuechain.sqlite');
const dir = process.env.BACKUP_DIR || path.join(path.dirname(file), 'backups');
const keep = Number(process.env.BACKUP_KEEP || 14);
fs.mkdirSync(dir, { recursive: true });
const target = path.join(dir, `valuechain-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
const db = new Database(file, { readonly: true, fileMustExist: true });
await db.backup(target);
db.close();
const files = fs.readdirSync(dir).filter((f) => /^valuechain-.*\.sqlite$/.test(f)).sort().reverse();
for (const f of files.slice(keep)) fs.unlinkSync(path.join(dir, f));
console.log(`Sicherung erstellt: ${target}`);
