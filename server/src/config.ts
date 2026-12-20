import path from 'node:path';
import { oneDriveConfigFromEnv, type OneDriveConfig } from './services/onedrive.js';
import { s3ConfigFromEnv, type S3Config } from './services/s3.js';

export interface AppConfig {
  env: 'development' | 'production' | 'test';
  port: number;
  host: string;
  databasePath: string;
  sessionSecret: string;
  adminUsername?: string;
  adminPassword?: string;
  backupToken?: string;
  appRoot: string;
  secureCookies: boolean;
  /** Gesetzt, wenn die Datenbank mit OneDrive synchronisiert wird (Render Free ohne Disk). */
  oneDrive?: OneDriveConfig;
  /** Gesetzt, wenn die Datenbank mit einem S3-kompatiblen Objektspeicher (z. B. Backblaze B2) synchronisiert wird. */
  s3?: S3Config;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const mode = (env.NODE_ENV === 'production' ? 'production' : env.NODE_ENV === 'test' ? 'test' : 'development') as AppConfig['env'];
  const appRoot = env.APP_ROOT ? path.resolve(env.APP_ROOT) : process.cwd();
  const sessionSecret = env.SESSION_SECRET ?? '';
  if (mode === 'production' && sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET muss in Produktion gesetzt sein (mindestens 32 Zeichen).');
  }
  const oneDrive = oneDriveConfigFromEnv(env);
  const s3 = s3ConfigFromEnv(env);
  if (oneDrive && s3) {
    throw new Error('Bitte nur einen Datenspeicher konfigurieren: entweder S3_* oder ONEDRIVE_*.');
  }
  return {
    env: mode,
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '0.0.0.0',
    databasePath: env.DATABASE_PATH ?? path.join(appRoot, 'data', 'valuechain.sqlite'),
    sessionSecret: sessionSecret || 'dev-only-insecure-session-secret-change-me',
    adminUsername: env.ADMIN_USERNAME || undefined,
    adminPassword: env.ADMIN_PASSWORD || undefined,
    backupToken: env.BACKUP_TOKEN && env.BACKUP_TOKEN.length >= 32 ? env.BACKUP_TOKEN : undefined,
    appRoot,
    secureCookies: mode === 'production' && env.INSECURE_COOKIES !== 'true',
    oneDrive,
    s3,
  };
}
