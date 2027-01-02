import type {
  Appointment,
  Patch,
  ProjectFile,
  RecordKeys,
  RecordKind,
  StoredRecord,
  Task,
} from '@interior-studio/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ClientRecord } from './client-store';
import type { StudioLink } from './link-store';
import type { ProjectSummary } from './project-store';

export interface Schema extends DBSchema {
  projects: { key: string; value: ProjectSummary & { head: number } };
  documents: { key: string; value: { id: string; head: number; document: unknown } };
  journal: {
    key: [project: string, head: number];
    value: { project: string; head: number; patches: Patch[] };
  };
  clients: { key: string; value: ClientRecord };
  tasks: { key: string; value: Task; indexes: { project: string } };
  appointments: { key: string; value: Appointment; indexes: { project: string } };
  files: { key: string; value: ProjectFile; indexes: { project: string; sha256: string } };
  /** Inhalte von Dateien, jeder nur einmal. */
  blobs: { key: string; value: { sha256: string; content: Blob } };
  links: { key: string; value: StudioLink };
  /** Artikel, Preise, Kalkulationen und Angebote mit allem, woran sie gefunden werden. */
  records: {
    key: [kind: RecordKind, id: string];
    value: StoredRecord & { keys: RecordKeys };
    indexes: {
      kind: [RecordKind, string];
      project: string;
      unique: [RecordKind, string];
      files: string;
    };
  };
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
  return openDB<Schema>(name, 5, {
    upgrade(database, from) {
      if (from < 1) {
        database.createObjectStore('projects', { keyPath: 'id' });
        database.createObjectStore('documents', { keyPath: 'id' });
        database.createObjectStore('journal', { keyPath: ['project', 'head'] });
      }
      if (from < 2) database.createObjectStore('clients', { keyPath: 'id' });
      if (from < 3) {
        for (const area of ['tasks', 'appointments'] as const) {
          database
            .createObjectStore(area, { keyPath: 'id' })
            .createIndex('project', 'fields.projectId');
        }
        const files = database.createObjectStore('files', { keyPath: 'id' });
        files.createIndex('project', 'projectId');
        files.createIndex('sha256', 'sha256');
        database.createObjectStore('blobs', { keyPath: 'sha256' });
      }
      if (from < 4) database.createObjectStore('links', { keyPath: 'project' });
      if (from < 5) {
        const records = database.createObjectStore('records', { keyPath: ['kind', 'id'] });
        records.createIndex('kind', ['kind', 'updatedAt']);
        records.createIndex('project', 'keys.project');
        records.createIndex('unique', ['kind', 'keys.unique'], { unique: true });
        records.createIndex('files', 'keys.files', { multiEntry: true });
      }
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
