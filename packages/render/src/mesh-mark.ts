import { meshNormal, type Mesh, type Point3 } from '@interior-studio/core';
import {
  BufferGeometry,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh as ThreeMesh,
  MeshBasicMaterial,
  SphereGeometry,
  type Material,
} from 'three';
import { toScene } from './camera';
import { axesOf, dot3, trianglesOf } from './mesh-triangles';

/** Eine Stelle am Körper: Fläche nach Nummer, Kante und Ecke nach ihren Punkten. */
export type MeshSpot =
  | { kind: 'face'; face: number }
  | { kind: 'edge'; ends: [number, number] }
  | { kind: 'corner'; corner: number };

export const cornersOf = (mesh: Mesh, spot: MeshSpot): number[] =>
  spot.kind === 'face'
    ? [...new Set(mesh.faces[spot.face]?.flat())]
    : spot.kind === 'edge'
      ? spot.ends
      : [spot.corner];

/** Hebt eine Stelle hervor, auch wenn etwas davor steht. */
export function markOf(mesh: Mesh, spot: MeshSpot, place: (point: Point3) => Point3): Group {
  const group = new Group();
  const color = '#f59e0b';
  const at = (index: number) => toScene(place(mesh.points[index]!));
  const common = { color, depthTest: false, transparent: true } as const;
  if (spot.kind === 'face') {
    const triangles = trianglesOf(mesh).filter(({ face }) => face === spot.face);
    const geometry = new BufferGeometry().setFromPoints(
      triangles.flatMap(({ corners }) => corners.map(at)),
    );
    group.add(
      new ThreeMesh(
        geometry,
        new MeshBasicMaterial({ ...common, opacity: 0.45, side: DoubleSide }),
      ),
    );
  }
  const lines =
    spot.kind === 'face'
      ? mesh.faces[spot.face]!.flatMap((ring) =>
          ring.flatMap((from, i) => [at(from), at(ring[(i + 1) % ring.length]!)]),
        )
      : spot.kind === 'edge'
        ? spot.ends.map(at)
        : [];
  if (lines.length > 0)
    group.add(
      new LineSegments(new BufferGeometry().setFromPoints(lines), new LineBasicMaterial(common)),
    );
  if (spot.kind !== 'face')
    for (const index of cornersOf(mesh, spot)) {
      const ball = new ThreeMesh(new SphereGeometry(0.02), new MeshBasicMaterial(common));
      ball.position.copy(at(index));
      group.add(ball);
    }
  group.children.forEach((child) => (child.renderOrder = 10));
  return group;
}

export function disposeMark(group: Group): void {
  group.children.forEach((child) => {
    if (!(child instanceof ThreeMesh || child instanceof LineSegments)) return;
    child.geometry.dispose();
    (child.material as Material).dispose();
  });
}

/** Die Fläche unter einem Punkt auf der Oberfläche. */
export function faceAt(mesh: Mesh, point: Point3): number | undefined {
  let best: { face: number; away: number } | undefined;
  mesh.faces.forEach((rings, face) => {
    const normal = meshNormal(mesh, rings);
    const away = Math.abs(dot3(point, normal) - dot3(mesh.points[rings[0]![0]!]!, normal));
    if (away > 1 || away >= (best?.away ?? Infinity)) return;
    const { right, up } = axesOf(normal);
    const [x, y] = [dot3(point, right), dot3(point, up)];
    let inside = false;
    for (const ring of rings)
      ring.forEach((from, i) => {
        const [a, b] = [mesh.points[from]!, mesh.points[ring[(i + 1) % ring.length]!]!];
        const [x1, y1, x2, y2] = [dot3(a, right), dot3(a, up), dot3(b, right), dot3(b, up)];
        if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) inside = !inside;
      });
    if (inside) best = { face, away };
  });
  return best?.face;
}
