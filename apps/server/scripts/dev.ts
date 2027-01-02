import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/app';
import { readConfig } from '../src/config';
import { environmentOf, readSecrets, writeSecrets } from './dev-folder';
import { startLocalDatabase } from './local-database';

/** Server samt Datenbank zum Entwickeln. Alles liegt in `.daten` und bleibt beim Beenden erhalten. */
const folder = path.resolve(process.env.DEV_FOLDER ?? path.join(import.meta.dirname, '../.daten'));
mkdirSync(folder, { recursive: true, mode: 0o700 });
const secrets = readSecrets(folder);
const database = await startLocalDatabase({
  folder: path.join(folder, 'datenbank'),
  passwords: secrets.passwords,
  onCreated: (passwords) => writeSecrets(folder, { ...secrets, passwords }),
});
const env = environmentOf(folder, secrets, database.urls);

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
