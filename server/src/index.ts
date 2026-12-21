import { loadConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { createApp } from './app.js';
import { bootstrap } from './bootstrap.js';
import { DatabaseSync } from './services/dbSync.js';
import { OneDriveStore } from './services/onedrive.js';
import { S3Store } from './services/s3.js';

async function main() {
  const config = loadConfig();

  // Ohne persistente Disk (Render Free) liegt die Datenbank dauerhaft in einem externen Speicher
  // (S3-kompatibel, z. B. Backblaze B2, oder OneDrive): vor dem Öffnen laden, Änderungen laufend zurückschreiben.
  const remote = config.s3 ? new S3Store(config.s3) : config.oneDrive ? new OneDriveStore(config.oneDrive) : undefined;
  const sync = remote ? new DatabaseSync(remote, config.databasePath) : undefined;
  if (sync) await sync.restore();
  else if (config.env === 'production') {
    console.warn('Hinweis: Kein externer Datenspeicher konfiguriert (S3_* oder ONEDRIVE_*). Daten liegen nur unter DATABASE_PATH und brauchen eine persistente Disk.');
  }

  // Migrationen laufen beim Start (nicht beim Build).
  const db = openDatabase(config.databasePath);
  const { app, templates, store } = createApp(db, config, {
    storageStatus: sync && (() => sync.status()),
    flushStorage: sync &&
      (async () => {
        await sync.flush();
        return { error: sync.lastError };
      }),
  });
  await bootstrap(db, config, templates);
  if (sync) {
    sync.attach(db);
    await sync.flush(); // neue Datenbank sofort anlegen bzw. Migrationen sichern
  }

  const server = app.listen(config.port, config.host, () => {
    console.log(`Valuechain läuft auf http://${config.host}:${config.port} (${config.env})`);
  });

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    console.log('Beende Server …');
    setTimeout(() => process.exit(1), 25_000).unref();
    server.close(async () => {
      try {
        await sync?.close();
      } finally {
        store.close();
        db.close();
        process.exit(0);
      }
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
