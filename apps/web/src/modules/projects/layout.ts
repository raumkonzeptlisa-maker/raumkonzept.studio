import type { DockviewApi } from 'dockview-react';
import { lazy, type ComponentType } from 'react';
import { AssistantPanel } from '@/modules/assistant/AssistantPanel';
import { BoardPanel } from '@/modules/boards/BoardPanel';
import { CostsPanel } from '@/modules/costs/CostsPanel';
import { ProductsPanel } from '@/modules/costs/ProductsPanel';
import { PurchasingPanel } from '@/modules/costs/PurchasingPanel';
import { QuotesPanel } from '@/modules/costs/QuotesPanel';
import { ReviewPanel } from '@/modules/costs/ReviewPanel';
import { LibraryPanel } from '@/modules/library/LibraryPanel';
import { CuttingPanel } from '@/modules/model/CuttingPanel';
import { LightPanel } from '@/modules/model/LightPanel';
import { MaterialsPanel } from '@/modules/model/MaterialsPanel';
import { QuantitiesPanel } from '@/modules/model/QuantitiesPanel';
import { ViewsPanel } from '@/modules/model/ViewsPanel';
import { ElementsPanel } from '@/modules/plan/ElementsPanel';
import { PlanPanel } from '@/modules/plan/PlanPanel';
import { UnderlaysPanel } from '@/modules/plan/UnderlaysPanel';
import { PresentationPanel } from '@/modules/presentations/PresentationPanel';
import { ClientPanel } from './ClientPanel';
import { FilesPanel } from './FilesPanel';
import { HistoryPanel } from './HistoryPanel';
import { LevelsPanel } from './LevelsPanel';
import { AppointmentsPanel, TasksPanel } from './PlanningPanels';
import { ProjectDataPanel } from './ProjectDataPanel';
import { RoomsPanel } from './RoomsPanel';

interface Panel {
  title: string;
  component: ComponentType;
  /** Arbeitsbereich, in dem es von selbst erscheint. Ohne Angabe ist das „Projekt“. */
  home?: WorkspaceId;
  /** Erscheint nur im Menü, und nur wenn das Studio ihn eingeschaltet hat (ADR-0029). */
  assistant?: true;
}
/** Die 3D-Bibliothek ist groß und wird erst mit dem ersten geöffneten Modell geladen. */
const ModelPanel = lazy(async () => {
  const { ModelPanel } = await import('@/modules/model/ModelPanel');
  return { default: ModelPanel };
});

const PhotoPanel = lazy(async () => {
  const { PhotoPanel } = await import('@/modules/model/PhotoPanel');
  return { default: PhotoPanel };
});

/** Alle Panels. Ein neues Panel wird nur hier eingetragen. */
export const PANELS: Record<string, Panel> = {
  data: { title: 'Projektdaten', component: ProjectDataPanel },
  client: { title: 'Kunde', component: ClientPanel },
  levels: { title: 'Geschosse', component: LevelsPanel },
  rooms: { title: 'Räume', component: RoomsPanel },
  tasks: { title: 'Aufgaben', component: TasksPanel },
  appointments: { title: 'Termine', component: AppointmentsPanel },
  files: { title: 'Dateien', component: FilesPanel },
  history: { title: 'Verlauf', component: HistoryPanel },
  plan: { title: 'Grundriss', component: PlanPanel, home: 'plan' },
  elements: { title: 'Eigenschaften', component: ElementsPanel, home: 'plan' },
  underlays: { title: 'Vorlagen', component: UnderlaysPanel, home: 'plan' },
  model: { title: 'Modell', component: ModelPanel, home: 'model' },
  views: { title: 'Ansichten', component: ViewsPanel, home: 'model' },
  materials: { title: 'Materialien', component: MaterialsPanel, home: 'model' },
  light: { title: 'Licht', component: LightPanel, home: 'model' },
  photo: { title: 'Bild', component: PhotoPanel, home: 'model' },
  quantities: { title: 'Mengen', component: QuantitiesPanel, home: 'model' },
  library: { title: 'Bibliothek', component: LibraryPanel, home: 'model' },
  costs: { title: 'Kalkulation', component: CostsPanel, home: 'costs' },
  quotes: { title: 'Angebote', component: QuotesPanel, home: 'costs' },
  products: { title: 'Artikel', component: ProductsPanel, home: 'costs' },
  purchasing: { title: 'Einkauf', component: PurchasingPanel, home: 'costs' },
  review: { title: 'Nachkalkulation', component: ReviewPanel, home: 'costs' },
  cutting: { title: 'Zuschnitt', component: CuttingPanel, home: 'costs' },
  presentation: { title: 'Präsentation', component: PresentationPanel, home: 'boards' },
  board: { title: 'Moodboard', component: BoardPanel, home: 'boards' },
  assistant: { title: 'KI-Assistent', component: AssistantPanel, assistant: true },
};

/** Arbeitsbereiche mit eigener Anordnung. Weitere folgen mit ihren Modulen (ADR-0008). */
export const WORKSPACES = {
  project: 'Projekt',
  plan: 'Grundriss',
  model: 'Modell',
  boards: 'Moodboard',
  costs: 'Kalkulation',
} as const;
export type WorkspaceId = keyof typeof WORKSPACES;
const DEFAULT_LAYOUTS: Record<WorkspaceId, (api: DockviewApi) => void> = {
  project: (api) => {
    addPanel(api, 'data');
    addPanel(api, 'levels', { referencePanel: 'data', direction: 'right' });
    addPanel(api, 'client', { referencePanel: 'data', direction: 'below' });
    addPanel(api, 'tasks', { referencePanel: 'client', direction: 'below' });
    addPanel(api, 'appointments', { referencePanel: 'tasks', direction: 'within' });
    addPanel(api, 'files', { referencePanel: 'tasks', direction: 'within' });
    api.getPanel('tasks')?.api.setActive();
    addPanel(api, 'rooms', { referencePanel: 'levels', direction: 'below' });
    addPanel(api, 'history', { referencePanel: 'rooms', direction: 'below' });
    api.getPanel('levels')?.api.setSize({ width: Math.round(api.width * 0.45) });
    api.getPanel('data')?.api.setActive();
  },
  plan: (api) => {
    addPanel(api, 'plan');
    addPanel(api, 'elements', { referencePanel: 'plan', direction: 'right' });
    addPanel(api, 'rooms', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'underlays', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'levels', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'history', { referencePanel: 'elements', direction: 'within' });
    api.getPanel('elements')?.api.setSize({ width: Math.round(Math.max(300, api.width * 0.27)) });
    api.getPanel('elements')?.api.setActive();
    api.getPanel('plan')?.api.setActive();
  },
  model: (api) => {
    addPanel(api, 'model');
    addPanel(api, 'elements', { referencePanel: 'model', direction: 'right' });
    addPanel(api, 'materials', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'library', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'light', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'photo', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'quantities', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'views', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'levels', { referencePanel: 'elements', direction: 'within' });
    addPanel(api, 'history', { referencePanel: 'elements', direction: 'within' });
    api.getPanel('elements')?.api.setSize({ width: Math.round(Math.max(300, api.width * 0.27)) });
    api.getPanel('elements')?.api.setActive();
    api.getPanel('model')?.api.setActive();
  },
  boards: (api) => {
    addPanel(api, 'board');
    addPanel(api, 'presentation', { referencePanel: 'board', direction: 'within' });
    addPanel(api, 'library', { referencePanel: 'board', direction: 'right' });
    addPanel(api, 'materials', { referencePanel: 'library', direction: 'within' });
    addPanel(api, 'history', { referencePanel: 'library', direction: 'within' });
    api.getPanel('library')?.api.setSize({ width: Math.round(Math.max(300, api.width * 0.27)) });
    api.getPanel('library')?.api.setActive();
    api.getPanel('board')?.api.setActive();
  },
  costs: (api) => {
    addPanel(api, 'costs');
    addPanel(api, 'purchasing', { referencePanel: 'costs', direction: 'within' });
    addPanel(api, 'review', { referencePanel: 'costs', direction: 'within' });
    addPanel(api, 'quotes', { referencePanel: 'costs', direction: 'right' });
    addPanel(api, 'products', { referencePanel: 'quotes', direction: 'within' });
    addPanel(api, 'cutting', { referencePanel: 'quotes', direction: 'within' });
    addPanel(api, 'quantities', { referencePanel: 'quotes', direction: 'within' });
    api.getPanel('quotes')?.api.setSize({ width: Math.round(Math.max(340, api.width * 0.36)) });
    api.getPanel('quotes')?.api.setActive();
    api.getPanel('costs')?.api.setActive();
  },
};

/** Panels der ersten Programmversion. Gespeicherte Anordnungen von dort nennen sie nicht. */
const FIRST_PANELS = ['data', 'levels', 'history'];

const key = (workspace: WorkspaceId) => `interior-studio.layout.${workspace}`;

type Position = { referencePanel: string; direction: 'right' | 'below' | 'within' };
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
        for (const [id, { home = 'project', assistant }] of Object.entries(PANELS))
          if (!assistant && home === workspace && !known.includes(id)) addPanel(api, id);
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
