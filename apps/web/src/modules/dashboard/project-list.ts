import type { Project } from '@interior-studio/core';
import type { ProjectSummary } from '@interior-studio/io';
import { STATUS_LABELS, STATUSES } from '@/app/texts';

export type SortKey = 'number' | 'title' | 'status' | 'updatedAt';
export interface Sorting {
  key: SortKey;
  descending: boolean;
}
/** `active` blendet archivierte Projekte aus. */
export type StatusFilter = 'active' | 'all' | Project['status'];

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

const COMPARE: Record<SortKey, (a: ProjectSummary, b: ProjectSummary) => number> = {
  number: (a, b) => collator.compare(a.number, b.number),
  title: (a, b) => collator.compare(a.title, b.title),
  status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
  updatedAt: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
};

const plain = (text: string) => text.toLocaleLowerCase('de');

export function visibleProjects(
  projects: readonly ProjectSummary[],
  options: { search: string; status: StatusFilter; sorting: Sorting },
): ProjectSummary[] {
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
      const content = plain(`${project.number} ${project.title} ${STATUS_LABELS[project.status]}`);
      return words.every((word) => content.includes(word));
    })
    .sort((a, b) => direction * COMPARE[sorting.key](a, b));
}
