import type { Point3 } from '../document/schema';

/**
 * Geschlossener Körper aus ebenen Flächen. Jede Fläche ist ein Außenring, dahinter stehen ihre
 * Löcher. Von außen gesehen laufen Außenringe gegen den Uhrzeigersinn, Löcher im Uhrzeigersinn.
 */
export interface Mesh {
  points: Point3[];
  faces: number[][][];
}

const minus = (a: Point3, b: Point3): Point3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Point3, b: Point3): Point3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Point3, b: Point3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Normale mal Flächeninhalt, Löcher sind abgezogen. */
function areaVector(points: readonly Point3[], face: readonly number[][]): Point3 {
  const sum: Point3 = [0, 0, 0];
  const origin = points[face[0]![0]!]!;
  for (const ring of face)
    ring.forEach((index, i) => {
      const a = minus(points[index]!, origin);
      const b = minus(points[ring[(i + 1) % ring.length]!]!, origin);
      cross(a, b).forEach((value, axis) => (sum[axis]! += value / 2));
    });
  return sum;
}

/** Richtung nach außen. Bei einer Fläche ohne Inhalt ist sie null. */
export function meshNormal({ points }: Mesh, face: readonly number[][]): Point3 {
  const vector = areaVector(points, face);
  const size = Math.hypot(...vector);
  return size > 1e-9 ? (vector.map((value) => value / size) as Point3) : [0, 0, 0];
}

/** Inhalt einer Fläche in Quadratmillimetern. */
export const meshArea = ({ points }: Mesh, face: readonly number[][]): number =>
  Math.hypot(...areaVector(points, face));

/** Rauminhalt in Kubikmillimetern. */
export const meshVolume = ({ points, faces }: Mesh): number =>
  faces.reduce((sum, face) => sum + dot(points[face[0]![0]!]!, areaVector(points, face)) / 3, 0);

/** Alle Kanten, jede einmal, mit den beiden Flächen daran. */
export function meshEdges({ faces }: Mesh): { ends: [number, number]; faces: number[] }[] {
  const edges = new Map<string, { ends: [number, number]; faces: number[] }>();
  faces.forEach((face, number) => {
    for (const ring of face)
      ring.forEach((from, i) => {
        const to = ring[(i + 1) % ring.length]!;
        const ends: [number, number] = from < to ? [from, to] : [to, from];
        const known = edges.get(ends.join());
        if (known) known.faces.push(number);
        else edges.set(ends.join(), { ends, faces: [number] });
      });
  });
  return [...edges.values()];
}

/** Warum das kein geschlossener Körper ist, sonst nichts. */
export function meshProblem(mesh: Mesh): string | undefined {
  const directed = new Set<string>();
  for (const ring of mesh.faces.flat()) {
    if (new Set(ring).size !== ring.length) return 'Ein Ring berührt sich selbst.';
    for (const [i, from] of ring.entries()) {
      const to = ring[(i + 1) % ring.length]!;
      if (!mesh.points[from]) return 'Ein Eckpunkt fehlt.';
      const key = `${from},${to}`;
      if (directed.has(key)) return 'Eine Kante ist doppelt.';
      directed.add(key);
    }
  }
  for (const key of directed)
    if (!directed.has(key.split(',').reverse().join())) return 'Der Körper ist offen.';
  return meshVolume(mesh) > 1 ? undefined : 'Der Körper hat keinen Inhalt.';
}

/** Schiebt den Körper an den Ursprung. `offset` ist seine frühere kleinste Ecke. */
export function fitMesh({ points, faces }: Mesh): { mesh: Mesh; offset: Point3; size: Point3 } {
  const ends = ([0, 1, 2] as const).map((axis) =>
    points.reduce(
      ([low, high], point) => [Math.min(low, point[axis]), Math.max(high, point[axis])] as const,
      [Infinity, -Infinity] as readonly [number, number],
    ),
  );
  const offset = ends.map(([low]) => low) as Point3;
  const size = ends.map(([low, high]) => round(high - low)) as Point3;
  return {
    mesh: { points: points.map((at) => minus(at, offset).map(round) as Point3), faces },
    offset,
    size,
  };
}
const round = (value: number): number => Math.round(value * 1e4) / 1e4;

/** Senkrechter Körper über einem Umriss, der gegen den Uhrzeigersinn läuft. */
export function prismMesh(outline: readonly (readonly [number, number])[], height: number): Mesh {
  const count = outline.length;
  const ring = Array.from({ length: count }, (_, i) => i);
  return {
    points: [0, height].flatMap((z) => outline.map(([x, y]): Point3 => [x, y, z])),
    faces: [
      [[...ring].reverse()],
      [ring.map((i) => i + count)],
      ...ring.map((i) => [[i, (i + 1) % count, ((i + 1) % count) + count, i + count]]),
    ],
  };
}
export const boxMesh = ([width, depth, height]: readonly [number, number, number]): Mesh =>
  prismMesh(
    [
      [0, 0],
      [width, 0],
      [width, depth],
      [0, depth],
    ],
    height,
  );

const SEGMENTS = 48;
/** Kreis als Vieleck, das außen genau den Durchmesser hat. */
export const circle = (
  diameter: number,
  center: readonly [number, number] = [0, 0],
  segments = SEGMENTS,
) =>
  Array.from({ length: segments }, (_, i): [number, number] => {
    const angle = (2 * Math.PI * i) / segments;
    return [
      center[0] + (diameter / 2) * Math.cos(angle),
      center[1] + (diameter / 2) * Math.sin(angle),
    ];
  });
