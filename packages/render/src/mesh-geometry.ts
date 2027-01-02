import {
  meshNormal,
  vec,
  type Mesh,
  type Point3,
  type SectionCut,
  type Vec2,
} from '@interior-studio/core';
import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';
import { METRE, toScene } from './camera';
import { axesOf, dot3, trianglesOf } from './mesh-triangles';

interface Corner {
  point: Point3;
  normal: Point3;
}
/** Flächen mit weniger als diesem Winkel dazwischen erscheinen als Rundung. */
const SMOOTH = Math.cos((30 * Math.PI) / 180);

/** Netz eines freien Körpers ab `origin`, auf Wunsch geschnitten mit geschlossener Schnittfläche. */
export function meshGeometry(
  mesh: Mesh,
  place: (point: Point3) => Point3,
  origin: Point3,
  cut?: SectionCut,
): BufferGeometry {
  const placed: Mesh = { points: mesh.points.map(place), faces: mesh.faces };
  const normals = placed.faces.map((face) => meshNormal(placed, face));
  const around = new Map<number, Set<number>>();
  placed.faces.forEach((face, number) => {
    for (const index of face.flat()) {
      const known = around.get(index);
      if (known) known.add(number);
      else around.set(index, new Set([number]));
    }
  });
  const normalAt = (index: number, face: number): Point3 => {
    const own = normals[face]!;
    const sum: Point3 = [0, 0, 0];
    for (const other of around.get(index)!)
      if (dot3(own, normals[other]!) > SMOOTH)
        normals[other]!.forEach((value, axis) => (sum[axis]! += value));
    const size = Math.hypot(...sum) || 1;
    return sum.map((value) => value / size) as Point3;
  };
  let triangles = trianglesOf(placed).map(({ corners, face }) => ({
    face: normals[face]!,
    corners: corners.map((index): Corner => ({
      point: placed.points[index]!,
      normal: normalAt(index, face),
    })),
  }));
  if (cut) triangles = cutTriangles(triangles, cut);

  const [positions, turned, uvs]: number[][] = [[], [], []];
  for (const { face, corners } of triangles) {
    const { right, up } = axesOf(face);
    for (const { point, normal } of corners) {
      const at = toScene(point.map((value, axis) => value - origin[axis]!) as Point3);
      positions!.push(at.x, at.y, at.z);
      turned!.push(normal[0], normal[2], -normal[1]);
      uvs!.push(dot3(point, right) * METRE, dot3(point, up) * METRE);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions!), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs!), 2));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(turned!), 3));
  return geometry;
}

interface Triangle {
  face: Point3;
  corners: Corner[];
}
const AXES = { x: 0, y: 1, z: 2 } as const;

function cutTriangles(triangles: Triangle[], { axis, at, keep }: SectionCut): Triangle[] {
  const a = AXES[axis];
  const sign = keep === 'low' ? -1 : 1;
  // Genau auf der Ebene gibt es keine Ecke: Sonst zerfiele der Rand der Schnittfläche.
  const height = ({ point }: Corner) => (point[a] - at) * sign || 1e-7;
  const edges: [Point3, Point3][] = [];
  const kept = triangles.flatMap(({ face, corners }): Triangle[] => {
    const inside = corners.map((corner) => height(corner) > 0);
    if (inside.every(Boolean)) return [{ face, corners }];
    if (!inside.some(Boolean)) return [];
    const ring: Corner[] = [];
    let [out, back]: (Point3 | undefined)[] = [];
    corners.forEach((corner, i) => {
      const next = corners[(i + 1) % 3]!;
      if (inside[i]) ring.push(corner);
      if (inside[i] === inside[(i + 1) % 3]) return;
      // Immer vom selben Ende gerechnet, damit Nachbarn genau dieselbe Stelle treffen.
      const [from, to] = inside[i] ? [corner, next] : [next, corner];
      const share = height(from) / (height(from) - height(to));
      const mix = (key: 'point' | 'normal') =>
        from[key].map((value, k) => value + (to[key][k]! - value) * share) as Point3;
      const point = mix('point');
      point[a] = at;
      ring.push({ point, normal: mix('normal') });
      if (inside[i]) out = point;
      else back = point;
    });
    if (out && back) edges.push([back, out]);
    return ring.slice(2).map((_, i) => ({ face, corners: [ring[0]!, ring[i + 1]!, ring[i + 2]!] }));
  });
  return [...kept, ...capOf(edges, a, sign)];
}

/** Schließt den Schnitt: aus Strecken werden Ringe, aus Ringen Flächen mit Löchern. */
function capOf(edges: [Point3, Point3][], axis: 0 | 1 | 2, sign: number): Triangle[] {
  const normal: Point3 = [0, 0, 0];
  normal[axis] = -sign;
  const { right, up } = axesOf(normal);
  const key = (point: Point3) => point.map((value) => Math.round(value * 1e3)).join();
  const next = new Map<string, [Point3, Point3][]>();
  for (const edge of edges) {
    if (key(edge[0]) === key(edge[1])) continue;
    const from = key(edge[0]);
    next.set(from, [...(next.get(from) ?? []), edge]);
  }
  const rings: { points: Point3[]; flat: Vec2[]; area: number }[] = [];
  for (const [start] of next) {
    for (;;) {
      const points: Point3[] = [];
      let here = start;
      for (let edge = next.get(here)?.pop(); edge; edge = next.get(here)?.pop()) {
        points.push(edge[0]);
        here = key(edge[1]);
        if (here === start) break;
      }
      if (points.length < 3) break;
      const flat = points.map((point): Vec2 => [dot3(point, right), dot3(point, up)]);
      rings.push({ points, flat, area: vec.signedArea(flat) });
    }
  }
  return rings
    .filter(({ area }) => area > 0)
    .flatMap((outer) => {
      const holes = rings.filter(
        ({ area, flat }) => area < 0 && vec.contains(outer.flat, flat[0]!),
      );
      const all = [outer, ...holes].flatMap(({ points }) => points);
      const shape = (ring: Vec2[]) => ring.map(([x, y]) => new Vector2(x, y));
      return ShapeUtils.triangulateShape(
        shape(outer.flat),
        holes.map(({ flat }) => shape(flat)),
      ).map((corners) => {
        const face = corners.map((i) => all[i]!);
        const flat = face.map((point): Vec2 => [dot3(point, right), dot3(point, up)]);
        if (vec.signedArea(flat) < 0) face.reverse();
        return { face: normal, corners: face.map((point) => ({ point, normal })) };
      });
    });
}
