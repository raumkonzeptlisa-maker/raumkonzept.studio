import type { Opening, Wall } from '../document/schema';
import type { LevelPlan } from './plan';
import {
  cross,
  distance,
  dot,
  leftOf,
  lineIntersection,
  minus,
  plus,
  samePoint,
  times,
  unit,
  type Vec2,
} from './vec';

export type WallDraft = Pick<Wall, 'start' | 'end' | 'thickness'>;
/** Wo die gezeichnete Linie in der Wand liegt, in Laufrichtung gesehen. */
export type WallReference = 'axis' | 'left' | 'right';

/** Macht aus einem Linienzug Wände. Liegt er auf einer Wandseite, rückt die Achse nach außen. */
export function wallsFromPath(
  path: readonly Vec2[],
  thickness: number,
  reference: WallReference,
): WallDraft[] {
  const points = path.filter((point, i) => i === 0 || !samePoint(point, path[i - 1]!));
  const closed = points.length > 3 && samePoint(points[0]!, points.at(-1)!);
  const shift = reference === 'axis' ? 0 : thickness * (reference === 'left' ? -0.5 : 0.5);
  const lines = points.slice(1).map((end, i) => {
    const start = points[i]!;
    const direction = unit(minus(end, start));
    const offset = times(leftOf(direction), shift);
    return { start: plus(start, offset), end: plus(end, offset), direction };
  });
  const joint = (before: (typeof lines)[number], after: (typeof lines)[number]): Vec2 =>
    lineIntersection(before.end, before.direction, after.start, after.direction) ?? after.start;
  const corners = lines.map((line, i) => {
    const before = i > 0 ? lines[i - 1] : closed ? lines.at(-1) : undefined;
    return before ? joint(before, line) : line.start;
  });
  return lines.map((line, i) => ({
    start: corners[i]!,
    end: corners[i + 1] ?? (closed ? corners[0]! : line.end),
    thickness,
  }));
}

/**
 * Wände um einen rechteckigen Raum mit diesen lichten Ecken. Wo schon eine Wand mit ihrer Seite am
 * Raum liegt, wird sie mitbenutzt, und die neuen Wände schließen an sie an.
 */
export function wallsAroundRoom(
  plan: LevelPlan | undefined,
  a: Vec2,
  b: Vec2,
  thickness: number,
): WallDraft[] {
  const [min, max]: [Vec2, Vec2] = [
    [Math.min(a[0], b[0]), Math.min(a[1], b[1])],
    [Math.max(a[0], b[0]), Math.max(a[1], b[1])],
  ];
  const corners: Vec2[] = [min, [max[0], min[1]], max, [min[0], max[1]]];
  const sides = corners.map((start, i) => {
    const end = corners[(i + 1) % 4]!;
    const direction = unit(minus(end, start));
    const outward = times(leftOf(direction), -1);
    const size = distance(start, end);
    const covered: [number, number][] = [];
    let used = thickness;
    for (const { wall } of plan?.walls.values() ?? []) {
      const own = unit(minus(wall.end, wall.start));
      if (Math.abs(cross(own, direction)) > 1e-6) continue;
      const away = dot(minus(wall.start, start), outward);
      if (Math.abs(away - wall.thickness / 2) > 0.5) continue;
      const along = [wall.start, wall.end].map((point) => dot(minus(point, start), direction));
      const range: [number, number] = [Math.min(...along), Math.max(...along)];
      if (range[1] < 1 || range[0] > size - 1) continue;
      covered.push(range);
      used = wall.thickness;
    }
    return { axis: plus(start, times(outward, used / 2)), direction, used, covered, start };
  });
  return sides.flatMap(({ axis, direction, used, covered, start }, i) => {
    const [before, after] = [sides[(i + 3) % 4]!, sides[(i + 1) % 4]!];
    const from = lineIntersection(axis, direction, before.axis, before.direction)!;
    const to = lineIntersection(axis, direction, after.axis, after.direction)!;
    const along = (point: Vec2) => dot(minus(point, start), direction);
    let open: [number, number][] = [[along(from), along(to)]];
    for (const [low, high] of covered)
      open = open.flatMap(([x, y]): [number, number][] => [
        [x, Math.min(y, low)],
        [Math.max(x, high), y],
      ]);
    return open
      .filter(([x, y]) => y - x > Math.max(used, thickness) / 2 + 1)
      .map(([x, y]) => ({
        start: plus(axis, times(direction, x)),
        end: plus(axis, times(direction, y)),
        thickness: used,
      }));
  });
}

/**
 * Der freie Abschnitt einer Wand um diese Stelle: zwischen Ecken, anstoßenden Wänden und anderen
 * Öffnungen. Nur dort passt eine neue hin.
 */
export function freeStretch(
  plan: LevelPlan,
  wallId: string,
  along: number,
  except?: string,
): [number, number] | undefined {
  const shape = plan.walls.get(wallId);
  if (!shape) return undefined;
  const { wall, length: size } = shape;
  const direction = unit(minus(wall.end, wall.start));
  let [low, high] = [0, size];
  const block = (from: number, to: number) => {
    const middle = (from + to) / 2;
    // An den Enden ist klar, von welcher Seite die Ecke stört, auch bei einem Klick genau darauf.
    const before = middle < 1 || (middle <= size - 1 && middle <= along);
    if (before) low = Math.max(low, to);
    else high = Math.min(high, from);
  };
  for (const { wall: other } of plan.walls.values()) {
    if (other.id === wallId) continue;
    for (const point of [other.start, other.end]) {
      const at = dot(minus(point, wall.start), direction);
      const away = Math.abs(cross(direction, minus(point, wall.start)));
      if (away > wall.thickness / 2 + 0.05 || at < -0.05 || at > size + 0.05) continue;
      const slant = Math.abs(cross(direction, unit(minus(other.end, other.start))));
      const reach = slant < 1e-3 ? 0 : other.thickness / 2 / slant;
      block(at - reach, at + reach);
    }
  }
  for (const opening of plan.openings) {
    if (opening.wallId === wallId && opening.id !== except)
      block(opening.offset, opening.offset + opening.width);
  }
  return high > low ? [low, high] : undefined;
}

/**
 * Rückt eine Öffnung in den freien Abschnitt. Ihr Abstand zur Ecke ist ein Vielfaches von `step`. Ist
 * sie zu breit, gibt es keinen Platz.
 */
export function fitOpening(
  plan: LevelPlan,
  wallId: string,
  center: number,
  width: Opening['width'],
  { except, step = 1 }: { except?: string; step?: number } = {},
): number | undefined {
  const stretch = freeStretch(plan, wallId, center, except);
  if (!stretch || stretch[1] - stretch[0] < width) return undefined;
  const [low, high] = stretch;
  const distance = Math.max(0, Math.round((center - width / 2 - low) / step) * step);
  return Math.min(high - width, low + distance);
}
