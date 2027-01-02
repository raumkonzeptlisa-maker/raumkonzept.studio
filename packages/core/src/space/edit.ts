import type { Wall } from '../document/schema';
import {
  between,
  distance,
  leftOf,
  lineIntersection,
  minus,
  plus,
  projection,
  SAME_POINT,
  samePoint,
  times,
  unit,
  type Vec2,
} from './vec';

export type Axis = Pick<Wall, 'start' | 'end'>;
type End = keyof Axis;
const ENDS: readonly End[] = ['start', 'end'];

/** Auf einen Tausendstel Millimeter, damit gerechnete Werte nicht als 3599,9999999 dastehen. */
export const rounded = ([x, y]: Vec2): Vec2 => [
  Math.round(x * 1000) / 1000,
  Math.round(y * 1000) / 1000,
];

/**
 * Verschiebt Ecken. Alle Wände, die dort enden, gehen mit. Wände, die unterwegs an einer bewegten
 * Wand anstoßen, bleiben angeschlossen. Liefert nur die geänderten Achsen.
 */
export function moveCorners(
  walls: readonly Wall[],
  moves: readonly { from: Vec2; to: Vec2 }[],
): Map<string, Axis> {
  const axes = new Map<string, Axis>(walls.map(({ id, start, end }) => [id, { start, end }]));
  const moved = new Set<string>();
  const changed = new Set<string>();
  let pending = moves;
  while (pending.length > 0) {
    const before = new Map<string, Axis>();
    for (const [id, axis] of [...axes]) {
      for (const end of ENDS) {
        if (moved.has(`${id}:${end}`)) continue;
        const move = pending.find(({ from }) => samePoint(from, axis[end]));
        if (!move) continue;
        if (!before.has(id)) before.set(id, axis);
        axes.set(id, { ...axes.get(id)!, [end]: rounded(move.to) });
        moved.add(`${id}:${end}`);
        changed.add(id);
      }
    }
    const following: { from: Vec2; to: Vec2 }[] = [];
    for (const [id, old] of before) {
      const now = axes.get(id)!;
      for (const [otherId, other] of axes) {
        if (otherId === id) continue;
        for (const end of ENDS) {
          const point = other[end];
          if (moved.has(`${otherId}:${end}`) || !liesWithin(point, old)) continue;
          if (following.some(({ from }) => samePoint(from, point))) continue;
          following.push({ from: point, to: attach(point, other, old, now) });
        }
      }
    }
    pending = following;
  }
  return new Map([...changed].map((id) => [id, axes.get(id)!]));
}

/** Auf der Achse, aber nicht an ihren Enden. */
function liesWithin(point: Vec2, { start, end }: Axis): boolean {
  const at = projection(point, start, end);
  return (
    at > 0 &&
    at < 1 &&
    distance(point, between(start, end, at)) < SAME_POINT &&
    !samePoint(point, start) &&
    !samePoint(point, end)
  );
}

/** Der Anschluss gleitet in Richtung der anstoßenden Wand, solange er die bewegte Wand trifft. */
function attach(point: Vec2, own: Axis, old: Axis, now: Axis): Vec2 {
  const hit = lineIntersection(
    own.start,
    minus(own.end, own.start),
    now.start,
    minus(now.end, now.start),
  );
  if (hit) {
    const at = projection(hit, now.start, now.end);
    if (at >= 0 && at <= 1) return hit;
  }
  return between(now.start, now.end, projection(point, old.start, old.end));
}

/**
 * Verschiebt eine Wand quer zu ihrer Achse, nach links positiv. Nachbarn behalten ihre Richtung
 * und werden länger oder kürzer.
 */
export function slideWall(walls: readonly Wall[], id: string, by: number): Map<string, Axis> {
  const wall = walls.find((candidate) => candidate.id === id);
  if (!wall || by === 0) return new Map();
  const direction = unit(minus(wall.end, wall.start));
  const shift = times(leftOf(direction), by);
  const moves = ENDS.map((end) => {
    const from = wall[end];
    const target = plus(from, shift);
    for (const other of walls) {
      if (other.id === id) continue;
      const meets = ENDS.some((e) => samePoint(other[e], from)) || liesWithin(from, other);
      if (!meets) continue;
      const hit = lineIntersection(other.start, minus(other.end, other.start), target, direction);
      // Bei sehr flachem Winkel würde der Schnittpunkt davonlaufen.
      if (hit && distance(hit, target) <= Math.abs(by) * 4) return { from, to: hit };
    }
    return { from, to: target };
  });
  return moveCorners(walls, moves);
}
