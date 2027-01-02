import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import { createGunzip } from 'node:zlib';
import pg from 'pg';
import { z } from 'zod';
import { migrateDatabase, MIGRATIONS } from '../db/setup';
import { FolderStorage } from '../storage';
import { type Content, contentKey, contentPath, type Head, sha256Of } from './backup';
import { quoted, tablesInOrder } from './tables';
import { DamagedBackupError, isMissing, Vault } from './vault';

export const restoreSettings = z.object({
  /** Konto `istudio_owner` einer leeren Datenbank. */
  DATABASE_OWNER_URL: z.string().min(1),
  FILES_FOLDER: z.string().min(1),
  BACKUP_KEY: z.string().regex(/^[0-9a-f]{64}$/, 'braucht 64 Hexziffern'),
  AUTH_SECRET: z.string().min(32),
});
export type RestoreSettings = z.infer<typeof restoreSettings>;

const headSchema = z.object({
  format: z.literal(1, 'Diese Sicherung stammt aus einer neueren Programmversion.'),
  createdAt: z.string(),
  migration: z.string(),
  authSecret: z.string(),
});
const BATCH = 500;

interface Reader {
  head?: (head: Head) => Promise<void>;
  rows?: (table: string, lines: string[]) => Promise<void>;
}
export interface RestoreResult {
  createdAt: string;
  rows: number;
  contents: number;
  /** Inhalte, die schon beim Sichern gefehlt haben oder in der Sicherung beschädigt sind. */
  damaged: number;
  /** Falsch: Die zweiten Faktoren lassen sich nicht entschlüsseln. */
  sameAuthSecret: boolean;
}

/** Liest eine Sicherung ganz durch. Kehrt nur zurück, wenn sie vollständig und unverändert ist. */
async function readBackup(vault: Vault, file: string, reader: Reader) {
  const name = path.basename(file);
  const stream = pipeline(await vault.read(file), createGunzip(), () => undefined);
  const counts: Record<string, number> = {};
  const contents: Content[] = [];
  let head: Head | undefined;
  let end: unknown;
  let table = '';
  let batch: string[] = [];
  const flush = async () => {
    if (batch.length > 0) await reader.rows?.(table, batch);
    batch = [];
  };
  for await (const line of linesOf(stream, name)) {
    if (end) throw new DamagedBackupError(name);
    if (!line.startsWith('#')) {
      counts[table] = (counts[table] ?? 0) + 1;
      if (table === 'public.blob') {
        const { org_id: orgId, sha256 } = JSON.parse(line);
        contents.push({ orgId, sha256 });
      }
      if (batch.push(line) === BATCH) await flush();
      continue;
    }
    await flush();
    const control = JSON.parse(line.slice(1));
    if (!head) {
      head = headSchema.parse(control);
      await reader.head?.(head);
    } else if (control.end) {
      end = control.end;
    } else {
      table = control.table;
      counts[table] = 0;
    }
  }
  if (!head || JSON.stringify(end) !== JSON.stringify(counts)) throw new DamagedBackupError(name);
  const rows = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return { head, rows, contents };
}

async function* linesOf(stream: AsyncIterable<Buffer>, name: string): AsyncGenerator<string> {
  const decoder = new StringDecoder('utf8');
  const source = stream[Symbol.asyncIterator]();
  let rest = '';
  for (;;) {
    const part = await source.next().catch((error: unknown) => {
      throw new DamagedBackupError(name, { cause: error });
    });
    if (part.done) break;
    const lines = (rest + decoder.write(part.value)).split('\n');
    rest = lines.pop()!;
    yield* lines;
  }
  if (rest !== '') throw new DamagedBackupError(name);
}

/** Liest jeden Inhalt und rechnet seinen Fingerabdruck nach. Liefert die Zahl der Schäden. */
async function readContents(
  vault: Vault,
  file: string,
  contents: Content[],
  use: (content: Content, bytes: Buffer) => Promise<void> = async () => undefined,
): Promise<number> {
  let damaged = 0;
  for (const content of contents) {
    const source = contentPath(path.dirname(file), vault.nameFor(contentKey(content)));
    const bytes = await vault.readAll(source).catch((error: unknown) => {
      if (error instanceof DamagedBackupError || isMissing(error)) return undefined;
      throw error;
    });
    if (bytes && sha256Of(bytes) === content.sha256) await use(content, bytes);
    else damaged++;
  }
  return damaged;
}

/** Prüft eine Sicherung samt allen Inhalten, ohne etwas einzuspielen. */
export async function checkBackup(
  file: string,
  settings: Pick<RestoreSettings, 'BACKUP_KEY' | 'AUTH_SECRET'>,
): Promise<RestoreResult> {
  const vault = new Vault(settings.BACKUP_KEY);
  const { head, rows, contents } = await readBackup(vault, file, {});
  return {
    createdAt: head.createdAt,
    rows,
    contents: contents.length,
    damaged: await readContents(vault, file, contents),
    sameAuthSecret: head.authSecret === vault.nameFor(`auth:${settings.AUTH_SECRET}`),
  };
}

/** Spielt eine Sicherung in eine leere Datenbank und einen leeren Ordner ein. */
export async function restoreBackup(
  file: string,
  settings: RestoreSettings,
  folder = MIGRATIONS,
): Promise<RestoreResult> {
  const vault = new Vault(settings.BACKUP_KEY);
  const existing = await readdir(settings.FILES_FOLDER).catch((error: unknown) => {
    if (isMissing(error)) return [];
    throw error;
  });
  if (existing.length > 0) throw new Error('Der Ordner für die Dateien ist nicht leer.');

  const storage = new FolderStorage(settings.FILES_FOLDER);
  const client = new pg.Client({ connectionString: settings.DATABASE_OWNER_URL });
  await client.connect();
  try {
    if ((await tablesInOrder(client)).length > 0) throw new Error('Die Datenbank ist nicht leer.');
    let order: string[] = [];
    const { head, rows, contents } = await readBackup(vault, file, {
      async head({ migration }) {
        // Erst der Aufbau von damals, dann die Daten, danach die neueren Migrationen.
        await migrateDatabase(settings.DATABASE_OWNER_URL, { upTo: migration, folder });
        order = await tablesInOrder(client);
        await client.query('BEGIN');
        // Gilt bis zum Ende der Transaktion, und nur für den Besitzer der Tabellen.
        for (const table of order)
          await client.query(`ALTER TABLE ${quoted(client, table)} NO FORCE ROW LEVEL SECURITY`);
      },
      async rows(table, lines) {
        if (!order.includes(table)) throw new DamagedBackupError(path.basename(file));
        const target = quoted(client, table);
        await client.query(
          `INSERT INTO ${target} SELECT * FROM jsonb_populate_recordset(NULL::${target}, $1::jsonb)`,
          [`[${lines.join(',')}]`],
        );
      },
    });
    const damaged = await readContents(vault, file, contents, ({ orgId, sha256 }, bytes) =>
      storage.put(orgId, sha256, bytes),
    );
    for (const table of order) {
      if (table.startsWith('public.'))
        await client.query(`ALTER TABLE ${quoted(client, table)} FORCE ROW LEVEL SECURITY`);
    }
    await client.query('COMMIT');
    await migrateDatabase(settings.DATABASE_OWNER_URL, { folder });
    return {
      createdAt: head.createdAt,
      rows,
      contents: contents.length,
      damaged,
      sameAuthSecret: head.authSecret === vault.nameFor(`auth:${settings.AUTH_SECRET}`),
    };
  } finally {
    // Ohne COMMIT verwirft die Datenbank alles Eingespielte.
    await client.end();
  }
}
