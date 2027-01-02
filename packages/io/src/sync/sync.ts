import type { Appointment, ProjectFile, StoredRecord, Task } from '@interior-studio/core';
import { sha256Hex } from '../hash';
import {
  acceptable,
  filesKey,
  isChanged,
  type Snapshot,
  type StudioLink,
} from '../store/link-store';
import type { ProjectStore } from '../store/project-store';

export interface RemoteState {
  revision: number;
  document: string;
  files: ProjectFile[];
}
export interface RemoteCommit {
  base: number;
  document: string;
  files: ProjectFile[];
  overwrite?: boolean;
}

/**
 * Das Studio aus Sicht des Abgleichs. Ist es nicht erreichbar, schlägt jeder Aufruf fehl, und auf
 * dem Gerät ändert sich nichts.
 */
export interface StudioRemote {
  /** Der aktuelle Stand, `undefined`, wenn es das Projekt dort nicht oder nicht mehr gibt. */
  state(orgId: string, project: string): Promise<RemoteState | undefined>;
  missing(orgId: string, hashes: string[]): Promise<string[]>;
  upload(orgId: string, sha256: string, content: Blob): Promise<void>;
  download(orgId: string, sha256: string): Promise<Blob>;
  /** Liefert die neue Nummer oder den Grund, warum der Stand nicht angenommen wurde. */
  commit(
    orgId: string,
    project: string,
    commit: RemoteCommit,
  ): Promise<number | 'conflict' | 'content-missing' | 'gone'>;
  /** Gibt es den Eintrag dort schon, ist das kein Fehler. */
  addTask(orgId: string, task: Task): Promise<void>;
  addAppointment(orgId: string, appointment: Appointment): Promise<void>;
  /** Legt Kalkulation und Angebote ab und liefert, was dort angekommen ist. */
  addRecords(orgId: string, records: StoredRecord[]): Promise<StoredRecord[]>;
}

/**
 * - `synced`: beide Seiten waren schon gleich
 * - `pushed`, `pulled`: der Stand wurde übertragen
 * - `conflict`: beide Seiten haben sich geändert, oder das Recht zum Ändern fehlt
 * - `gone`: im Studio gibt es das Projekt nicht mehr, oder der Zugang fehlt
 * - `unlinked`: das Projekt liegt nur auf diesem Gerät
 */
export type SyncOutcome = 'synced' | 'pushed' | 'pulled' | 'conflict' | 'gone' | 'unlinked';

/** Ein Stand aus dem Studio, den diese Version nicht übernehmen kann. Das Gerät behält seinen. */
export class SyncError extends Error {
  override name = 'SyncError';
  constructor(readonly code: 'newer' | 'damaged') {
    super(code);
  }
}

/** Verhindert, dass zwei Fenster dasselbe Projekt gleichzeitig abgleichen. */
export function exclusively<T>(id: string, work: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks as LockManager | undefined;
  return locks ? (locks.request(`abgleich-${id}`, work) as Promise<T>) : work();
}

export async function syncProject(
  store: ProjectStore,
  remote: StudioRemote,
  id: string,
  canEdit: boolean,
): Promise<SyncOutcome> {
  const outcome = await exclusively(id, () => compare(store, remote, id, canEdit));
  const settled = outcome === 'synced' || outcome === 'pushed' || outcome === 'pulled';
  if (settled && canEdit) await moveEntries(store, remote, id);
  return outcome;
}

async function compare(
  store: ProjectStore,
  remote: StudioRemote,
  id: string,
  canEdit: boolean,
  attempts = 3,
): Promise<SyncOutcome> {
  const local = await store.snapshot(id);
  if (!local?.link) return 'unlinked';
  const { link } = local;
  if (link.canEdit !== canEdit) {
    await store.link({ ...link, canEdit });
    link.canEdit = canEdit;
  }
  const there = await remote.state(link.orgId, id);
  if (!there) return link.revision === 0 ? push(store, remote, local, 0) : 'gone';

  const changed = isChanged(link, { head: local.head, files: keyOf(local.files) });
  const sameBase = there.revision === link.revision && there.document === link.document;
  if (sameBase && !changed) return 'synced';
  if (sameBase && canEdit) return push(store, remote, local, there.revision);
  if (!changed && there.revision > link.revision) {
    if (await receive(store, remote, link, id, there, local)) return 'pulled';
    // Während des Ladens wurde hier weitergearbeitet. Der Vergleich beginnt von vorn.
    return attempts > 1 ? compare(store, remote, id, canEdit, attempts - 1) : 'conflict';
  }
  // Auch eine verlorene Antwort führt hierher: Der eigene Stand ist schon angekommen.
  const document = await hashOf(contentOf(local));
  if (document === there.document && keyOf(there.files) === keyOf(local.files)) {
    await remember(store, local, there.revision, document);
    return 'synced';
  }
  return 'conflict';
}

/** Legt ein Projekt ins Studio. Bricht das ab, macht der nächste Abgleich weiter. */
export async function shareProject(
  store: ProjectStore,
  remote: StudioRemote,
  id: string,
  orgId: string,
): Promise<SyncOutcome> {
  await store.link({
    project: id,
    orgId,
    revision: 0,
    document: '',
    head: -1,
    files: '',
    canEdit: true,
  });
  return syncProject(store, remote, id, true);
}

/** Lädt ein Projekt aus dem Studio, das auf diesem Gerät noch fehlt. */
export function downloadProject(
  store: ProjectStore,
  remote: StudioRemote,
  id: string,
  orgId: string,
  canEdit: boolean,
): Promise<'pulled' | 'gone' | 'conflict'> {
  return exclusively(id, async () => {
    const there = await remote.state(orgId, id);
    if (!there) return 'gone';
    return (await receive(store, remote, { orgId, canEdit }, id, there, undefined))
      ? 'pulled'
      : 'conflict';
  });
}

/**
 * Nimmt den Stand des Studios und verwirft den hiesigen, aber nur, wenn der noch `seen`
 * entspricht. So verschwindet nichts, was nicht vorher gesehen oder als Kopie gesichert wurde.
 */
export function takeRemote(
  store: ProjectStore,
  remote: StudioRemote,
  seen: Snapshot,
): Promise<SyncOutcome> {
  const id = seen.document.projectId;
  return exclusively(id, async () => {
    const { link } = seen;
    if (!link) return 'unlinked';
    const there = await remote.state(link.orgId, id);
    if (!there) return 'gone';
    return (await receive(store, remote, link, id, there, seen)) ? 'pulled' : 'conflict';
  });
}

/** Setzt den hiesigen Stand über den des Studios. Der bleibt dort unter den früheren erhalten. */
export function takeLocal(
  store: ProjectStore,
  remote: StudioRemote,
  id: string,
): Promise<SyncOutcome> {
  return exclusively(id, async () => {
    const local = await store.snapshot(id);
    if (!local?.link) return 'unlinked';
    const there = await remote.state(local.link.orgId, id);
    return there ? push(store, remote, local, there.revision, true) : 'gone';
  });
}

/** Liest einen früheren Stand, ohne etwas zu verändern, etwa um ihn als Kopie anzulegen. */
export async function loadRevision(
  remote: StudioRemote,
  orgId: string,
  id: string,
  of: RemoteState,
) {
  const contents = new Map<string, Blob>();
  const document = await loadDocument(remote, orgId, id, of);
  for (const file of of.files) await loadContent(remote, orgId, file, contents);
  return { document, files: of.files, contents };
}

async function push(
  store: ProjectStore,
  remote: StudioRemote,
  local: Snapshot,
  base: number,
  overwrite = false,
): Promise<SyncOutcome> {
  const { link, files } = local;
  if (!link) return 'unlinked';
  const id = local.document.projectId;
  const content = contentOf(local);
  const document = await hashOf(content);
  const byHash = new Map(files.map((file) => [file.sha256, file]));
  // Der Server räumt auf, was lange auf seinen Stand wartet. Dann fehlt beim Speichern etwas.
  for (let attempt = 1; ; attempt += 1) {
    for (const sha256 of await remote.missing(link.orgId, [document, ...byHash.keys()])) {
      const file = byHash.get(sha256);
      await remote.upload(link.orgId, sha256, file ? await store.files.read(file) : content);
    }
    const result = await remote.commit(link.orgId, id, {
      base,
      document,
      files,
      ...(overwrite && { overwrite }),
    });
    if (typeof result === 'number') {
      await remember(store, local, result, document);
      return 'pushed';
    }
    if (result !== 'content-missing') return result;
    if (attempt === 2) throw new SyncError('damaged');
  }
}

async function receive(
  store: ProjectStore,
  remote: StudioRemote,
  { orgId, canEdit }: Pick<StudioLink, 'orgId' | 'canEdit'>,
  id: string,
  there: RemoteState,
  expected: Snapshot | undefined,
): Promise<boolean> {
  const document = await loadDocument(remote, orgId, id, there);
  const known = await store.knownContents(there.files.map(({ sha256 }) => sha256));
  const contents = new Map<string, Blob>();
  for (const file of there.files) {
    if (!known.has(file.sha256)) await loadContent(remote, orgId, file, contents);
  }
  return store.receive({
    document,
    files: there.files,
    contents,
    expected: expected && { head: expected.head, files: keyOf(expected.files) },
    link: { orgId, revision: there.revision, document: there.document, canEdit },
  });
}

async function loadDocument(remote: StudioRemote, orgId: string, id: string, of: RemoteState) {
  const content = await verified(await remote.download(orgId, of.document), of.document);
  let value: unknown;
  try {
    value = JSON.parse(await content.text());
  } catch {
    throw new SyncError('damaged');
  }
  const opened = acceptable(value, id, of.files);
  if (opened.status === 'ok') return opened.document;
  throw new SyncError(opened.status === 'invalid' ? 'damaged' : 'newer');
}

async function loadContent(
  remote: StudioRemote,
  orgId: string,
  { sha256, size }: ProjectFile,
  into: Map<string, Blob>,
): Promise<void> {
  if (into.has(sha256)) return;
  const content = await verified(await remote.download(orgId, sha256), sha256);
  if (content.size !== size) throw new SyncError('damaged');
  into.set(sha256, content);
}

async function verified(content: Blob, sha256: string): Promise<Blob> {
  if ((await hashOf(content)) !== sha256) throw new SyncError('damaged');
  return content;
}

/**
 * Aufgaben und Termine eines Studioprojekts liegen nur im Studio. Entfernt wird hier erst, was
 * dort angekommen ist. Wurde ein Eintrag inzwischen geändert, folgt er beim nächsten Mal.
 */
async function moveEntries(store: ProjectStore, remote: StudioRemote, id: string): Promise<void> {
  const orgId = (await store.snapshot(id))?.link?.orgId;
  if (orgId === undefined) return;
  for (const task of (await store.tasks.list()).filter(({ fields }) => fields.projectId === id)) {
    await remote.addTask(orgId, task);
    await store.tasks.remove(task.id, task.version);
  }
  for (const entry of (await store.appointments.list()).filter((e) => e.fields.projectId === id)) {
    await remote.addAppointment(orgId, entry);
    await store.appointments.remove(entry.id, entry.version);
  }
  const { records } = await store.attachments(id);
  if (records.length > 0) await store.forgetRecords(await remote.addRecords(orgId, records));
}

const remember = (store: ProjectStore, local: Snapshot, revision: number, document: string) =>
  store.link({
    project: local.document.projectId,
    orgId: local.link?.orgId ?? '',
    revision,
    document,
    head: local.head,
    files: keyOf(local.files),
    canEdit: local.link?.canEdit ?? true,
  });

const keyOf = (files: readonly ProjectFile[]) => filesKey(files.map(({ id }) => id));
const contentOf = ({ document }: Snapshot) => new Blob([JSON.stringify(document)]);
const hashOf = async (content: Blob) => sha256Hex(new Uint8Array(await content.arrayBuffer()));
