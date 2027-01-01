import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

/**
 * Drei Konten mit getrennten Aufgaben. Keines ist Superuser oder darf die Zeilensperre umgehen.
 *   istudio_owner: besitzt die Tabellen, nur für Migrationen
 *   istudio_app:   Fachmodule, sieht keine Passwörter und Sitzungen
 *   istudio_auth:  Anmeldung, sieht keine Fachdaten
 */
export const DB_ACCOUNTS = ['istudio_owner', 'istudio_app', 'istudio_auth'] as const;
export type DbAccount = (typeof DB_ACCOUNTS)[number];

/** Legt Konten und Datenbank an. Braucht einmalig einen Zugang mit Verwaltungsrechten. */
export async function createDatabase(
  adminUrl: string,
  database: string,
  passwords: Record<DbAccount, string>,
): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    for (const name of DB_ACCOUNTS) {
      await client.query(
        `CREATE ROLE ${name} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS
         PASSWORD ${client.escapeLiteral(passwords[name])}`,
      );
    }
    const quoted = client.escapeIdentifier(database);
    await client.query(
      `CREATE DATABASE ${quoted} OWNER istudio_owner TEMPLATE template0 ENCODING 'UTF8'`,
    );
    await client.query(`REVOKE ALL ON DATABASE ${quoted} FROM PUBLIC`);
    await client.query(`GRANT CONNECT ON DATABASE ${quoted} TO istudio_app, istudio_auth`);
  } finally {
    await client.end();
  }
}

/** Bringt die Datenbank auf den neuesten Stand. `ownerUrl` gehört zu `istudio_owner`. */
export async function migrateDatabase(ownerUrl: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: ownerUrl, max: 1 });
  try {
    await migrate(drizzle(pool), {
      migrationsFolder: path.join(import.meta.dirname, '../../migrations'),
    });
  } finally {
    await pool.end();
  }
}
