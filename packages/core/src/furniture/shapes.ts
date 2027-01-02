import type { Point3 } from '../document/schema';
import { boxMesh, circle, prismMesh, type Mesh } from '../space/mesh';
import type { Part } from './parts';

/** Stücke je Viertelkreis. Mit weniger als 30 Grad dazwischen erscheint die Fläche rund. */
const STEPS = 4;
const QUARTER = Math.PI / 2;

/** Oval als Vieleck, das genau in Breite und Tiefe passt. */
export const ellipse = (width: number, depth: number): [number, number][] =>
  circle(1, [0.5, 0.5], 24).map(([x, y]) => [x * width, y * depth]);

/** Die Form eines runden Teils ab seiner Ecke links vorn unten. Bei Quadern nichts. */
export function shapeOf({
  shape,
  size,
  radius = 0,
}: Pick<Part, 'shape' | 'size' | 'radius'>): Mesh | undefined {
  if (shape === 'cylinder') return prismMesh(ellipse(size[0], size[1]), size[2]);
  return shape === 'rounded' ? roundedMesh(size, radius) : undefined;
}

/** Quader mit runden Kanten. Oben und unten ist die Rundung kleiner, damit eine Fläche bleibt. */
function roundedMesh([width, depth, height]: Point3, wanted: number): Mesh {
  const radius = Math.min(wanted, 0.49 * width, 0.49 * depth);
  const edge = Math.min(0.8 * radius, 0.49 * height);
  if (edge < 0.1) return boxMesh([width, depth, height]);
  const ring = (inset: number, z: number): Point3[] =>
    (
      [
        [width - radius, radius, -1],
        [width - radius, depth - radius, 0],
        [radius, depth - radius, 1],
        [radius, radius, 2],
      ] as const
    ).flatMap(([x, y, turn]) =>
      Array.from({ length: STEPS + 1 }, (_, i): Point3 => {
        const angle = (turn + i / STEPS) * QUARTER;
        const reach = radius - inset;
        return [x + reach * Math.cos(angle), y + reach * Math.sin(angle), z];
      }),
    );
  const low = Array.from({ length: STEPS + 1 }, (_, i) => {
    const angle = (i / STEPS) * QUARTER;
    return [edge * (1 - Math.sin(angle)), edge * (1 - Math.cos(angle))] as const;
  });
  const rings = [
    ...low.map(([inset, z]) => ring(inset, z)),
    ...[...low].reverse().map(([inset, z]) => ring(inset, height - z)),
  ];
  const count = rings[0]!.length;
  const around = Array.from({ length: count }, (_, i) => i);
  return {
    points: rings.flat(),
    faces: [
      [[...around].reverse()],
      [around.map((i) => i + (rings.length - 1) * count)],
      ...rings.slice(1).flatMap((_, level) =>
        around.map((i) => {
          const [from, to] = [level * count + i, level * count + ((i + 1) % count)];
          return [[from, to, to + count, from + count]];
        }),
      ),
    ],
  };
}
