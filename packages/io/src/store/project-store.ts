import {
  keysOf,
  newId,
  openDocument,
  replay,
  type AppointmentFields,
  type Client,
  type OpenResult,
  type Patch,
  type Project,
  type ProjectDocument,
  type ProjectFile,
  type StoredRecord,
  type TaskFields,
} from '@interior-studio/core';
import type { IDBPTransaction, StoreNames } from 'idb';
import { NO_ATTACHMENTS, type Attachments } from '../files';
import { IndexedDbClientStore, type ClientRegister } from './client-store';
import {
  ConflictError,
  DURABLE,
  openDatabase,
  settle,
  type Connection,
  type Schema,
} from './database';
import { IndexedDbEntryStore, type EntryRegister } from './entry-store';
import { filesKey, isChanged, readLinks, type Snapshot, type StudioLink } from './link-store';
import { IndexedDbRecordStore, type RecordRegister } from './record-store';
import { dropUnusedBlobs, IndexedDbFileStore, type ProjectFiles } from './file-store';

/** Ein Projekt in der Übersicht, ohne das ganze Dokument zu laden. */
export type ProjectSummary = Pick<
  Project,
  'id' | 'number' | 'title' | 'status' | 'statusBeforeArchive' | 'updatedAt'
> & {
  client?: Pick<Client, 'name' | 'company' | 'orgId' | 'orgClientId' | 'deviceClientId'>;
  /** Nur bei Projekten im Studio. `changed`: Hier liegt etwas, das dort noch fehlt. */
  studio?: { orgId: string; revision: number; changed: boolean; canEdit: boolean };
};

/** Ein Ladeergebnis. `head` ist die Nummer der letzten gespeicherten Änderung. */
export type LoadResult = { status: 'not-found' } | (OpenResult & { head: number });

/** Gemeinsame Schnittstelle für Browser (IndexedDB) und später Desktop (SQLite). */
export interface ProjectStore {
  /** Das Kundenverzeichnis auf diesem Gerät. */
  readonly clients: ClientRegister;
  readonly tasks: EntryRegister<TaskFields>;
  readonly appointments: EntryRegister<AppointmentFields>;
  readonly files: ProjectFiles;
  /** Bibliothek, Kalkulationen und Angebote auf diesem Gerät. */
  readonly records: RecordRegister;
  list(): Promise<ProjectSummary[]>;
  load(id: string): Promise<LoadResult>;
  /** Aufgaben, Termine und Dateien eines Projekts. */
  attachments(id: string): Promise<Attachments>;
  /** Legt ein Projekt an. Gibt es die Kennung schon, folgt ein ConflictError. */
  create(document: ProjectDocument, attachments?: Attachments): Promise<void>;
  /** Ersetzt ein Projekt samt Aufgaben, Terminen und Dateien vollständig oder legt es an. */
  replace(document: ProjectDocument, attachments?: Attachments): Promise<void>;
  /**
   * Hängt Änderungen an und liefert den neuen Kopf. `document` ist der Stand danach. Aus ihm
   * entstehen der Eintrag der Übersicht und gelegentlich ein neuer vollständiger Stand.
   */
  append(head: number, patches: Patch[], document: ProjectDocument): Promise<number>;
  /** Schreibt einen vollständigen Stand und liefert den neuen Kopf. */
  checkpoint(head: number, document: ProjectDocument): Promise<number>;
  /** Der Stand auf dem Gerät für den Abgleich. Scheitert, wenn er sich nicht öffnen lässt. */
  snapshot(id: string): Promise<Snapshot | undefined>;
  /** Merkt sich die Verbindung zum Studio, solange es das Projekt hier noch gibt. */
  link(link: StudioLink): Promise<void>;
  unlink(id: string): Promise<void>;
  knownContents(hashes: readonly string[]): Promise<Set<string>>;
  /** Entfernt Kalkulation und Angebote, die jetzt im Studio liegen, falls sie sich nicht änderten. */
  forgetRecords(records: readonly StoredRecord[]): Promise<void>;
  /**
   * Übernimmt einen Stand aus dem Studio, aber nur, wenn hier noch `expected` liegt (`undefined`:
   * nichts). Sonst bleibt alles, wie es ist, und das Ergebnis ist falsch.
   */
  receive(incoming: Incoming): Promise<boolean>;
  /** Löscht ein Projekt samt Aufgaben, Terminen und Dateien von diesem Gerät. */
  remove(id: string): Promise<void>;
}

export interface Incoming {
  document: ProjectDocument;
  files: readonly ProjectFile[];
  /** Nur Inhalte, die hier noch fehlten. */
  contents: ReadonlyMap<string, Blob>;
  expected: { head: number; files: string } | undefined;
  link: Pick<StudioLink, 'orgId' | 'revision' | 'document' | 'canEdit'>;
}

const ALL = ['projects', 'documents', 'journal'] as const;
const ATTACHED = ['tasks', 'appointments', 'records', 'files', 'blobs'] as const;
/** Nach so vielen Einträgen wird das Journal in einen vollständigen Stand überführt. */
const JOURNAL_LIMIT = 200;
/** `onBlocked` meldet, dass ein Fenster mit einer älteren Programmversion den Umbau aufhält. */
export async function openProjectStore(
  name = 'interior-studio',
  onBlocked?: () => void,
): Promise<IndexedDbProjectStore> {
  return new IndexedDbProjectStore(await openDatabase(name, onBlocked));
}

export class IndexedDbProjectStore implements ProjectStore {
  readonly clients: ClientRegister;
  readonly tasks: EntryRegister<TaskFields>;
  readonly appointments: EntryRegister<AppointmentFields>;
  readonly files: ProjectFiles;
  readonly records: RecordRegister;

  constructor(private readonly db: Connection) {
    this.clients = new IndexedDbClientStore(db);
    this.tasks = new IndexedDbEntryStore(db, 'tasks');
    this.appointments = new IndexedDbEntryStore(db, 'appointments');
    this.files = new IndexedDbFileStore(db);
    this.records = new IndexedDbRecordStore(db);
  }

  async list(): Promise<ProjectSummary[]> {
    const [projects, links] = await Promise.all([this.db.getAll('projects'), readLinks(this.db)]);
    return Promise.all(
      projects.map(async ({ head, ...summary }) => {
        const link = links.get(summary.id);
        if (!link) return summary;
        const ids = await this.db.getAllKeysFromIndex('files', 'project', summary.id);
        const { orgId, revision, canEdit } = link;
        const changed = isChanged(link, { head, files: filesKey(ids) });
        return { ...summary, studio: { orgId, revision, changed, canEdit } };
      }),
    );
  }

  async load(id: string): Promise<LoadResult> {
    return this.read(this.db.transaction(ALL) as never, id);
  }

  private async read(
    tx: IDBPTransaction<Schema, StoreNames<Schema>[]>,
    id: string,
  ): Promise<LoadResult> {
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

  async attachments(id: string): Promise<Attachments> {
    const tx = this.db.transaction(ATTACHED);
    const [tasks, appointments, records, files] = await Promise.all([
      tx.objectStore('tasks').index('project').getAll(id),
      tx.objectStore('appointments').index('project').getAll(id),
      tx.objectStore('records').index('project').getAll(id),
      tx.objectStore('files').index('project').getAll(id),
    ]);
    const contents = new Map<string, Blob>();
    for (const { sha256, name } of files) {
      const blob = await tx.objectStore('blobs').get(sha256);
      if (!blob) throw new Error(`Der Inhalt von „${name}“ fehlt im Speicher.`);
      contents.set(sha256, blob.content);
    }
    return {
      tasks,
      appointments,
      records: records.map(({ keys: _, ...record }) => record),
      files,
      contents,
    };
  }

  async create(document: ProjectDocument, attachments = NO_ATTACHMENTS): Promise<void> {
    await this.exchange(document, attachments, (existing) => {
      if (existing !== undefined) throw new ConflictError('Das Projekt gibt es schon.');
      return 0;
    });
  }

  async replace(document: ProjectDocument, attachments = NO_ATTACHMENTS): Promise<void> {
    // Der Kopf zählt weiter, damit ein anderer Tab den Austausch als Konflikt erkennt.
    await this.exchange(document, attachments, (existing) => (existing ?? -1) + 1);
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
    const tx = this.db.transaction([...ALL, ...ATTACHED, 'links'], 'readwrite', DURABLE);
    await settle(tx, async () => {
      await tx.objectStore('projects').delete(id);
      await tx.objectStore('links').delete(id);
      await tx.objectStore('documents').delete(id);
      await tx.objectStore('journal').delete(entriesOf(id));
      await removeAttached(tx, id);
    });
  }

  async snapshot(id: string): Promise<Snapshot | undefined> {
    const tx = this.db.transaction([...ALL, 'files', 'links']);
    const [loaded, files, link] = await Promise.all([
      this.read(tx as never, id),
      tx.objectStore('files').index('project').getAll(id),
      tx.objectStore('links').get(id),
    ]);
    if (loaded.status === 'not-found') return undefined;
    if (loaded.status !== 'ok') throw new Error(`Das Projekt lässt sich nicht öffnen: ${id}`);
    return { document: loaded.document, head: loaded.head, files, link };
  }

  async link(link: StudioLink): Promise<void> {
    const tx = this.db.transaction(['projects', 'links'], 'readwrite', DURABLE);
    await settle(tx, async () => {
      if (await tx.objectStore('projects').getKey(link.project)) {
        await tx.objectStore('links').put(link);
      }
    });
  }

  async unlink(id: string): Promise<void> {
    await this.db.delete('links', id);
  }

  async knownContents(hashes: readonly string[]): Promise<Set<string>> {
    const known = new Set<string>();
    for (const sha256 of new Set(hashes)) {
      if (await this.db.getKey('blobs', sha256)) known.add(sha256);
    }
    return known;
  }

  async forgetRecords(records: readonly StoredRecord[]): Promise<void> {
    const tx = this.db.transaction('records', 'readwrite', DURABLE);
    await settle(tx, async () => {
      for (const { kind, id, version } of records)
        if ((await tx.store.get([kind, id]))?.version === version)
          await tx.store.delete([kind, id]);
    });
  }

  async receive({ document, files, contents, expected, link }: Incoming): Promise<boolean> {
    const id = document.projectId;
    const tx = this.db.transaction([...ALL, ...ATTACHED, 'links'], 'readwrite', DURABLE);
    return settle(tx, async () => {
      const existing = await tx.objectStore('projects').get(id);
      const before = await tx.objectStore('files').index('project').getAll(id);
      if (
        existing?.head !== expected?.head ||
        (expected && expected.files !== filesKey(before.map((file) => file.id)))
      ) {
        return false;
      }
      const head = (existing?.head ?? -1) + 1;
      await tx.objectStore('projects').put({ ...summaryOf(document), head });
      await tx.objectStore('documents').put({ id, head, document });
      await tx.objectStore('journal').delete(entriesOf(id));
      for (const [sha256, content] of contents) {
        await tx.objectStore('blobs').put({ sha256, content });
      }
      for (const file of before) await tx.objectStore('files').delete(file.id);
      for (const file of files) {
        if (!(await tx.objectStore('blobs').getKey(file.sha256))) {
          throw new Error(`Der Inhalt von „${file.name}“ fehlt.`);
        }
      }
      const stored = await addFiles(tx, files);
      await dropUnusedBlobs(
        tx,
        before.map((file) => file.sha256),
      );
      await tx.objectStore('links').put({ ...link, project: id, head, files: filesKey(stored) });
      return true;
    });
  }

  close(): void {
    this.db.close();
  }

  /** Projekt und alles, was dazugehört, in einer Transaktion: ganz oder gar nicht. */
  private async exchange(
    document: ProjectDocument,
    { tasks, appointments, records, files, contents }: Attachments,
    headAfter: (existing: number | undefined) => number,
  ): Promise<void> {
    const id = document.projectId;
    const tx = this.db.transaction([...ALL, ...ATTACHED], 'readwrite', DURABLE);
    await settle(tx, async () => {
      const head = headAfter((await tx.objectStore('projects').get(id))?.head);
      await tx.objectStore('projects').put({ ...summaryOf(document), head });
      await tx.objectStore('documents').put({ id, head, document });
      await tx.objectStore('journal').delete(entriesOf(id));
      // Neue Inhalte zuerst, damit das Aufräumen danach nichts entfernt, was noch gebraucht wird.
      for (const sha256 of new Set(files.map((file) => file.sha256))) {
        const content = contents.get(sha256);
        if (!content) throw new Error(`Der Inhalt ${sha256} fehlt.`);
        await tx.objectStore('blobs').put({ sha256, content });
      }
      const before = await removeAttached(tx, id, false);
      // Ein Eintrag kann inzwischen zu einem anderen Projekt gehören. Der bleibt, hier entsteht
      // ein neuer.
      for (const task of tasks) {
        const taken = await tx.objectStore('tasks').getKey(task.id);
        await tx.objectStore('tasks').add(taken ? { ...task, id: newId() } : task);
      }
      for (const appointment of appointments) {
        const taken = await tx.objectStore('appointments').getKey(appointment.id);
        await tx
          .objectStore('appointments')
          .add(taken ? { ...appointment, id: newId() } : appointment);
      }
      for (const record of records) {
        // Eine Kalkulation trägt die Kennung ihres Projekts und kann nur hier liegen.
        const taken = await tx.objectStore('records').getKey([record.kind, record.id]);
        const own = taken ? { ...record, id: newId() } : record;
        const keys = keysOf(own.kind, own.fields);
        if (
          keys.unique !== undefined &&
          (await tx.objectStore('records').index('unique').getKey([own.kind, keys.unique]))
        )
          throw new ConflictError(
            `Das Angebot ${keys.unique} gibt es schon in einem anderen Projekt.`,
          );
        await tx.objectStore('records').add({ ...own, keys });
      }
      await addFiles(tx, files);
      await dropUnusedBlobs(tx, before);
    });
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

/** Ist eine Kennung schon vergeben, bekommt die Datei hier eine neue. Liefert die Kennungen. */
async function addFiles<Areas extends ArrayLike<StoreNames<Schema>>>(
  transaction: IDBPTransaction<Schema, Areas, 'readwrite'>,
  files: readonly ProjectFile[],
): Promise<string[]> {
  const tx = transaction as unknown as IDBPTransaction<Schema, 'files'[], 'readwrite'>;
  const ids: string[] = [];
  for (const file of files) {
    const taken = await tx.objectStore('files').getKey(file.id);
    ids.push(await tx.objectStore('files').add(taken ? { ...file, id: newId() } : file));
  }
  return ids;
}

/** Entfernt Aufgaben, Termine, Angebote und Dateien und liefert die Fingerabdrücke der Dateien. */
async function removeAttached<Areas extends ArrayLike<StoreNames<Schema>>>(
  transaction: IDBPTransaction<Schema, Areas, 'readwrite'>,
  project: string,
  cleanUp = true,
): Promise<string[]> {
  const tx = transaction as unknown as IDBPTransaction<
    Schema,
    (typeof ATTACHED)[number][],
    'readwrite'
  >;
  for (const area of ['tasks', 'appointments'] as const) {
    const store = tx.objectStore(area);
    for (const key of await store.index('project').getAllKeys(project)) await store.delete(key);
  }
  const records = tx.objectStore('records');
  for (const key of await records.index('project').getAllKeys(project)) await records.delete(key);
  const store = tx.objectStore('files');
  const files = await store.index('project').getAll(project);
  for (const { id } of files) await store.delete(id);
  const hashes = files.map(({ sha256 }) => sha256);
  if (cleanUp) await dropUnusedBlobs(tx, hashes);
  return hashes;
}

function expectHead(actual: number | undefined, expected: number): number {
  if (actual !== expected) throw new ConflictError(`Kopf ${actual} statt ${expected}`);
  return expected;
}

function summaryOf(document: ProjectDocument): ProjectSummary {
  const project = document.entities.projects[document.projectId];
  if (!project) throw new Error('Das Dokument enthält sein Projekt nicht.');
  const { id, number, title, status, statusBeforeArchive, clientId, updatedAt } = project;
  const client = clientId === undefined ? undefined : document.entities.clients[clientId];
  return {
    id,
    number,
    title,
    status,
    updatedAt,
    ...(statusBeforeArchive && { statusBeforeArchive }),
    ...(client && { client: clientSummaryOf(client) }),
  };
}

function clientSummaryOf(client: Client): NonNullable<ProjectSummary['client']> {
  const { name, company, orgId, orgClientId, deviceClientId } = client;
  return {
    name,
    ...(company !== undefined && { company }),
    ...(orgId !== undefined && { orgId }),
    ...(orgClientId !== undefined && { orgClientId }),
    ...(deviceClientId !== undefined && { deviceClientId }),
  };
}

const entriesOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);

const damaged = (path: string, detail: string) => ({
  status: 'invalid' as const,
  problems: [{ code: 'schema' as const, path, detail }],
});
