import { nextProjectNumber } from '@interior-studio/core';
import {
  downloadProject,
  loadRevision,
  NO_ATTACHMENTS,
  shareProject,
  SyncError,
  syncProject,
  takeLocal,
  takeRemote,
  type ProjectStore,
  type SyncOutcome,
} from '@interior-studio/io';
import { can } from '@interior-studio/contracts';
import { ApiError } from '@/app/api';
import type { Studio } from '@/app/studios';
import { messageOf } from '@/app/texts';
import { saveCopy } from '@/modules/projects/project-actions';
import { studioProjects, studioRemote, studioRevision } from './remote';

const mayEdit = ({ role }: Studio) => can(role, 'project.edit');

export const syncFailure = (error: unknown): string => {
  if (!(error instanceof SyncError)) return messageOf(error);
  return error.code === 'newer'
    ? 'Der Stand im Studio stammt aus einer neueren Programmversion. Bitte INTERIOR STUDIO aktualisieren.'
    : 'Der Stand im Studio oder eine Datei darin ist beschädigt und wurde nicht übernommen.';
};
export const isOffline = (error: unknown): boolean =>
  error instanceof ApiError && (error.code === 'offline' || error.code === 'not-signed-in');

export const sync = (store: ProjectStore, id: string, studio: Studio): Promise<SyncOutcome> =>
  syncProject(store, studioRemote, id, mayEdit(studio));

/** Sucht das Projekt in den Studios. Liefert, ob es jetzt auf dem Gerät liegt. */
export async function download(
  store: ProjectStore,
  id: string,
  studios: readonly Studio[],
): Promise<boolean> {
  for (const studio of studios) {
    const { orgId } = studio;
    const outcome = await downloadProject(store, studioRemote, id, orgId, mayEdit(studio));
    if (outcome !== 'gone') return true;
  }
  return false;
}

/** Eine freie Nummer, falls die des Projekts im Studio schon vergeben ist. */
export async function numberForStudio(
  store: ProjectStore,
  orgId: string,
  { id, number }: { id: string; number: string },
): Promise<string> {
  const others = (await studioProjects(orgId)).filter((project) => project.id !== id);
  const taken = others.map((project) => project.number);
  if (!taken.includes(number)) return number;
  const local = (await store.list()).map((project) => project.number);
  return nextProjectNumber([...taken, ...local], new Date().getFullYear());
}

export const share = (store: ProjectStore, id: string, orgId: string): Promise<SyncOutcome> =>
  shareProject(store, studioRemote, id, orgId);

export type Choice = 'copy' | 'mine' | 'theirs';

/** Löst einen Konflikt. Liefert einen Hinweis für die Oberfläche. */
export async function resolveConflict(
  store: ProjectStore,
  id: string,
  choice: Choice,
): Promise<string> {
  const again = 'Inzwischen gab es eine weitere Änderung. Bitte noch einmal entscheiden.';
  if (choice === 'mine') {
    const outcome = await takeLocal(store, studioRemote, id);
    return outcome === 'pushed'
      ? 'Der Stand von diesem Gerät gilt jetzt im Studio. Der andere steht unter „Frühere Stände“.'
      : again;
  }
  const seen = await store.snapshot(id);
  if (!seen) throw new Error('Das Projekt gibt es nicht mehr.');
  let copied = '';
  if (choice === 'copy') {
    const contents = new Map<string, Blob>();
    for (const file of seen.files) contents.set(file.sha256, await store.files.read(file));
    const attached = { ...NO_ATTACHMENTS, files: seen.files, contents };
    copied = `Der Stand von diesem Gerät liegt jetzt als Projekt ${await saveCopy(store, seen.document, attached)} in der Übersicht. `;
  }
  const outcome = await takeRemote(store, studioRemote, seen);
  return `${copied}${outcome === 'pulled' ? 'Hier steht jetzt der Stand des Studios.' : again}`;
}

/** Legt einen früheren Stand als eigenes Projekt auf dieses Gerät und liefert dessen Nummer. */
export async function copyRevision(
  store: ProjectStore,
  orgId: string,
  id: string,
  revision: number,
): Promise<string> {
  const state = await studioRevision(orgId, id, revision);
  const { document, files, contents } = await loadRevision(studioRemote, orgId, id, state);
  return saveCopy(store, document, { ...NO_ATTACHMENTS, files, contents });
}
