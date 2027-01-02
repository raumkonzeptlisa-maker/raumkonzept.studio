import { vec, type Point3, type Solid, type Vec2 } from '@interior-studio/core';
import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';
import { METRE, toScene } from './camera';

/**
 * Geschlossene Oberfläche senkrechter Körper als ein Netz, gemessen ab `origin`. Nahe Zahlen halten
 * die 32 Bit der Grafikkarte auch weit weg vom Ursprung genau. Die Bildkoordinaten zählen in Metern,
 * damit ein Material überall gleich groß erscheint. Bei Platten läuft es entlang der langen Seite.
 */
export function geometryOf(solids: readonly Solid[], origin: Point3): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const corner = (
    [x, y]: Vec2,
    z: number,
    normal: [number, number, number],
    [u, v]: readonly [number, number],
  ) => {
    uvs.push(u * METRE, v * METRE);
    const point = toScene([x - origin[0], y - origin[1], z - origin[2]]);
    positions.push(point.x, point.y, point.z);
    normals.push(...normal);
  };
  for (const { polygon, holes = [], bottom, top, slot } of solids) {
    const lengths = polygon.map((point, i) =>
      vec.distance(point, polygon[(i + 1) % polygon.length]!),
    );
    const longest = Math.max(...lengths);
    const lying = slot !== undefined && longest > top - bottom;
    const first = lying ? lengths.indexOf(longest) : 0;
    const along = vec.unit(vec.minus(polygon[(first + 1) % polygon.length]!, polygon[first]!));
    const flatUv = (point: Vec2): [number, number] => {
      const [u, v] = [vec.dot(point, along), vec.dot(point, vec.leftOf(along))];
      return lying ? [v, u] : [u, v];
    };
    // Außen gegen den Uhrzeigersinn, Löcher im Uhrzeigersinn: Dann liegt das Feste immer links.
    const outer = vec.signedArea(polygon) < 0 ? [...polygon].reverse() : polygon;
    const inner = holes.map((hole) => (vec.signedArea(hole) > 0 ? [...hole].reverse() : hole));
    const rings = [outer, ...inner];
    const all = rings.flat();
    const flat = (ring: readonly Vec2[]) => ring.map(([x, y]) => new Vector2(x, y));
    for (const [a, b, c] of ShapeUtils.triangulateShape(flat(outer), inner.map(flat))) {
      const face = [all[a!]!, all[b!]!, all[c!]!];
      if (vec.signedArea(face) < 0) face.reverse();
      for (const point of face) corner(point, top, [0, 1, 0], flatUv(point));
      for (const point of face.reverse()) corner(point, bottom, [0, -1, 0], flatUv(point));
    }
    for (const ring of rings) {
      ring.forEach((from, i) => {
        const to = ring[(i + 1) % ring.length]!;
        if (vec.samePoint(from, to)) return;
        const [x, y] = vec.unit(vec.minus(to, from));
        const normal: [number, number, number] = [y, 0, x];
        const swap = lying && Math.abs(vec.dot([x, y], along)) > 0.5;
        const place = (point: Vec2, z: number) => {
          const u = vec.dot(point, [x, y]);
          corner(point, z, normal, swap ? [z, u] : [u, z]);
        };
        place(from, bottom);
        place(to, bottom);
        place(to, top);
        place(from, bottom);
        place(to, top);
        place(from, top);
      });
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  return geometry;
}
