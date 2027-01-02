import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createGzip } from 'node:zlib';
import pg from 'pg';
import { z } from 'zod';
import { type ContentStorage, FolderStorage } from '../storage';
import { quoted, tablesInOrder } from './tables';
import { isMissing, Vault } from './vault';

export const backupSettings = z.object({
  /** Konto `istudio_backup`: liest alles, ändert nichts. */
  DATABASE_BACKUP_URL: z.string().min(1),
  FILES_FOLDER: z.string().min(1),
  BACKUP_FOLDER: z.string().min(1),
  /** 32 Byte als Hexzahl. Ohne ihn ist keine Sicherung lesbar, er gehört nicht neben sie. */
  BACKUP_KEY: z.string().regex(/^[0-9a-f]{64}$/, 'braucht 64 Hexziffern'),
  BACKUP_KEEP_DAYS: z.coerce.number().int().min(1).default(30),
  AUTH_SECRET: z.string().min(32),
});
export type BackupSettings = z.infer<typeof backupSettings>;

export const BACKUP_FILE = '.sicherung';
const CONTENT_LIST = '.inhalte';
const KEEP_AT_LEAST = 3;
const LOCK = 7_215_001;

export interface Head {
  format: 1;
  createdAt: string;
  /** Zeitmarke der letzten Migration, damit auch ältere Sicherungen einspielbar bleiben. */
  migration: string;
  /** Erkennt ein anderes AUTH_SECRET, ohne es zu verraten. */
  authSecret: string;
}
export interface Content {
  orgId: string;
  sha256: string;
}
export interface BackupResult {
  file: string;
  rows: number;
  contents: number;
  copied: number;
  /** Inhalte, die auf dem Server fehlen oder beschädigt sind. */
  damaged: number;
  removed: number;
}

export const contentKey = ({ orgId, sha256 }: Content) => `${orgId}/${sha256}`;
export const contentPath = (folder: string, name: string) =>
  path.join(folder, 'inhalte', name.slice(0, 2), name);
export const sha256Of = (content: Uint8Array) => createHash('sha256').update(content).digest('hex');

/** Ein Inhalt verschwand während der Sicherung, weil jemand sein Projekt gelöscht hat. */
class ChangedMeanwhile extends Error {}

/** Sichert Datenbank und Inhalte. Der Server darf dabei weiterlaufen. */
export async function createBackup(
  settings: BackupSettings,
  now = new Date(),
  storage: ContentStorage = new FolderStorage(settings.FILES_FOLDER),
): Promise<BackupResult> {
  const vault = new Vault(settings.BACKUP_KEY);
  await mkdir(settings.BACKUP_FOLDER, { recursive: true, mode: 0o700 });
  const client = new pg.Client({ connectionString: settings.DATABASE_BACKUP_URL });
  await client.connect();
  try {
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS free', [LOCK]);
    if (!rows[0].free) throw new Error('Es läuft schon eine Sicherung.');
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await writeBackup(client, vault, settings, now, storage);
        return { ...result, removed: await tidy(settings, now) };
      } catch (error) {
        await client.query('ROLLBACK');
        if (!(error instanceof ChangedMeanwhile) || attempt === 5) throw error;
      }
    }
  } finally {
    await client.end();
  }
}

async function writeBackup(
  client: pg.Client,
  vault: Vault,
  settings: BackupSettings,
  now: Date,
  storage: ContentStorage,
): Promise<Omit<BackupResult, 'removed'>> {
  // Alle Tabellen stammen aus demselben Augenblick.
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  // Rechnet Zeitpunkte nicht in die Zeitzone des Servers um und hält die Ausgabe damit gleich.
  await client.query("SET LOCAL timezone = 'UTC'");
  const { rows: contents } = await client.query<Content>(
    'SELECT org_id AS "orgId", sha256 FROM blob ORDER BY org_id, sha256',
  );
  const names: string[] = [];
  let [copied, damaged] = [0, 0];
  for (const content of contents) {
    const name = vault.nameFor(contentKey(content));
    const target = contentPath(settings.BACKUP_FOLDER, name);
    names.push(name);
    if (await exists(target)) continue;
    const bytes = await storage.read(content.orgId, content.sha256).catch((error: unknown) => {
      if (isMissing(error)) return undefined;
      throw error;
    });
    if (bytes && sha256Of(bytes) === content.sha256) {
      await vault.write(target, [bytes]);
      copied++;
    } else {
      if (!bytes && !(await stillThere(settings, content))) throw new ChangedMeanwhile();
      // Ein einzelner Schaden darf die Sicherung aller anderen Daten nicht verhindern.
      damaged++;
    }
  }

  const base = path.join(settings.BACKUP_FOLDER, now.toISOString().replaceAll(':', '-'));
  const count = { rows: 0 };
  const lines = Readable.from(dump(client, vault, settings, now, count));
  await writeFile(base + CONTENT_LIST, names.map((name) => `${name}\n`).join(''), { mode: 0o600 });
  await vault.write(base + BACKUP_FILE, lines.compose(createGzip()));
  await client.query('COMMIT');
  return { file: base + BACKUP_FILE, rows: count.rows, contents: names.length, copied, damaged };
}

/** Zeilen mit `#` steuern, alle anderen sind Datensätze der zuletzt genannten Tabelle. */
async function* dump(
  client: pg.Client,
  vault: Vault,
  settings: BackupSettings,
  now: Date,
  count: { rows: number },
): AsyncGenerator<string> {
  const { rows } = await client.query<{ at: string }>(
    'SELECT max(created_at)::text AS at FROM drizzle.__drizzle_migrations',
  );
  const head: Head = {
    format: 1,
    createdAt: now.toISOString(),
    migration: rows[0]!.at,
    authSecret: vault.nameFor(`auth:${settings.AUTH_SECRET}`),
  };
  yield `#${JSON.stringify(head)}\n`;
  const counts: Record<string, number> = {};
  for (const table of await tablesInOrder(client)) {
    yield `#${JSON.stringify({ table })}\n`;
    counts[table] = 0;
    // Die Werte bleiben Text. JavaScript würde große Zahlen runden.
    await client.query(
      `DECLARE zeilen NO SCROLL CURSOR FOR SELECT to_jsonb(t)::text AS line FROM ${quoted(client, table)} t`,
    );
    for (;;) {
      const batch = await client.query<{ line: string }>('FETCH 500 FROM zeilen');
      if (batch.rows.length === 0) break;
      counts[table] += batch.rows.length;
      count.rows += batch.rows.length;
      yield batch.rows.map(({ line }) => `${line}\n`).join('');
    }
    await client.query('CLOSE zeilen');
  }
  yield `#${JSON.stringify({ end: counts })}\n`;
}

/** Fragt außerhalb des Lesestands nach, was jetzt gilt. */
async function stillThere(settings: BackupSettings, { orgId, sha256 }: Content): Promise<boolean> {
  const client = new pg.Client({ connectionString: settings.DATABASE_BACKUP_URL });
  await client.connect();
  try {
    const found = await client.query('SELECT 1 FROM blob WHERE org_id = $1 AND sha256 = $2', [
      orgId,
      sha256,
    ]);
    return found.rows.length > 0;
  } finally {
    await client.end();
  }
}

/** Entfernt abgelaufene Sicherungen und Inhalte, die keine verbliebene mehr braucht. */
async function tidy({ BACKUP_FOLDER, BACKUP_KEEP_DAYS }: BackupSettings, now: Date) {
  const files = await readdir(BACKUP_FOLDER);
  const backups = files
    .filter((file) => file.endsWith(BACKUP_FILE))
    .map((file) => file.slice(0, -BACKUP_FILE.length))
    .sort();
  const limit = new Date(now.getTime() - BACKUP_KEEP_DAYS * 86_400_000)
    .toISOString()
    .replaceAll(':', '-');
  const expired = backups.slice(0, -KEEP_AT_LEAST).filter((name) => name < limit);
  for (const name of expired) await rm(path.join(BACKUP_FOLDER, name + BACKUP_FILE));
  const kept = backups.filter((name) => !expired.includes(name));
  // Listen ohne Sicherung stammen von abgelaufenen oder abgebrochenen Läufen.
  for (const file of files) {
    if (file.endsWith(CONTENT_LIST) && !kept.includes(file.slice(0, -CONTENT_LIST.length)))
      await rm(path.join(BACKUP_FOLDER, file));
  }

  const needed = new Set<string>();
  for (const name of kept) {
    const list = await readFile(path.join(BACKUP_FOLDER, name + CONTENT_LIST), 'utf8').catch(
      () => undefined,
    );
    // Ohne vollständige Liste lässt sich nicht sagen, was überflüssig ist.
    if (list === undefined) return expired.length;
    for (const entry of list.split('\n')) needed.add(entry);
  }
  const pool = path.join(BACKUP_FOLDER, 'inhalte');
  for (const file of await readdir(pool, { recursive: true }).catch(() => [])) {
    const name = path.basename(file);
    if (name.length > 2 && !needed.has(name)) await rm(path.join(pool, file), { force: true });
  }
  return expired.length;
}

const exists = (file: string) =>
  stat(file).then(
    () => true,
    (error: unknown) => {
      if (isMissing(error)) return false;
      throw error;
    },
  );
