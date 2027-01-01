import {
  openDocument,
  replay,
  type OpenResult,
  type Patch,
  type Project,
  type ProjectDocument,
} from '@interior-studio/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

/** Ein Projekt in der Übersicht, ohne das ganze Dokument zu laden. */
export type ProjectSummary = Pick<Project, 'id' | 'number' | 'title' | 'status' | 'updatedAt'>;

/** Der Stand im Speicher ist ein anderer als erwartet, etwa durch einen zweiten Tab. */
export class ConflictError extends Error {
  override name = 'ConflictError';
}

/** Ein Ladeergebnis. `head` ist die Nummer der letzten gespeicherten Änderung. */
export type LoadResult = { status: 'not-found' } | (OpenResult & { head: number });

/** Gemeinsame Schnittstelle für Browser (IndexedDB) und später Desktop (SQLite). */
export interface ProjectStore {
  list(): Promise<ProjectSummary[]>;
  load(id: string): Promise<LoadResult>;
  /** Legt ein Projekt an. Gibt es die Kennung schon, folgt ein ConflictError. */
  create(document: ProjectDocument): Promise<void>;
  /** Ersetzt ein vorhandenes Projekt vollständig oder legt es an. */
  replace(document: ProjectDocument): Promise<void>;
  /**
   * Hängt Änderungen an und liefert den neuen Kopf. `document` ist der Stand danach. Aus ihm
   * entstehen der Eintrag der Übersicht und gelegentlich ein neuer vollständiger Stand.
   */
  append(head: number, patches: Patch[], document: ProjectDocument): Promise<number>;
  /** Schreibt einen vollständigen Stand und liefert den neuen Kopf. */
  checkpoint(head: number, document: ProjectDocument): Promise<number>;
  remove(id: string): Promise<void>;
}

interface Schema extends DBSchema {
  projects: { key: string; value: ProjectSummary & { head: number } };
  documents: { key: string; value: { id: string; head: number; document: unknown } };
  journal: {
    key: [project: string, head: number];
    value: { project: string; head: number; patches: Patch[] };
  };
}

const ALL = ['projects', 'documents', 'journal'] as const;
/** Nach so vielen Einträgen wird das Journal in einen vollständigen Stand überführt. */
const JOURNAL_LIMIT = 200;
/** „strict“ wartet, bis die Daten auf dem Datenträger liegen, auch bei einem Systemabsturz. */
const DURABLE = { durability: 'strict' } as const;

export async function openProjectStore(name = 'interior-studio'): Promise<IndexedDbProjectStore> {
  const db = await openDB<Schema>(name, 1, {
    upgrade(database) {
      database.createObjectStore('projects', { keyPath: 'id' });
      database.createObjectStore('documents', { keyPath: 'id' });
      database.createObjectStore('journal', { keyPath: ['project', 'head'] });
    },
  });
  return new IndexedDbProjectStore(db);
}

export class IndexedDbProjectStore implements ProjectStore {
  constructor(private readonly db: IDBPDatabase<Schema>) {}

  async list(): Promise<ProjectSummary[]> {
    return this.db.getAll('projects');
  }

  async load(id: string): Promise<LoadResult> {
    const tx = this.db.transaction(ALL);
    const [summary, base, journal] = await Promise.all([
      tx.objectStore('projects').get(id),
      tx.objectStore('documents').get(id),
      tx.objectStore('journal').getAll(entriesOf(id)),
    ]);
    if (!summary || !base) return { status: 'not-found' };
    const { head } = summary;

    const expected = Array.from({ length: head - base.head }, (_, index) => base.head + index + 1);
    const complete =
      journal.length === expected.length &&
      journal.every((entry, index) => entry.head === expected[index]);
    if (!complete) return { ...damaged('journal', 'Einträge fehlen'), head };

    const opened = openDocument(base.document);
    if (opened.status !== 'ok' || journal.length === 0) return { ...opened, head };
    try {
      const patches = journal.flatMap((entry) => entry.patches);
      const result = openDocument(replay(opened.document, patches));
      return { ...result, head };
    } catch (error) {
      return { ...damaged('journal', String(error)), head };
    }
  }

  async create(document: ProjectDocument): Promise<void> {
    await this.write(document, (existing) => {
      if (existing !== undefined) throw new ConflictError('Das Projekt gibt es schon.');
      return 0;
    });
  }

  async replace(document: ProjectDocument): Promise<void> {
    // Der Kopf zählt weiter, damit ein anderer Tab den Austausch als Konflikt erkennt.
    await this.write(document, (existing) => (existing ?? -1) + 1);
  }

  async checkpoint(head: number, document: ProjectDocument): Promise<number> {
    return this.write(document, (existing) => expectHead(existing, head) + 1);
  }

  async append(head: number, patches: Patch[], document: ProjectDocument): Promise<number> {
    const id = document.projectId;
    const tx = this.db.transaction(ALL, 'readwrite', DURABLE);
    return settle(tx, async () => {
      const existing = await tx.objectStore('projects').get(id);
      const next = expectHead(existing?.head, head) + 1;
      await tx.objectStore('projects').put({ ...summaryOf(document), head: next });
      if ((await tx.objectStore('journal').count(entriesOf(id))) + 1 >= JOURNAL_LIMIT) {
        await tx.objectStore('documents').put({ id, head: next, document });
        await tx.objectStore('journal').delete(entriesOf(id));
      } else {
        await tx.objectStore('journal').add({ project: id, head: next, patches });
      }
      return next;
    });
  }

  async remove(id: string): Promise<void> {
    const tx = this.db.transaction(ALL, 'readwrite', DURABLE);
    await settle(tx, async () => {
      await tx.objectStore('projects').delete(id);
      await tx.objectStore('documents').delete(id);
      await tx.objectStore('journal').delete(entriesOf(id));
    });
  }

  close(): void {
    this.db.close();
  }

  private async write(
    document: ProjectDocument,
    headAfter: (existing: number | undefined) => number,
  ): Promise<number> {
    const id = document.projectId;
    const tx = this.db.transaction(ALL, 'readwrite', DURABLE);
    return settle(tx, async () => {
      const existing = await tx.objectStore('projects').get(id);
      const head = headAfter(existing?.head);
      await tx.objectStore('projects').put({ ...summaryOf(document), head });
      await tx.objectStore('documents').put({ id, head, document });
      await tx.objectStore('journal').delete(entriesOf(id));
      return head;
    });
  }
}

/** Führt alles in einer Transaktion aus: Entweder wird alles geschrieben oder nichts. */
async function settle<T>(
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

function expectHead(actual: number | undefined, expected: number): number {
  if (actual !== expected) throw new ConflictError(`Kopf ${actual} statt ${expected}`);
  return expected;
}

function summaryOf(document: ProjectDocument): ProjectSummary {
  const project = document.entities.projects[document.projectId];
  if (!project) throw new Error('Das Dokument enthält sein Projekt nicht.');
  const { id, number, title, status, updatedAt } = project;
  return { id, number, title, status, updatedAt };
}

const entriesOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);

const damaged = (path: string, detail: string) => ({
  status: 'invalid' as const,
  problems: [{ code: 'schema' as const, path, detail }],
});
