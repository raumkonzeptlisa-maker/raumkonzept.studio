import {
  copyDocument,
  createDocument,
  newId,
  nextProjectNumber,
  withoutClients,
  type Project,
  type ProjectDocument,
} from '@interior-studio/core';
import {
  containerFileName,
  ProjectSession,
  writeContainer,
  type ProjectStore,
  type ProjectSummary,
} from '@interior-studio/io';
import { APP_VERSION } from '@/app/product';
import { describeFailure } from '@/app/texts';
import { saveFile } from '@/platform/files';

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

/** Öffnet ein Projekt kurz im Hintergrund. Scheitert das, nennt der Fehler den Grund. */
async function openSession(store: ProjectStore, id: string): Promise<ProjectSession> {
  const result = await ProjectSession.open(store, id);
  if (!(result instanceof ProjectSession)) throw new Error(describeFailure(result));
  return result;
}

/** Legt eine Kopie mit neuen Kennungen und der nächsten freien Nummer an. */
export async function saveCopy(store: ProjectStore, document: ProjectDocument): Promise<string> {
  const title = document.entities.projects[document.projectId]?.title ?? '';
  const number = suggestNumber(await store.list());
  const copy = copyDocument(document, { number, title: `${title} (Kopie)`, at: now() }, newId);
  await store.create(copy);
  return number;
}

export async function duplicateProject(store: ProjectStore, id: string): Promise<string> {
  const session = await openSession(store, id);
  return saveCopy(store, session.getState().history.document);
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

/** Liefert, ob eine Datei entstanden ist. */
export async function exportProject(
  store: ProjectStore,
  id: string,
  options?: ExportOptions,
): Promise<boolean> {
  const session = await openSession(store, id);
  return exportDocument(await session.saveRevision(), options);
}

interface ExportOptions {
  withoutClient?: boolean;
}

export async function exportDocument(
  document: ProjectDocument,
  { withoutClient = false }: ExportOptions = {},
): Promise<boolean> {
  const project = document.entities.projects[document.projectId];
  const content = withoutClient ? withoutClients(document) : document;
  const bytes = await writeContainer(content, { appVersion: APP_VERSION, savedAt: now() });
  const title = `${project?.title ?? ''}${withoutClient ? ' (ohne Kundendaten)' : ''}`;
  return saveFile(containerFileName(project?.number ?? '', title), bytes);
}
