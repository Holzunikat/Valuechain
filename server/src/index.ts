import { loadConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { createApp } from './app.js';
import { bootstrap } from './bootstrap.js';

async function main() {
  const config = loadConfig();
  // Database lives on the persistent disk; migrations run at startup (not during build).
  const db = openDatabase(config.databasePath);
  const { app, templates, store } = createApp(db, config);
  await bootstrap(db, config, templates);

  const server = app.listen(config.port, config.host, () => {
    console.log(`Valuechain läuft auf http://${config.host}:${config.port} (${config.env})`);
  });

  const shutdown = () => {
    console.log('Beende Server …');
    server.close(() => {
      store.close();
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
