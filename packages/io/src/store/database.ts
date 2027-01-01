import type { Patch } from '@interior-studio/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ClientRecord } from './client-store';
import type { ProjectSummary } from './project-store';

interface Schema extends DBSchema {
  projects: { key: string; value: ProjectSummary & { head: number } };
  documents: { key: string; value: { id: string; head: number; document: unknown } };
  journal: {
    key: [project: string, head: number];
    value: { project: string; head: number; patches: Patch[] };
  };
  clients: { key: string; value: ClientRecord };
}
export type Connection = IDBPDatabase<Schema>;

/** „strict“ wartet, bis die Daten auf dem Datenträger liegen, auch bei einem Systemabsturz. */
export const DURABLE = { durability: 'strict' } as const;

/** Der Stand im Speicher ist ein anderer als erwartet, etwa durch einen zweiten Tab. */
export class ConflictError extends Error {
  override name = 'ConflictError';
}

/** Jede Version fügt nur hinzu. Was eine frühere angelegt hat, bleibt unberührt. */
export function openDatabase(name: string, onBlocked?: () => void): Promise<Connection> {
  return openDB<Schema>(name, 2, {
    upgrade(database, from) {
      if (from < 1) {
        database.createObjectStore('projects', { keyPath: 'id' });
        database.createObjectStore('documents', { keyPath: 'id' });
        database.createObjectStore('journal', { keyPath: ['project', 'head'] });
      }
      if (from < 2) database.createObjectStore('clients', { keyPath: 'id' });
    },
    blocked: () => onBlocked?.(),
  });
}

/** Führt alles in einer Transaktion aus: Entweder wird alles geschrieben oder nichts. */
export async function settle<T>(
  tx: { done: Promise<void>; abort(): void },
  action: () => Promise<T>,
): Promise<T> {
  // Scheitert die Aktion, wird auch `done` abgelehnt. Gemeldet wird der ursprüngliche Fehler.
  tx.done.catch(() => undefined);
  let result: T;
  try {
    result = await action();
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // Der Browser hat die Transaktion schon selbst abgebrochen.
    }
    throw error;
  }
  await tx.done;
  return result;
}
