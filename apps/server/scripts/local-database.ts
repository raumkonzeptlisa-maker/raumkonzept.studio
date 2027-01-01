import { randomBytes } from 'node:crypto';
import net from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import { createDatabase, DB_ACCOUNTS, migrateDatabase, type DbAccount } from '../src/db/setup';

export interface LocalDatabase {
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
  passwords?: Record<DbAccount | 'postgres', string> | undefined;
  /** Bekommt die Zugangsdaten einer neuen Datenbank, sobald sie angelegt ist. */
  onCreated?: (passwords: Record<DbAccount | 'postgres', string>) => void;
}

/** Startet ein mitgeliefertes PostgreSQL, nur auf diesem Rechner erreichbar. Für Entwicklung und Tests. */
export async function startLocalDatabase(options: Options): Promise<LocalDatabase> {
  const port = await freePort();
  const passwords = options.passwords ?? {
    postgres: randomPassword(),
    istudio_owner: randomPassword(),
    istudio_app: randomPassword(),
    istudio_auth: randomPassword(),
  };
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
  if (!options.passwords) await server.initialise();
  await server.start();
  try {
    if (!options.passwords) {
      await createDatabase(url('postgres', 'postgres'), 'istudio', passwords);
      options.onCreated?.(passwords);
    }
    await migrateDatabase(url('istudio_owner'));
  } catch (error) {
    await server.stop();
    throw error;
  }
  return {
    urls: Object.fromEntries(DB_ACCOUNTS.map((name) => [name, url(name)])) as LocalDatabase['urls'],
    stop: () => server.stop(),
  };
}
