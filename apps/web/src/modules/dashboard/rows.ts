import type { StudioProject } from '@interior-studio/contracts';
import type { ProjectSummary } from '@interior-studio/io';
import { DEVICE_LABEL, type Studio } from '@/app/studios';

/**
 * - `device`: nur auf diesem Gerät
 * - `remote`: nur im Studio
 * - `unknown`: auf dem Gerät und im Studio, gerade nicht vergleichbar
 */
export type RowState =
  'device' | 'remote' | 'unknown' | 'synced' | 'changed' | 'newer' | 'conflict' | 'gone';

export interface ProjectRow extends ProjectSummary {
  state: RowState;
  /** Wo das Projekt liegt, für Anzeige und Suche. */
  place: string;
  /** Das Studio, falls die Person dort Mitglied und angemeldet ist. */
  home: Studio | undefined;
  /** Nummer des aktuellen Stands im Studio, soweit bekannt. */
  remoteRevision: number | undefined;
}

export const STATE_LABELS: Partial<Record<RowState, string>> = {
  remote: 'noch nicht auf diesem Gerät',
  changed: 'Änderungen noch nicht im Studio',
  newer: 'neuerer Stand im Studio',
  conflict: 'hier und im Studio geändert',
  gone: 'im Studio nicht mehr vorhanden',
};

/** Führt zusammen, was auf dem Gerät und was in den Studios liegt. Jedes Projekt steht einmal da. */
export function projectRows(
  local: readonly ProjectSummary[],
  studios: readonly Studio[],
  remote: ReadonlyMap<string, readonly StudioProject[]>,
): ProjectRow[] {
  const own = new Map(local.map((project) => [project.id, project]));
  const rows = local.map((project): ProjectRow => {
    const link = project.studio;
    if (!link) {
      const nowhere = { home: undefined, remoteRevision: undefined };
      return { ...project, state: 'device', place: DEVICE_LABEL, ...nowhere };
    }
    const home = studios.find(({ orgId }) => orgId === link.orgId);
    const list = remote.get(link.orgId);
    const there = list?.find(({ id }) => id === project.id);
    return {
      ...project,
      place: home?.label ?? 'Studio',
      home,
      remoteRevision: there?.revision,
      state: stateOf(link, list !== undefined, there?.revision),
    };
  });
  for (const home of studios) {
    for (const { revision, ...project } of remote.get(home.orgId) ?? []) {
      if (own.has(project.id)) continue;
      const { orgId, label } = home;
      const studio = { orgId, revision, changed: false, canEdit: false };
      rows.push({
        ...project,
        studio,
        state: 'remote',
        place: label,
        home,
        remoteRevision: revision,
      });
    }
  }
  return rows;
}

function stateOf(
  link: { revision: number; changed: boolean },
  known: boolean,
  there: number | undefined,
): RowState {
  if (!known) return link.changed ? 'changed' : 'unknown';
  if (there === undefined) return link.revision === 0 ? 'changed' : 'gone';
  if (there === link.revision) return link.changed ? 'changed' : 'synced';
  return link.changed || there < link.revision ? 'conflict' : 'newer';
}
