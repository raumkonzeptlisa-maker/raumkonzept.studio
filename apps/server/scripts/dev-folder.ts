import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { LocalDatabase, Passwords } from './local-database';

/** Zugangsdaten eines Ordners zum Entwickeln. Sie bleiben auf diesem Rechner. */
export interface Secrets {
  authSecret: string;
  backupKey: string;
  passwords?: Partial<Passwords>;
}
const fileIn = (folder: string) => path.join(folder, 'zugang.json');

export function readSecrets(folder: string): Secrets {
  const file = fileIn(folder);
  const stored = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  return {
    authSecret: randomBytes(32).toString('hex'),
    backupKey: randomBytes(32).toString('hex'),
    ...stored,
  };
}

export const writeSecrets = (folder: string, secrets: Secrets): void =>
  writeFileSync(fileIn(folder), JSON.stringify(secrets), { mode: 0o600 });

/** Einstellungen für Server und Befehle. Die Datei braucht `pnpm studio …` neben dem Server. */
export function environmentOf(folder: string, secrets: Secrets, urls: LocalDatabase['urls']) {
  const env = {
    PORT: process.env.PORT ?? '4180',
    PUBLIC_URL: process.env.PUBLIC_URL ?? 'http://localhost:5173',
    DATABASE_APP_URL: urls.istudio_app,
    DATABASE_AUTH_URL: urls.istudio_auth,
    DATABASE_OWNER_URL: urls.istudio_owner,
    DATABASE_BACKUP_URL: urls.istudio_backup,
    AUTH_SECRET: secrets.authSecret,
    MAIL_FOLDER: path.join(folder, 'post'),
    FILES_FOLDER: path.join(folder, 'dateien'),
    BACKUP_FOLDER: path.join(folder, 'sicherungen'),
    BACKUP_KEY: secrets.backupKey,
  };
  writeFileSync(
    path.join(folder, 'umgebung.env'),
    Object.entries(env)
      .map(([key, value]) => `${key}="${value}"\n`)
      .join(''),
    { mode: 0o600 },
  );
  return env;
}
