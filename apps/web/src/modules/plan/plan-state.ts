import type { CameraState } from '@interior-studio/render';
import type { MeshSpot } from '@interior-studio/render/model';
import {
  planOfLevel,
  type Definition,
  type LevelPlan,
  type ProjectDocument,
  type Scale,
  type SectionCut,
  type UnderlayAdjustment,
  type Vec2,
} from '@interior-studio/core';
import { useSyncExternalStore } from 'react';
import { useOpenProject } from '@/modules/projects/project-context';
import { DEFAULT_OPTIONS, type Selection, type Tool, type ToolOptions } from './tools';

/** Was Zeichenfläche und Eigenschaften gemeinsam zeigen. Nichts davon gehört ins Projekt. */
export interface PlanState {
  levelId?: string;
  tool: Tool;
  options: ToolOptions;
  selection?: Selection;
  /** Maßstab der Beschriftung auf dem Bildschirm und Vorschlag für das PDF. */
  scale: Scale;
  /** Kamera des Modells. Ohne Angabe zeigt sie alles. */
  camera?: CameraState;
  /** Umsehen und Gehen statt Drehen um das Modell. */
  walking: boolean;
  cut?: SectionCut;
  /** Gewählte Stelle an der Form eines Körpers. Sie gilt nur für genau diesen Stand der Form. */
  spot?: { definition: Definition; spot: MeshSpot };
  /** Eine Vorlage wird ausgerichtet. Dafür braucht es zwei Punkte im Plan. */
  adjusting?: { id: string; kind: UnderlayAdjustment['kind']; points: Vec2[] };
}

let projectId: string | undefined;
let state: PlanState;
const listeners = new Set<() => void>();
const reset = (id: string) => {
  projectId = id;
  state = { tool: 'select', options: DEFAULT_OPTIONS, scale: 50, walking: false };
};

export function setPlan(changes: { [K in keyof PlanState]?: PlanState[K] | undefined }): void {
  state = Object.fromEntries(
    Object.entries({ ...state, ...changes }).filter(([, value]) => value !== undefined),
  ) as unknown as PlanState;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Ohne Wahl das Geschoss, das dem Erdboden am nächsten liegt. */
export function levelFor(document: ProjectDocument, chosen: string | undefined) {
  const levels = Object.values(document.entities.levels).sort((a, b) => b.elevation - a.elevation);
  const ground = [...levels].sort((a, b) => Math.abs(a.elevation) - Math.abs(b.elevation))[0];
  return { levels, level: levels.find(({ id }) => id === chosen) ?? ground };
}

/** Ausgewähltes, das es nach Rückgängig oder einem neuen Stand nicht mehr gibt, fällt weg. */
function existing(plan: LevelPlan | undefined, selection: Selection | undefined) {
  if (!plan || !selection) return undefined;
  const has = (id: string) =>
    selection.layer === 'walls'
      ? plan.walls.has(id)
      : selection.layer === 'rooms'
        ? plan.rooms.some(({ room }) => room.id === id)
        : selection.layer === 'furniture'
          ? plan.bodies.some(({ placement }) => placement.id === id)
          : plan[selection.layer].some((item) => item.id === id);
  const ids = selection.ids.filter(has);
  if (ids.length === 0) return undefined;
  return ids.length === selection.ids.length ? selection : { ...selection, ids };
}

export function usePlan() {
  const project = useOpenProject();
  const { document } = project;
  const current = useSyncExternalStore(subscribe, () => {
    if (projectId !== document.projectId) reset(document.projectId);
    return state;
  });
  const { levels, level } = levelFor(document, current.levelId);
  const plan = level && planOfLevel(document, level.id);
  const selection = existing(plan, current.selection);
  const { spot, adjusting } = current;
  const body =
    spot &&
    selection?.ids.length === 1 &&
    plan?.bodies.find(({ placement }) => placement.id === selection.ids[0]);
  return {
    ...project,
    ...current,
    levels,
    plan,
    selection,
    spot: body && body.definition === spot.definition ? spot : undefined,
    adjusting:
      project.session.editable &&
      adjusting &&
      document.entities.underlays[adjusting.id]?.levelId === level?.id
        ? adjusting
        : undefined,
  };
}
