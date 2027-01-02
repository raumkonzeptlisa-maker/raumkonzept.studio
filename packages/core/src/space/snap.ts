import type { DimensionPoint } from '../document/schema';
import type { LevelPlan } from './plan';
import { wallPoint } from './plan';
import {
  between,
  distance,
  lineIntersection,
  minus,
  plus,
  projection,
  times,
  type Vec2,
} from './vec';

export type SnapKind =
  /** Ende einer Wandachse */
  | 'end'
  /** sichtbare Ecke einer Wand oder Kante einer Öffnung */
  | 'corner'
  /** Mitte einer Wandachse */
  | 'middle'
  /** Achse, Lot auf die Achse */
  | 'perpendicular'
  | 'axis'
  /** sichtbare Wandseite */
  | 'face'
  /** Punkt oder Linie einer Vorlage zum Nachzeichnen */
  | 'underlay'
  /** waagerecht oder senkrecht zu einem anderen Punkt */
  | 'aligned'
  | 'grid';
export interface Snap {
  point: Vec2;
  kind: SnapKind;
  /** Der Punkt, zu dem ausgerichtet wird. */
  guide?: Vec2;
  anchor?: DimensionPoint['anchor'];
}
export interface SnapOptions {
  /** So nah muss der Zeiger sein, in Millimetern im Plan. */
  reach: number;
  /** Zuletzt gesetzter Punkt: für Lot und Ausrichtung. */
  from?: Vec2 | undefined;
  /** Weitere Punkte des begonnenen Zugs. */
  own?: readonly Vec2[] | undefined;
  /** `axes` beim Zeichnen von Wänden, `faces` für lichte Maße. */
  target: 'axes' | 'faces';
  /** Rasterweite, 0 ohne Raster. */
  grid: number;
  /** Linien von Vorlagen in der Nähe des Zeigers. */
  underlay?: readonly (readonly [Vec2, Vec2])[] | undefined;
}

/** Findet den Punkt, den jemand vermutlich meint. Genaue Punkte gehen vor Linien, Linien vor Raster. */
export function snap(plan: LevelPlan | undefined, pointer: Vec2, options: SnapOptions): Snap {
  const { reach, from, own = [], target, grid } = options;
  const points: Snap[] = own.map((point) => ({ point, kind: 'end' }));
  const lines: { a: Vec2; b: Vec2; kind: 'axis' | 'face' | 'underlay' }[] = [];
  for (const { wall, corners } of plan?.walls.values() ?? []) {
    if (target === 'axes') {
      points.push(
        { point: wall.start, kind: 'end' },
        { point: wall.end, kind: 'end' },
        { point: between(wall.start, wall.end, 0.5), kind: 'middle' },
      );
      lines.push({ a: wall.start, b: wall.end, kind: 'axis' });
    } else if (corners) {
      for (const side of ['left', 'right'] as const) {
        for (const end of ['start', 'end'] as const)
          points.push({
            point: corners[end][side],
            kind: 'corner',
            anchor: { wallId: wall.id, end, side },
          });
        lines.push({ a: corners.start[side], b: corners.end[side], kind: 'face' });
      }
    }
  }
  if (target === 'faces') {
    for (const { id, wallId, offset, width } of plan?.openings ?? []) {
      const wall = plan?.walls.get(wallId)?.wall;
      if (!wall) continue;
      for (const side of ['left', 'right'] as const) {
        for (const edge of ['start', 'end'] as const)
          points.push({
            point: wallPoint(wall, edge === 'start' ? offset : offset + width, side),
            kind: 'corner',
            anchor: { openingId: id, edge, side },
          });
      }
    }
  }

  // Der eigene Plan geht vor: Seine Punkte tragen Anker für Maße.
  const traced = (options.underlay ?? []).flatMap(([a, b]): Snap[] => [
    { point: a, kind: 'underlay' },
    { point: b, kind: 'underlay' },
  ]);
  for (const [a, b] of options.underlay ?? []) lines.push({ a, b, kind: 'underlay' });

  const nearest = (list: Snap[], within = reach): Snap | undefined =>
    list
      .filter(({ point }) => distance(point, pointer) <= within)
      .sort((a, b) => distance(a.point, pointer) - distance(b.point, pointer))[0];
  const exact = nearest(points) ?? nearest(traced);
  if (exact) return exact;

  const near = lines.filter(({ a, b }) => {
    const at = projection(pointer, a, b);
    return at >= 0 && at <= 1 && distance(between(a, b, at), pointer) <= reach;
  });
  const guides = [...(from ? [from] : []), ...own, ...points.map(({ point }) => point)];
  /** Waagerechte und senkrechte Fluchten durch vorhandene Punkte, die zum letzten zuerst. */
  const aligned = [0, 1].map((axis) => {
    const level = axis === 0 ? 1 : 0;
    const off = (point: Vec2) => Math.abs(point[level]! - pointer[level]!);
    if (from && off(from) <= reach) return { guide: from, axis };
    const guide = guides
      .filter((point) => off(point) <= reach / 2)
      .sort((a, b) => off(a) - off(b))[0];
    return guide && { guide, axis };
  });
  const [flat, steep] = aligned;

  const crossings: Snap[] = [];
  near.forEach(({ a, b, kind }, index) => {
    const direction = minus(b, a);
    if (from) {
      const foot = between(a, b, projection(from, a, b));
      crossings.push({ point: foot, kind: 'perpendicular', guide: from });
    }
    for (const hit of aligned) {
      const ray: Vec2 = hit?.axis === 0 ? [1, 0] : [0, 1];
      const point = hit && lineIntersection(a, direction, hit.guide, ray);
      if (point) crossings.push({ point, kind, guide: hit.guide });
    }
    for (const other of near.slice(index + 1)) {
      const point = lineIntersection(a, direction, other.a, minus(other.b, other.a));
      if (point) crossings.push({ point, kind });
    }
  });
  const crossing = nearest(crossings);
  if (crossing) return crossing;
  const line = nearest(
    near.map(({ a, b, kind }) => ({ point: between(a, b, projection(pointer, a, b)), kind })),
  );
  if (line) return line;

  const onGrid = (value: number) => (grid > 0 ? Math.round(value / grid) * grid : value);
  if (flat && steep)
    return { point: [steep.guide[0], flat.guide[1]], kind: 'aligned', guide: flat.guide };
  if (flat)
    return { point: [onGrid(pointer[0]), flat.guide[1]], kind: 'aligned', guide: flat.guide };
  if (steep)
    return { point: [steep.guide[0], onGrid(pointer[1])], kind: 'aligned', guide: steep.guide };
  return { point: [onGrid(pointer[0]), onGrid(pointer[1])], kind: 'grid' };
}

/** Der Punkt in genau dieser Entfernung, in der Richtung, die der Zeiger zeigt. */
export function atDistance(from: Vec2, towards: Vec2, size: number): Vec2 {
  const away = distance(from, towards);
  return away === 0
    ? [from[0] + size, from[1]]
    : plus(from, times(minus(towards, from), size / away));
}
