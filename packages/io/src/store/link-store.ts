import {
  FILE_LIMITS,
  openDocument,
  totalSize,
  type ProjectDocument,
  type ProjectFile,
} from '@interior-studio/core';
import type { Connection } from './database';

/**
 * Verbindung eines Projekts auf diesem Gerät mit demselben Projekt im Studio. `head` und `files`
 * beschreiben, was zuletzt auf beiden Seiten gleich war. Weichen sie ab, wurde hier gearbeitet.
 */
export interface StudioLink {
  project: string;
  orgId: string;
  /** Zuletzt abgeglichener Stand im Studio. 0, solange noch keiner angekommen ist. */
  revision: number;
  /** Fingerabdruck seines Dokuments. Verrät ein zurückgespieltes Backup mit gleicher Nummer. */
  document: string;
  head: number;
  files: string;
  /** Zuletzt bekanntes Recht. Es gilt auch ohne Verbindung. */
  canEdit: boolean;
}

/** Ein Projekt, wie es gerade auf dem Gerät liegt, in einem Zug gelesen. */
export interface Snapshot {
  document: ProjectDocument;
  head: number;
  files: ProjectFile[];
  link: StudioLink | undefined;
}

/** Dateien ändern sich nie, es kommen nur welche dazu oder fallen weg. Die Kennungen genügen. */
export const filesKey = (ids: readonly string[]): string => [...ids].sort().join(' ');

export const isChanged = (
  link: StudioLink,
  { head, files }: { head: number; files: string },
): boolean => link.head !== head || link.files !== files;

export async function readLinks(db: Connection): Promise<Map<string, StudioLink>> {
  return new Map((await db.getAll('links')).map((link) => [link.project, link]));
}

/** Was vom Server kommt, muss dieselben Grenzen einhalten wie eine eingelesene Datei. */
export function acceptable(document: unknown, id: string, files: readonly ProjectFile[]) {
  const opened = openDocument(document);
  if (opened.status !== 'ok') return opened;
  const valid =
    opened.document.projectId === id &&
    files.every(({ projectId }) => projectId === id) &&
    files.length <= FILE_LIMITS.count &&
    totalSize(files) <= FILE_LIMITS.project;
  return valid ? opened : { status: 'invalid' as const, problems: [] };
}
