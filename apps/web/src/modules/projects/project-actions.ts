import {
  copyDocument,
  createDocument,
  newId,
  nextProjectNumber,
  withoutClients,
  type Entry,
  type Project,
  type ProjectDocument,
  type StoredRecord,
} from '@interior-studio/core';
import {
  containerFileName,
  NO_ATTACHMENTS,
  ProjectSession,
  type Attachments,
  type ProjectStore,
  type ProjectSummary,
} from '@interior-studio/io';
import { APP_VERSION } from '@/app/product';
import { COSTS_HINT, describeFailure, WITHOUT_CLIENT_HINT } from '@/app/texts';
import { projectRecords, studioRecords } from '@/modules/library/registers';
import { studioPlanning } from '@/modules/planning/places';
import { packProject, saveFile } from '@/platform/files';

const now = () => new Date().toISOString();

export const suggestNumber = (projects: readonly ProjectSummary[]): string =>
  nextProjectNumber(
    projects.map((project) => project.number),
    new Date().getFullYear(),
  );

export async function createProject(
  store: ProjectStore,
  input: { number: string; title: string },
): Promise<string> {
  const id = newId();
  await store.create(createDocument({ id, ...input, at: now() }));
  return id;
}

/** Legt das Beispiel als gewöhnliches Projekt an. Das geschieht nur auf Knopfdruck. */
export async function createSampleFlat(store: ProjectStore): Promise<string> {
  const { sampleFlat } = await import('./sample-flat');
  const document = sampleFlat({ number: suggestNumber(await store.list()), at: now() });
  await store.create(document);
  return document.projectId;
}

/** Öffnet ein Projekt kurz im Hintergrund. Scheitert das, nennt der Fehler den Grund. */
async function openSession(store: ProjectStore, id: string): Promise<ProjectSession> {
  const result = await ProjectSession.open(store, id);
  if (!(result instanceof ProjectSession)) throw new Error(describeFailure(result));
  return result;
}

/** Legt eine Kopie mit neuen Kennungen und der nächsten freien Nummer an. */
export async function saveCopy(
  store: ProjectStore,
  document: ProjectDocument,
  attachments: Attachments,
): Promise<string> {
  const title = document.entities.projects[document.projectId]?.title ?? '';
  const number = suggestNumber(await store.list());
  const ids = new Map<string, string>();
  const changes = { number, title: `${title} (Kopie)`, at: now() };
  const copy = copyDocument(document, changes, newId, ids);
  await store.create(copy, copyAttachments(attachments, copy.projectId, ids));
  return number;
}

/**
 * Angebote und Bestellungen bleiben beim Original, denn ihre Nummern gibt es nur einmal. Auch
 * entstandene Kosten gehören zum ursprünglichen Auftrag.
 */
export function copyAttachments(
  attachments: Attachments,
  projectId: string,
  ids: ReadonlyMap<string, string>,
): Attachments {
  const own = <F>(entry: Entry<F>): Entry<F> => ({
    ...entry,
    id: newId(),
    fields: { ...entry.fields, projectId },
  });
  return {
    tasks: attachments.tasks.map(own),
    appointments: attachments.appointments.map(own),
    records: attachments.records
      .filter(({ kind }) => kind === 'calculation')
      .map(
        (record) =>
          JSON.parse(
            JSON.stringify(record).replace(
              /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,
              (id) => ids.get(id) ?? id,
            ),
          ) as StoredRecord,
      ),
    files: attachments.files.map((file) => ({ ...file, id: newId(), projectId })),
    contents: attachments.contents,
  };
}

/** Dateien kommen mit. Aufgaben und Termine gehören zum ursprünglichen Auftrag und bleiben dort. */
export async function duplicateProject(store: ProjectStore, id: string): Promise<string> {
  const session = await openSession(store, id);
  const own = await store.attachments(id);
  const entries = await studioEntries(store, id).catch(() => undefined);
  const records = [...own.records, ...(entries?.records ?? [])];
  const attachments = { ...own, records, tasks: [], appointments: [] };
  return saveCopy(store, session.getState().history.document, attachments);
}

export async function setStatus(
  store: ProjectStore,
  id: string,
  status: Project['status'],
): Promise<void> {
  const session = await openSession(store, id);
  session.execute({ type: 'updateProject', changes: { status } });
  if (!(await session.flush())) throw new Error('Die Änderung ließ sich nicht speichern.');
}

/**
 * Entfernt die Kopie eines gelöschten Kunden aus einem Projekt. Der neue Speicherstand verwirft
 * auch die bisherigen Zwischenschritte, in denen die Daten sonst noch stünden.
 */
export async function removeClientFromProject(
  store: ProjectStore,
  id: string,
  sourceId: string,
): Promise<void> {
  const session = await openSession(store, id);
  const { entities, projectId } = session.getState().history.document;
  const clientId = entities.projects[projectId]?.clientId;
  const client = clientId === undefined ? undefined : entities.clients[clientId];
  if (!client || (client.orgClientId ?? client.deviceClientId) !== sourceId) return;
  if (!session.editable) {
    const title = entities.projects[projectId]?.title ?? '';
    throw new Error(`„${title}“ ist schreibgeschützt und enthält den Kunden weiterhin.`);
  }
  session.execute({ type: 'removeClient' });
  await session.saveRevision();
}

interface ExportOptions {
  withoutClient?: boolean;
}

interface Exported {
  /** Falsch, wenn jemand den Dialog zum Speichern abgebrochen hat. */
  written: boolean;
  /** Was die Datei nicht enthält. */
  hint?: string;
}

export async function setNumber(store: ProjectStore, id: string, number: string): Promise<void> {
  const session = await openSession(store, id);
  session.execute({ type: 'updateProject', changes: { number } });
  if (!(await session.flush())) throw new Error('Die Änderung ließ sich nicht speichern.');
}

export async function exportProject(
  store: ProjectStore,
  id: string,
  options?: ExportOptions,
): Promise<Exported> {
  const session = await openSession(store, id);
  return exportDocument(store, await session.saveRevision(), options);
}

export async function exportDocument(
  store: ProjectStore,
  document: ProjectDocument,
  { withoutClient = false }: ExportOptions = {},
): Promise<Exported> {
  // Aufgaben, Termine und Fotos können Persönliches enthalten, das die App nicht erkennt.
  if (withoutClient) {
    const suffix = ' (ohne Kundendaten)';
    const written = await write(withoutClients(document), NO_ATTACHMENTS, suffix);
    return {
      written,
      ...(written && { hint: `Ohne Kundendaten exportiert. ${WITHOUT_CLIENT_HINT}` }),
    };
  }
  const { projectId } = document;
  const attachments = await store.attachments(projectId);
  const entries = await studioEntries(store, projectId).catch(() => undefined);
  const written = await write(document, {
    ...attachments,
    tasks: [...attachments.tasks, ...(entries?.tasks ?? [])],
    appointments: [...attachments.appointments, ...(entries?.appointments ?? [])],
    records: [...attachments.records, ...(entries?.records ?? [])],
  });
  const costs = [...attachments.records, ...(entries?.records ?? [])].length > 0;
  return {
    written,
    ...(written && costs && { hint: COSTS_HINT }),
    ...(written &&
      !entries && {
        hint: 'Ohne Aufgaben, Termine und Angebote exportiert: Sie liegen im Studio, und das ist gerade nicht erreichbar.',
      }),
  };
}

/** Aufgaben, Termine und Angebote eines Studioprojekts, ohne Verweise auf Kunden und Mitglieder dort. */
async function studioEntries(
  store: ProjectStore,
  id: string,
): Promise<Pick<Attachments, 'tasks' | 'appointments' | 'records'>> {
  const studio = (await store.list()).find((project) => project.id === id)?.studio;
  if (!studio?.revision) return { tasks: [], appointments: [], records: [] };
  const planning = studioPlanning(studio.orgId);
  const [tasks, appointments, records] = await Promise.all([
    planning.tasks.list(),
    planning.appointments.list(),
    projectRecords(studioRecords(studio.orgId), id),
  ]);
  const plain = { clientId: '' };
  return {
    tasks: tasks
      .filter(({ fields }) => fields.projectId === id)
      .map(({ createdBy: _, fields, ...task }) => ({
        ...task,
        fields: { ...fields, ...plain, assigneeId: '' },
      })),
    appointments: appointments
      .filter(({ fields }) => fields.projectId === id)
      .map(({ createdBy: _, fields, ...entry }) => ({ ...entry, fields: { ...fields, ...plain } })),
    records,
  };
}

/**
 * Sichert den Stand im Arbeitsspeicher, wenn der lokale Speicher streikt. Liefert einen Hinweis,
 * falls sich Aufgaben, Termine und Dateien nicht mehr lesen lassen.
 */
export async function rescueDocument(
  store: ProjectStore,
  document: ProjectDocument,
): Promise<string | undefined> {
  const attachments = await store.attachments(document.projectId).catch(() => undefined);
  const written = await write(document, attachments ?? NO_ATTACHMENTS);
  return written && !attachments
    ? 'Aufgaben, Termine, Angebote und Dateien ließen sich nicht lesen und fehlen in der gesicherten Datei.'
    : undefined;
}

async function write(
  document: ProjectDocument,
  attachments: Attachments,
  suffix = '',
): Promise<boolean> {
  const project = document.entities.projects[document.projectId];
  const info = { appVersion: APP_VERSION, savedAt: now() };
  const file = await packProject(document, info, attachments);
  return saveFile(
    containerFileName(project?.number ?? '', `${project?.title ?? ''}${suffix}`),
    file,
  );
}
