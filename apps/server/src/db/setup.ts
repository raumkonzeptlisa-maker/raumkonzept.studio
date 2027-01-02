import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

/**
 * Vier Konten mit getrennten Aufgaben. Keines ist Superuser oder darf die Zeilensperre umgehen.
 *   istudio_owner: besitzt die Tabellen, nur für Migrationen
 *   istudio_app:   Fachmodule, sieht keine Passwörter und Sitzungen
 *   istudio_auth:  Anmeldung, sieht keine Fachdaten
 *   istudio_backup: liest für die Sicherung alles, ändert nichts
 */
export const DB_ACCOUNTS = [
  'istudio_owner',
  'istudio_app',
  'istudio_auth',
  'istudio_backup',
] as const;
export type DbAccount = (typeof DB_ACCOUNTS)[number];

export const MIGRATIONS = path.join(import.meta.dirname, '../../migrations');

async function withClient(url: string, work: (client: pg.Client) => Promise<void>): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await work(client);
  } finally {
    await client.end();
  }
}

/** Legt Konten an. Gibt es eines schon, bekommt es das neue Passwort. Braucht Verwaltungsrechte. */
export const createAccounts = (
  adminUrl: string,
  passwords: Partial<Record<DbAccount, string>>,
): Promise<void> =>
  withClient(adminUrl, async (client) => {
    for (const name of DB_ACCOUNTS) {
      const password = passwords[name];
      if (password === undefined) continue;
      const { rows } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [name]);
      await client.query(
        `${rows.length > 0 ? 'ALTER' : 'CREATE'} ROLE ${name}
         LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS
         PASSWORD ${client.escapeLiteral(password)}`,
      );
    }
  });

/** Legt eine leere Datenbank für schon vorhandene Konten an. Braucht Verwaltungsrechte. */
export const createDatabase = (adminUrl: string, database: string): Promise<void> =>
  withClient(adminUrl, async (client) => {
    const quoted = client.escapeIdentifier(database);
    await client.query(
      `CREATE DATABASE ${quoted} OWNER istudio_owner TEMPLATE template0 ENCODING 'UTF8'`,
    );
    await client.query(`REVOKE ALL ON DATABASE ${quoted} FROM PUBLIC`);
    await client.query(`GRANT CONNECT ON DATABASE ${quoted} TO istudio_app, istudio_auth`);
  });

/**
 * Bringt die Datenbank auf den neuesten Stand. `ownerUrl` gehört zu `istudio_owner`. Mit `upTo`,
 * der Zeitmarke einer Migration, endet der Aufbau genau dort.
 */
export async function migrateDatabase(
  ownerUrl: string,
  { upTo, folder = MIGRATIONS }: { upTo?: string; folder?: string } = {},
): Promise<void> {
  const partial = upTo === undefined ? undefined : await migrationsUpTo(folder, upTo);
  const pool = new pg.Pool({ connectionString: ownerUrl, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: partial ?? folder });
  } finally {
    await pool.end();
    if (partial) await rm(partial, { recursive: true, force: true });
  }
}

async function migrationsUpTo(folder: string, upTo: string): Promise<string> {
  const target = await mkdtemp(path.join(tmpdir(), 'istudio-migrationen-'));
  await cp(folder, target, { recursive: true });
  const file = path.join(target, 'meta/_journal.json');
  const journal: { entries: { when: number }[] } = JSON.parse(await readFile(file, 'utf8'));
  const last = journal.entries.findIndex(({ when }) => String(when) === upTo);
  if (last < 0) {
    await rm(target, { recursive: true, force: true });
    throw new Error('Diese Sicherung stammt aus einer neueren Programmversion.');
  }
  await writeFile(
    file,
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, last + 1) }),
  );
  return target;
}
