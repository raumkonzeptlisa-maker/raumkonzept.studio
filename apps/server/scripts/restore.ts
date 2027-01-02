import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { restoreBackup } from '../src/backup/restore';
import { describeRestore } from '../src/backup/report';
import { environmentOf, readSecrets, writeSecrets } from './dev-folder';
import { startLocalDatabase } from './local-database';

/** Spielt eine Sicherung zum Ausprobieren in einen neuen Ordner samt eigener Datenbank ein. */
const [file, target] = process.argv
  .slice(2)
  .map((name) => path.resolve(process.env.INIT_CWD ?? '', name));
if (!file || !target) throw new Error('Aufruf: pnpm wiederherstellen <Sicherung> <neuer Ordner>');
if (!existsSync(file)) throw new Error(`Diese Datei gibt es nicht: ${file}`);
if (existsSync(target)) throw new Error(`Den Ordner gibt es schon: ${target}`);

// Schlüssel aus dem Ordner, aus dem die Sicherung stammt.
const source = path.resolve(process.env.DEV_FOLDER ?? path.join(import.meta.dirname, '../.daten'));
const { authSecret, backupKey } = readSecrets(source);
const secrets = { authSecret, backupKey };
mkdirSync(target, { recursive: true, mode: 0o700 });
try {
  const database = await startLocalDatabase({
    folder: path.join(target, 'datenbank'),
    empty: true,
    onCreated: (passwords) => writeSecrets(target, { ...secrets, passwords }),
  });
  try {
    const env = environmentOf(target, secrets, database.urls);
    console.log(describeRestore(await restoreBackup(file, env)));
  } finally {
    await database.stop();
  }
  console.log(`Starten mit: DEV_FOLDER="${target}" pnpm dev:server`);
} catch (error) {
  // Den Ordner gab es vorher nicht, darin liegt also nur Angefangenes.
  rmSync(target, { recursive: true, force: true });
  throw error;
}
