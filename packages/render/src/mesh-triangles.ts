import { meshNormal, type Mesh, type Point3 } from '@interior-studio/core';
import { ShapeUtils, Vector2 } from 'three';

/** Zwei Richtungen in der Fläche. Die erste ist waagerecht, von außen gesehen nach rechts. */
export function axesOf([x, y, z]: Point3): { right: Point3; up: Point3 } {
  const flat = Math.hypot(x, y);
  const right: Point3 = flat > 1e-6 ? [-y / flat, x / flat, 0] : [1, 0, 0];
  const up: Point3 = [
    y * right[2] - z * right[1],
    z * right[0] - x * right[2],
    x * right[1] - y * right[0],
  ];
  return { right, up };
}
export const dot3 = (a: Point3, b: Point3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Zerlegt Flächen in Dreiecke aus ihren eigenen Ecken. Die Reihenfolge zeigt nach außen. */
export function trianglesOf(mesh: Mesh): { corners: [number, number, number]; face: number }[] {
  return mesh.faces.flatMap((face, number) => {
    const normal = meshNormal(mesh, face);
    const { right, up } = axesOf(normal);
    const rings = face.map((ring) =>
      ring.map((index) => {
        const point = mesh.points[index]!;
        return new Vector2(dot3(point, right), dot3(point, up));
      }),
    );
    const indices = face.flat();
    const flat = rings.flat();
    return ShapeUtils.triangulateShape(rings[0]!, rings.slice(1)).map((corners) => {
      const [a, b, c] = corners.map((at) => flat[at]!) as [Vector2, Vector2, Vector2];
      const turned = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0;
      const order = turned ? [corners[0]!, corners[2]!, corners[1]!] : corners;
      return { corners: order.map((at) => indices[at]!) as [number, number, number], face: number };
    });
  });
}

/** Ecke links unten und Richtungen einer Fläche, dazu ihre Ausdehnung. */
export function faceFrame(mesh: Mesh, face: number) {
  const normal = meshNormal(mesh, mesh.faces[face]!);
  const { right, up } = axesOf(normal);
  const points = mesh.faces[face]!.flat().map((index) => mesh.points[index]!);
  const [us, vs] = [points.map((at) => dot3(at, right)), points.map((at) => dot3(at, up))];
  const [u, v] = [Math.min(...us), Math.min(...vs)];
  const depth = dot3(points[0]!, normal);
  const corner = [0, 1, 2].map(
    (axis) => right[axis]! * u + up[axis]! * v + normal[axis]! * depth,
  ) as Point3;
  return { corner, right, up, normal, size: [Math.max(...us) - u, Math.max(...vs) - v] as const };
}
