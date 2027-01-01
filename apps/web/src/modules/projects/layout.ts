import type { DockviewApi } from 'dockview-react';
import type { FunctionComponent } from 'react';
import { ClientPanel } from './ClientPanel';
import { HistoryPanel } from './HistoryPanel';
import { LevelsPanel } from './LevelsPanel';
import { ProjectDataPanel } from './ProjectDataPanel';
import { RoomsPanel } from './RoomsPanel';

/** Alle Panels. Ein neues Panel wird nur hier eingetragen. */
export const PANELS: Record<string, { title: string; component: FunctionComponent }> = {
  data: { title: 'Projektdaten', component: ProjectDataPanel },
  client: { title: 'Kunde', component: ClientPanel },
  levels: { title: 'Geschosse', component: LevelsPanel },
  rooms: { title: 'Räume', component: RoomsPanel },
  history: { title: 'Verlauf', component: HistoryPanel },
};

/** Arbeitsbereiche mit eigener Anordnung. Weitere folgen mit ihren Modulen (ADR-0008). */
export type WorkspaceId = 'project';
const DEFAULT_LAYOUTS: Record<WorkspaceId, (api: DockviewApi) => void> = {
  project: (api) => {
    addPanel(api, 'data');
    addPanel(api, 'levels', { referencePanel: 'data', direction: 'right' });
    addPanel(api, 'client', { referencePanel: 'data', direction: 'below' });
    addPanel(api, 'rooms', { referencePanel: 'levels', direction: 'below' });
    addPanel(api, 'history', { referencePanel: 'rooms', direction: 'below' });
    api.getPanel('levels')?.api.setSize({ width: Math.round(api.width * 0.45) });
    api.getPanel('data')?.api.setActive();
  },
};

/** Panels der ersten Programmversion. Gespeicherte Anordnungen von dort nennen sie nicht. */
const FIRST_PANELS = ['data', 'levels', 'history'];

const key = (workspace: WorkspaceId) => `interior-studio.layout.${workspace}`;

type Position = { referencePanel: string; direction: 'right' | 'below' };
function addPanel(api: DockviewApi, id: string, position?: Position): void {
  const title = PANELS[id]?.title ?? id;
  api.addPanel({ id, component: id, title, ...(position && { position }) });
}

export function resetLayout(api: DockviewApi, workspace: WorkspaceId): void {
  api.clear();
  DEFAULT_LAYOUTS[workspace](api);
}

type StoredLayout = ReturnType<DockviewApi['toJSON']> & { known?: string[] };

/** Stellt die gespeicherte Anordnung her. Passt sie nicht mehr, gilt die Standardanordnung. */
export function restoreLayout(api: DockviewApi, workspace: WorkspaceId): void {
  const stored = localStorage.getItem(key(workspace));
  if (stored !== null) {
    try {
      const { known = FIRST_PANELS, ...layout } = JSON.parse(stored) as StoredLayout;
      api.fromJSON(layout);
      if (api.panels.every((panel) => panel.id in PANELS)) {
        // Neue Panels erscheinen einmal von selbst. Wer sie ausblendet, behält diese Wahl.
        const active = api.activePanel;
        for (const id of Object.keys(PANELS)) if (!known.includes(id)) addPanel(api, id);
        active?.api.setActive();
        return;
      }
    } catch {
      // Gespeichert von einer anderen Programmversion oder beschädigt.
    }
  }
  resetLayout(api, workspace);
}

export function saveLayout(api: DockviewApi, workspace: WorkspaceId): void {
  localStorage.setItem(
    key(workspace),
    JSON.stringify({ ...api.toJSON(), known: Object.keys(PANELS) }),
  );
}

export function togglePanel(api: DockviewApi, id: string): void {
  const panel = api.getPanel(id);
  if (panel) panel.api.close();
  else addPanel(api, id);
}

export type Side = 'left' | 'right' | 'top' | 'bottom';

/** Verschieben ohne Maus: Das aktive Panel bekommt einen eigenen Platz am gewählten Rand. */
export function movePanel(api: DockviewApi, side: Side): void {
  const panel = api.activePanel;
  if (!panel || api.panels.length < 2) return;
  const direction = ({ left: 'left', right: 'right', top: 'above', bottom: 'below' } as const)[
    side
  ];
  const group = api.addGroup({ direction });
  panel.api.moveTo({ group });
  panel.api.setActive();
}
