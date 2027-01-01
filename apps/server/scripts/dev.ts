import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/app';
import { readConfig } from '../src/config';
import { startLocalDatabase } from './local-database';

/** Server samt Datenbank zum Entwickeln. Alles liegt in `.daten` und bleibt beim Beenden erhalten. */
const folder = path.resolve(process.env.DEV_FOLDER ?? path.join(import.meta.dirname, '../.daten'));
mkdirSync(folder, { recursive: true, mode: 0o700 });
const secretsFile = path.join(folder, 'zugang.json');
const secrets = existsSync(secretsFile) ? JSON.parse(readFileSync(secretsFile, 'utf8')) : undefined;
const authSecret: string = secrets?.authSecret ?? randomBytes(32).toString('hex');

const database = await startLocalDatabase({
  folder: path.join(folder, 'datenbank'),
  passwords: secrets?.passwords,
  onCreated: (passwords) =>
    writeFileSync(secretsFile, JSON.stringify({ authSecret, passwords }), { mode: 0o600 }),
});

const env = {
  PORT: process.env.PORT ?? '4180',
  PUBLIC_URL: process.env.PUBLIC_URL ?? 'http://localhost:5173',
  DATABASE_APP_URL: database.urls.istudio_app,
  DATABASE_AUTH_URL: database.urls.istudio_auth,
  DATABASE_OWNER_URL: database.urls.istudio_owner,
  AUTH_SECRET: authSecret,
  MAIL_FOLDER: path.join(folder, 'post'),
};
// Für `pnpm cli …`, das neben dem laufenden Server dieselbe Datenbank braucht.
writeFileSync(
  path.join(folder, 'umgebung.env'),
  Object.entries(env)
    .map(([key, value]) => `${key}="${value}"\n`)
    .join(''),
  { mode: 0o600 },
);

const config = readConfig(env);
const { app } = await createApp(config);
await app.listen(config.PORT, '127.0.0.1');
console.log(`Server bereit: ${await app.getUrl()}/api/health\nE-Mails: ${config.MAIL_FOLDER}`);

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await app.close();
  await database.stop();
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
