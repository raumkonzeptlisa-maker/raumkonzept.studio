import type { PlanLayer, ProjectDocument } from '../document/schema';
import type { Shape } from '../drawing/drawing';
import { planOfLevel, regionAt } from './plan';
import { distanceToSegment, contains, type Vec2 } from './vec';

export interface Picked {
  layer: PlanLayer;
  id: string;
}

/**
 * Was an dieser Stelle liegt. Kleines geht vor Großem: Maß, Öffnung, Wand, Raum. Ausgeblendete und
 * gesperrte Ebenen lassen sich nicht anfassen.
 */
export function pick(
  document: ProjectDocument,
  levelId: string,
  shapes: readonly Shape[],
  point: Vec2,
  reach: number,
): Picked | undefined {
  const plan = planOfLevel(document, levelId);
  if (!plan) return undefined;
  const open = (layer: PlanLayer) => {
    const settings = document.settings.layers?.[layer];
    return !settings?.hidden && !settings?.locked;
  };
  for (const layer of ['dimensions', 'openings', 'lights', 'furniture', 'walls'] as const) {
    if (!open(layer)) continue;
    let best: { id: string; away: number } | undefined;
    for (const shape of shapes) {
      if (shape.layer !== layer || shape.id === undefined) continue;
      const away =
        shape.kind === 'line'
          ? distanceToSegment(point, shape.from, shape.to)
          : shape.kind === 'fill' && contains(shape.polygon, point)
            ? 0
            : Infinity;
      if (away <= reach && away < (best?.away ?? Infinity)) best = { id: shape.id, away };
    }
    // Zwischen den Kanten einer Öffnung liegt keine Linie nah genug, gemeint ist sie trotzdem.
    if (!best && layer === 'openings') {
      for (const { id, wallId, offset, width } of plan.openings) {
        const wall = plan.walls.get(wallId)?.wall;
        if (!wall) continue;
        const size = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
        const at = (along: number): Vec2 => [
          wall.start[0] + ((wall.end[0] - wall.start[0]) * along) / size,
          wall.start[1] + ((wall.end[1] - wall.start[1]) * along) / size,
        ];
        if (distanceToSegment(point, at(offset), at(offset + width)) <= wall.thickness / 2)
          best = { id, away: 0 };
      }
    }
    if (!best && layer === 'furniture') {
      // Das zuletzt Aufgestellte liegt oben.
      const hit = [...plan.bodies].reverse().find(({ footprint }) => contains(footprint, point));
      if (hit) best = { id: hit.placement.id, away: 0 };
    }
    if (best) return { layer, id: best.id };
  }
  if (!open('rooms')) return undefined;
  const region = regionAt(plan.regions, point);
  const found = region && plan.rooms.find((candidate) => candidate.region === region);
  return found && { layer: 'rooms', id: found.room.id };
}
