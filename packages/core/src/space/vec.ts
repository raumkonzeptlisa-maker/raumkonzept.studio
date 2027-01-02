/** Punkt oder Richtung im Grundriss, Millimeter, x nach rechts, y nach hinten (im Plan oben). */
export type Vec2 = [number, number];

/** Näher liegende Punkte gelten als derselbe. */
export const SAME_POINT = 0.05;

export const plus = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const minus = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const times = (a: Vec2, factor: number): Vec2 => [a[0] * factor, a[1] * factor];
export const dot = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
export const cross = (a: Vec2, b: Vec2): number => a[0] * b[1] - a[1] * b[0];
export const length = (a: Vec2): number => Math.hypot(a[0], a[1]);
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const samePoint = (a: Vec2, b: Vec2): boolean => distance(a, b) < SAME_POINT;
export const between = (a: Vec2, b: Vec2, t: number): Vec2 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
export function unit(a: Vec2): Vec2 {
  const size = length(a);
  return size === 0 ? [0, 0] : [a[0] / size, a[1] / size];
}
/** Um 90° gegen den Uhrzeigersinn gedreht: die linke Seite in Laufrichtung. */
export const leftOf = (a: Vec2): Vec2 => [-a[1], a[0]];

/** Schnittpunkt zweier Geraden, `undefined` bei (fast) gleicher Richtung. */
export function lineIntersection(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | undefined {
  const size = cross(d, e);
  if (Math.abs(size) < 1e-9 * length(d) * length(e)) return undefined;
  return plus(p, times(d, cross(minus(q, p), e) / size));
}

/** Lotfußpunkt als Anteil der Strecke, 0 am Anfang, 1 am Ende. */
export function projection(point: Vec2, a: Vec2, b: Vec2): number {
  const direction = minus(b, a);
  const size = dot(direction, direction);
  return size === 0 ? 0 : dot(minus(point, a), direction) / size;
}

export function distanceToSegment(point: Vec2, a: Vec2, b: Vec2): number {
  const t = Math.min(1, Math.max(0, projection(point, a, b)));
  return distance(point, between(a, b, t));
}

/** Positiv gegen den Uhrzeigersinn. */
export function signedArea(polygon: readonly Vec2[]): number {
  const origin = polygon[0];
  if (!origin) return 0;
  let sum = 0;
  // Bezogen auf die erste Ecke, damit große Koordinaten keine Stellen kosten.
  for (let i = 1; i + 1 < polygon.length; i++)
    sum += cross(minus(polygon[i]!, origin), minus(polygon[i + 1]!, origin));
  return sum / 2;
}

export function contains(polygon: readonly Vec2[], [x, y]: Vec2): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i]!;
    const [bx, by] = polygon[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** Wahr, wenn sich zwei nicht benachbarte Kanten schneiden. */
export function crossesItself(polygon: readonly Vec2[]): boolean {
  const count = polygon.length;
  const side = (a: Vec2, b: Vec2, c: Vec2) => {
    const value = cross(minus(b, a), minus(c, a)) / Math.max(1, distance(a, b));
    return Math.abs(value) < 1e-6 ? 0 : Math.sign(value);
  };
  for (let i = 0; i < count; i++) {
    const [a, b] = [polygon[i]!, polygon[(i + 1) % count]!];
    for (let j = i + 2; j < count; j++) {
      if (i === 0 && j === count - 1) continue;
      const [c, d] = [polygon[j]!, polygon[(j + 1) % count]!];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
  }
  return false;
}

/** Der Teil des Vielecks mit `dot(Punkt − origin, normal) ≥ 0`. */
export function clip(polygon: readonly Vec2[], origin: Vec2, normal: Vec2): Vec2[] {
  const result: Vec2[] = [];
  polygon.forEach((point, index) => {
    const previous = polygon.at(index - 1)!;
    const here = dot(minus(point, origin), normal);
    const before = dot(minus(previous, origin), normal);
    if (here >= 0 !== before >= 0) result.push(between(previous, point, before / (before - here)));
    if (here >= 0) result.push(point);
  });
  return result;
}
