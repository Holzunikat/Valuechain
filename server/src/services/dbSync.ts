import fs from 'node:fs';
import path from 'node:path';
import type { DB } from '../db/database.js';
import { createDatabaseSnapshot } from './backup.js';
import { RemoteConflictError, type RemoteStore } from './onedrive.js';

export const DB_FILE_NAME = 'valuechain.sqlite';

export interface DatabaseSyncOptions {
  /** Frühestens so lange nach dem letzten Upload wird erneut hochgeladen (ms). */
  minIntervalMs?: number;
  /** Prüfintervall für Änderungen (ms). */
  pollMs?: number;
  /** Tägliche Kopie unter sicherungen/ ablegen. */
  dailyBackups?: boolean;
  now?: () => Date;
  log?: (message: string) => void;
}

/**
 * Hält die lokale SQLite-Datei mit einer Datei im entfernten Speicher (S3-Objektspeicher oder OneDrive) synchron.
 *
 * - Beim Start wird die Datei aus dem Speicher geladen, bevor die Datenbank geöffnet wird.
 * - Änderungen werden höchstens alle `minIntervalMs` als vollständiger Snapshot zurückgeschrieben.
 * - Beim Herunterfahren wird ein letzter Upload versucht.
 * - Jeder Upload prüft den eTag. Wurde die Datei zwischenzeitlich anders geändert (z. B. kurze Überlappung
 *   zweier Instanzen beim Deploy), wird die fremde Fassung unter konflikte/ gesichert und dann überschrieben.
 */
export class DatabaseSync {
  private etag?: string;
  private db?: DB;
  private uploadedChanges = -1;
  private lastUploadAt = 0;
  private running?: Promise<void>;
  private timer?: NodeJS.Timeout;
  private lastDailyBackup?: string;
  private readonly minIntervalMs: number;
  private readonly pollMs: number;
  private readonly dailyBackups: boolean;
  private readonly now: () => Date;
  private readonly log: (message: string) => void;
  lastError?: string;
  lastSuccessAt?: string;

  constructor(
    private remote: RemoteStore,
    private localPath: string,
    options: DatabaseSyncOptions = {},
  ) {
    this.minIntervalMs = options.minIntervalMs ?? 30_000;
    this.pollMs = options.pollMs ?? 5_000;
    this.dailyBackups = options.dailyBackups ?? true;
    this.now = options.now ?? (() => new Date());
    this.log = options.log ?? ((m) => console.log(m));
  }

  /**
   * Lädt die Datenbank aus dem entfernten Speicher. Muss vor `openDatabase` laufen.
   * Schlägt der Download fehl, wird abgebrochen – sonst würde eine leere Datenbank die echten Daten überschreiben.
   */
  async restore(): Promise<'downloaded' | 'new'> {
    const file = await this.remote.download(DB_FILE_NAME);
    if (!file) {
      this.log(`Keine Datenbank in ${this.remote.description} gefunden – sie wird beim ersten Speichern angelegt.`);
      return 'new';
    }
    fs.mkdirSync(path.dirname(this.localPath), { recursive: true });
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(this.localPath + suffix, { force: true });
    const tmp = `${this.localPath}.download`;
    fs.writeFileSync(tmp, file.data);
    fs.renameSync(tmp, this.localPath);
    this.etag = file.etag;
    this.log(`Datenbank aus ${this.remote.description} geladen (${Math.round(file.data.length / 1024)} KB).`);
    return 'downloaded';
  }

  /** Beginnt mit der Überwachung der geöffneten Datenbank. */
  attach(db: DB): void {
    this.db = db;
    if (this.etag) this.uploadedChanges = this.changes();
    this.timer = setInterval(() => {
      if (this.isDirty() && Date.now() - this.lastUploadAt >= this.minIntervalMs) void this.flush();
    }, this.pollMs);
    this.timer.unref();
  }

  /** Änderungszähler: eigene Schreibvorgänge (total_changes) plus Commits anderer Verbindungen (data_version). */
  private changes(): number {
    const own = (this.db!.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
    const others = this.db!.pragma('data_version', { simple: true }) as number;
    return own * 1_000_000 + others;
  }

  isDirty(): boolean {
    return !!this.db && (this.uploadedChanges < 0 || this.changes() !== this.uploadedChanges);
  }

  /** Lädt den aktuellen Stand hoch, sofern es Änderungen gibt. Parallele Aufrufe warten auf denselben Upload. */
  async flush(): Promise<void> {
    if (this.running) {
      await this.running;
      if (!this.isDirty()) return;
    }
    if (!this.isDirty()) return;
    this.running = this.upload().finally(() => {
      this.running = undefined;
    });
    await this.running;
  }

  private async upload(): Promise<void> {
    const db = this.db!;
    const changes = this.changes();
    this.lastUploadAt = Date.now();
    const snapshot = await createDatabaseSnapshot(db);
    try {
      const data = await fs.promises.readFile(snapshot);
      try {
        const res = await this.remote.upload(DB_FILE_NAME, data, this.etag ? { ifMatch: this.etag } : { mustNotExist: true });
        this.etag = res.etag;
      } catch (e) {
        if (!(e instanceof RemoteConflictError)) throw e;
        await this.preserveConflict();
        this.etag = (await this.remote.upload(DB_FILE_NAME, data)).etag;
      }
      this.uploadedChanges = changes;
      this.lastError = undefined;
      this.lastSuccessAt = this.now().toISOString();
      await this.dailyBackup(data);
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      this.log(`Sicherung nach ${this.remote.description} fehlgeschlagen: ${this.lastError}`);
    } finally {
      await fs.promises.unlink(snapshot).catch(() => undefined);
    }
  }

  private async preserveConflict(): Promise<void> {
    const other = await this.remote.download(DB_FILE_NAME);
    if (!other) return;
    const name = `konflikte/valuechain-${this.now().toISOString().replace(/[:.]/g, '-')}.sqlite`;
    await this.remote.upload(name, other.data);
    this.log(`Die Datenbank in ${this.remote.description} wurde zwischenzeitlich geändert. Die fremde Fassung liegt unter ${name}.`);
  }

  private async dailyBackup(data: Buffer): Promise<void> {
    if (!this.dailyBackups) return;
    const day = this.now().toISOString().slice(0, 10);
    if (this.lastDailyBackup === day) return;
    await this.remote.upload(`sicherungen/valuechain-${day}.sqlite`, data);
    this.lastDailyBackup = day;
  }

  status(): { storage: string; lastSuccessAt?: string; error?: string; pending: boolean } {
    return { storage: this.remote.description, lastSuccessAt: this.lastSuccessAt, error: this.lastError, pending: this.isDirty() };
  }

  /** Stoppt die Überwachung und schreibt ausstehende Änderungen zurück. */
  async close(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
  }
}
