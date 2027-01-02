import { randomBytes } from 'node:crypto';
import net from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import {
  createAccounts,
  createDatabase,
  DB_ACCOUNTS,
  migrateDatabase,
  type DbAccount,
} from '../src/db/setup';

export type Passwords = Record<DbAccount | 'postgres', string>;

export interface LocalDatabase {
  /** Zugang mit Verwaltungsrechten. */
  adminUrl: string;
  urls: Record<DbAccount, string>;
  stop: () => Promise<void>;
}

const randomPassword = () => randomBytes(24).toString('hex');

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

interface Options {
  folder: string;
  /** Zugangsdaten einer schon angelegten Datenbank. Ohne sie wird eine neue angelegt. */
  passwords?: Partial<Passwords> | undefined;
  /** Bekommt die Zugangsdaten, sobald eine Datenbank oder ein Konto neu angelegt ist. */
  onCreated?: (passwords: Passwords) => void;
  /** Nur zum Wiederherstellen: Die Datenbank bleibt ohne Tabellen. */
  empty?: boolean;
}

/** Startet ein mitgeliefertes PostgreSQL, nur auf diesem Rechner erreichbar. Für Entwicklung und Tests. */
export async function startLocalDatabase(options: Options): Promise<LocalDatabase> {
  const port = await freePort();
  const passwords: Passwords = {
    postgres: randomPassword(),
    istudio_owner: randomPassword(),
    istudio_app: randomPassword(),
    istudio_auth: randomPassword(),
    istudio_backup: randomPassword(),
    ...options.passwords,
  };
  // Ältere Datenbanken kennen noch nicht jedes Konto.
  const missing = DB_ACCOUNTS.filter((name) => !options.passwords?.[name]);
  const server = new EmbeddedPostgres({
    databaseDir: options.folder,
    port,
    password: passwords.postgres,
    persistent: true,
    authMethod: 'scram-sha-256',
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
    onLog: () => undefined,
  });
  const url = (account: string, database = 'istudio') =>
    `postgres://${account}:${passwords[account as DbAccount]}@127.0.0.1:${port}/${database}`;
  const adminUrl = url('postgres', 'postgres');
  if (!options.passwords) await server.initialise();
  await server.start();
  try {
    if (missing.length > 0) {
      const added = Object.fromEntries(missing.map((name) => [name, passwords[name]]));
      await createAccounts(adminUrl, added);
      if (!options.passwords) await createDatabase(adminUrl, 'istudio');
      options.onCreated?.(passwords);
    }
    if (!options.empty) await migrateDatabase(url('istudio_owner'));
  } catch (error) {
    await server.stop();
    throw error;
  }
  return {
    adminUrl,
    urls: Object.fromEntries(DB_ACCOUNTS.map((name) => [name, url(name)])) as LocalDatabase['urls'],
    stop: () => server.stop(),
  };
}
