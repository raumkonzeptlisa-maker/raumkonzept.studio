import type { Project } from '@interior-studio/core';
import type { ProjectSummary } from '@interior-studio/io';
import { STATUS_LABELS, STATUSES } from '@/app/texts';
import type { ProjectRow } from './rows';

export type SortKey = 'number' | 'title' | 'client' | 'place' | 'status' | 'updatedAt';
export interface Sorting {
  key: SortKey;
  descending: boolean;
}
/** `active` blendet archivierte Projekte aus. */
export type StatusFilter = 'active' | 'all' | Project['status'];

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Name und Firma in einer Zeile, leer ohne Kunden. */
export const clientOf = ({ client }: ProjectSummary): string =>
  [client?.name, client?.company].filter(Boolean).join(', ');

const COMPARE: Record<SortKey, (a: ProjectRow, b: ProjectRow) => number> = {
  number: (a, b) => collator.compare(a.number, b.number),
  title: (a, b) => collator.compare(a.title, b.title),
  client: (a, b) => collator.compare(clientOf(a), clientOf(b)),
  place: (a, b) => collator.compare(a.place, b.place),
  status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
  updatedAt: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
};

const plain = (text: string) => text.toLocaleLowerCase('de');

export function visibleProjects(
  projects: readonly ProjectRow[],
  options: { search: string; status: StatusFilter; sorting: Sorting },
): ProjectRow[] {
  const { status, sorting } = options;
  const words = plain(options.search).split(/\s+/).filter(Boolean);
  const direction = sorting.descending ? -1 : 1;
  return projects
    .filter((project) => {
      if (
        status === 'active'
          ? project.status === 'archived'
          : status !== 'all' && project.status !== status
      ) {
        return false;
      }
      const content = plain(
        `${project.number} ${project.title} ${clientOf(project)} ${project.place} ${STATUS_LABELS[project.status]}`,
      );
      return words.every((word) => content.includes(word));
    })
    .sort((a, b) => direction * COMPARE[sorting.key](a, b));
}
