import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, type DB } from '../../server/src/db/database';
import { createProject, listProjects } from '../../server/src/repositories/projects';
import { DatabaseSync, DB_FILE_NAME } from '../../server/src/services/dbSync';
import { OneDriveStore, RemoteConflictError, oneDriveConfigFromEnv, type RemoteStore, type UploadOptions } from '../../server/src/services/onedrive';

/** Entfernter Speicher im Arbeitsspeicher, verhält sich bei eTags wie OneDrive. */
class MemoryStore implements RemoteStore {
  description = 'Testspeicher';
  files = new Map<string, { data: Buffer; etag: string }>();
  failDownload = false;
  private n = 0;
  async download(name: string) {
    if (this.failDownload) throw new Error('Netzwerkfehler');
    return this.files.get(name) ?? null;
  }
  async upload(name: string, data: Buffer, options: UploadOptions = {}) {
    const existing = this.files.get(name);
    if (options.mustNotExist && existing) throw new RemoteConflictError();
    if (options.ifMatch && existing?.etag !== options.ifMatch) throw new RemoteConflictError();
    const etag = `etag-${++this.n}`;
    this.files.set(name, { data: Buffer.from(data), etag });
    return { etag };
  }
}

const dirs: string[] = [];
const dbs: DB[] = [];
function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-sync-'));
  dirs.push(dir);
  return path.join(dir, 'db.sqlite');
}
function open(file: string) {
  const db = openDatabase(file);
  dbs.push(db);
  return db;
}
const quiet = { log: () => undefined, pollMs: 60_000 };

afterEach(() => {
  for (const db of dbs.splice(0)) if (db.open) db.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('Datenbank-Synchronisation mit OneDrive', () => {
  it('überlebt einen Neustart ohne lokale Disk (neue Instanz lädt aus dem Speicher)', async () => {
    const remote = new MemoryStore();
    const syncA = new DatabaseSync(remote, tmpFile(), quiet);
    const fileA = (syncA as unknown as { localPath: string }).localPath;
    expect(await syncA.restore()).toBe('new');
    const dbA = open(fileA);
    syncA.attach(dbA);
    createProject(dbA, 'Tischlerei');
    await syncA.close();
    expect(remote.files.has(DB_FILE_NAME)).toBe(true);
    expect([...remote.files.keys()].some((k) => k.startsWith('sicherungen/'))).toBe(true);

    // Zweite Instanz mit leerem Dateisystem
    const fileB = tmpFile();
    const syncB = new DatabaseSync(remote, fileB, quiet);
    expect(await syncB.restore()).toBe('downloaded');
    const dbB = open(fileB);
    expect(listProjects(dbB).map((p) => p.name)).toEqual(['Tischlerei']);
    syncB.attach(dbB);
    expect(syncB.isDirty()).toBe(false);
  });

  it('lädt nur bei Änderungen hoch', async () => {
    const remote = new MemoryStore();
    const file = tmpFile();
    const sync = new DatabaseSync(remote, file, { ...quiet, dailyBackups: false });
    await sync.restore();
    const db = open(file);
    sync.attach(db);
    await sync.flush();
    const etag = remote.files.get(DB_FILE_NAME)!.etag;
    await sync.flush();
    expect(remote.files.get(DB_FILE_NAME)!.etag).toBe(etag);
    createProject(db, 'Neu');
    expect(sync.isDirty()).toBe(true);
    await sync.flush();
    expect(remote.files.get(DB_FILE_NAME)!.etag).not.toBe(etag);
  });

  it('bricht den Start ab, wenn OneDrive nicht erreichbar ist (keine leere Datenbank)', async () => {
    const remote = new MemoryStore();
    remote.failDownload = true;
    await expect(new DatabaseSync(remote, tmpFile(), quiet).restore()).rejects.toThrow('Netzwerkfehler');
  });

  it('sichert bei einem Konflikt die fremde Fassung, bevor sie überschrieben wird', async () => {
    const remote = new MemoryStore();
    const file = tmpFile();
    const sync = new DatabaseSync(remote, file, { ...quiet, dailyBackups: false });
    await sync.restore();
    const db = open(file);
    sync.attach(db);
    await sync.flush();
    // Eine andere Instanz schreibt dazwischen
    await remote.upload(DB_FILE_NAME, Buffer.from('fremd'));
    createProject(db, 'Meins');
    await sync.flush();
    const conflicts = [...remote.files.entries()].filter(([k]) => k.startsWith('konflikte/'));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0][1].data.toString()).toBe('fremd');
    expect(remote.files.get(DB_FILE_NAME)!.data.toString()).not.toBe('fremd');
    expect(sync.status().error).toBeUndefined();
  });

  it('meldet Upload-Fehler im Status und versucht es später erneut', async () => {
    const remote = new MemoryStore();
    const file = tmpFile();
    const sync = new DatabaseSync(remote, file, { ...quiet, dailyBackups: false });
    await sync.restore();
    const db = open(file);
    sync.attach(db);
    const original = remote.upload.bind(remote);
    remote.upload = async () => {
      throw new Error('HTTP 503');
    };
    await sync.flush();
    expect(sync.status()).toMatchObject({ error: 'HTTP 503', pending: true });
    remote.upload = original;
    await sync.flush();
    expect(sync.status()).toMatchObject({ pending: false });
    expect(sync.status().error).toBeUndefined();
  });
});

describe('OneDrive-Konfiguration', () => {
  it('ist ohne Variablen deaktiviert', () => {
    expect(oneDriveConfigFromEnv({})).toBeUndefined();
  });
  it('verlangt alle Pflichtwerte', () => {
    expect(() => oneDriveConfigFromEnv({ ONEDRIVE_CLIENT_ID: 'x' })).toThrow(/ONEDRIVE_TENANT_ID.*ONEDRIVE_CLIENT_SECRET.*ONEDRIVE_USER/);
  });
  it('setzt den Standardordner', () => {
    const cfg = oneDriveConfigFromEnv({ ONEDRIVE_TENANT_ID: 't', ONEDRIVE_CLIENT_ID: 'c', ONEDRIVE_CLIENT_SECRET: 's', ONEDRIVE_USER: 'u@firma.at' });
    expect(cfg).toMatchObject({ folder: 'Valuechain', user: 'u@firma.at' });
  });
});

describe('OneDriveStore', () => {
  it('meldet sich an, lädt hoch und erkennt Konflikte (412)', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let conflict = false;
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('login.microsoftonline.com')) return Response.json({ access_token: 'tok', expires_in: 3600 });
      if (url.endsWith('/createUploadSession')) {
        if (conflict) return new Response(null, { status: 412 });
        return Response.json({ uploadUrl: 'https://upload.example/session' });
      }
      if (url === 'https://upload.example/session') return Response.json({ eTag: 'neu' }, { status: 201 });
      return new Response(null, { status: 404 });
    }) as typeof fetch;
    const store = new OneDriveStore({ tenantId: 't', clientId: 'c', clientSecret: 's', user: 'u@firma.at', folder: 'Valuechain' }, fakeFetch);

    expect(await store.download('fehlt.sqlite')).toBeNull();
    expect(await store.upload('a.sqlite', Buffer.from('abc'), { ifMatch: 'alt' })).toEqual({ etag: 'neu' });
    const session = calls.find((c) => c.url.endsWith('/createUploadSession'))!;
    expect(session.url).toBe('https://graph.microsoft.com/v1.0/users/u%40firma.at/drive/root:/Valuechain/a.sqlite:/createUploadSession');
    expect((session.init!.headers as Record<string, string>)['if-match']).toBe('alt');
    const put = calls.find((c) => c.url === 'https://upload.example/session')!;
    expect((put.init!.headers as Record<string, string>).authorization).toBeUndefined();
    expect(calls.filter((c) => c.url.includes('login.microsoftonline.com'))).toHaveLength(1);

    conflict = true;
    await expect(store.upload('a.sqlite', Buffer.from('abc'), { ifMatch: 'alt' })).rejects.toBeInstanceOf(RemoteConflictError);
  });
});

describe('Änderungen anderer Prozesse', () => {
  it('erkennt Schreibvorgänge über eine zweite Verbindung (z. B. Passwort-Reset-Skript)', async () => {
    const remote = new MemoryStore();
    const file = tmpFile();
    const sync = new DatabaseSync(remote, file, { ...quiet, dailyBackups: false });
    await sync.restore();
    const db = open(file);
    sync.attach(db);
    await sync.flush();
    const other = open(file);
    createProject(other, 'Von außen');
    expect(sync.isDirty()).toBe(true);
  });
});
