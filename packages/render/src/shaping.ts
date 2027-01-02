import {
  boxMesh,
  circle,
  meshNormal,
  meshVolume,
  type Mesh,
  type Point3,
} from '@interior-studio/core';
import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import { axesOf, dot3, faceFrame, trianglesOf } from './mesh-triangles';

export type Operation = 'add' | 'subtract' | 'intersect';
/** Die Form geht nicht auf, zum Beispiel weil nichts übrig bleibt. */
export class ShapingError extends Error {
  override name = 'ShapingError';
}

/** Lädt das Rechenwerk. Im Browser kommt `url` vom Bündler, in Node liegt die Datei daneben. */
export async function loadShaper(url?: string): Promise<Shaper> {
  const wasm = await Module(url === undefined ? undefined : { locateFile: () => url });
  wasm.setup();
  return new Shaper(wasm);
}

/** Auf so viele Millimeter genau liegen Punkte aufeinander und Flächen in einer Ebene. */
const WELD = 0.001;
const FLAT = 0.02;

/** Formt Körper um. Jedes Ergebnis ist wieder ein geschlossener Körper. */
export class Shaper {
  constructor(private readonly wasm: ManifoldToplevel) {}

  /** Verknüpft zwei Körper im selben Raum. */
  combine(a: Mesh, b: Mesh | readonly Mesh[], operation: Operation): Mesh {
    const trash: Manifold[] = [];
    const keep = (manifold: Manifold) => {
      trash.push(manifold);
      return manifold;
    };
    try {
      const base = keep(this.solid(a));
      const tools = (Array.isArray(b) ? (b as Mesh[]) : [b as Mesh]).map((mesh) =>
        keep(this.solid(mesh)),
      );
      const tool = tools.reduce((all, next) => keep(all.add(next)));
      const result = keep(base[operation](tool));
      if (result.isEmpty() || result.volume() < 1)
        throw new ShapingError('Es bleibt nichts übrig.');
      const mesh = result.getMesh();
      const points: Point3[] = [];
      for (let i = 0; i < mesh.vertProperties.length; i += mesh.numProp)
        points.push([...mesh.vertProperties.subarray(i, i + 3)] as Point3);
      const merged = new Map<number, number>();
      mesh.mergeFromVert?.forEach((from, i) => merged.set(from, mesh.mergeToVert![i]!));
      const corners = [...mesh.triVerts].map((index) => merged.get(index) ?? index);
      return facesOf(points, corners);
    } finally {
      trash.forEach((manifold) => manifold.delete());
    }
  }

  /** Zieht eine Fläche heraus oder drückt sie mit negativem Abstand hinein. */
  pushPull(mesh: Mesh, face: number, distance: number): Mesh {
    const shape = mesh.faces[face];
    if (!shape || Math.abs(distance) < WELD) return mesh;
    return this.apply(
      mesh,
      face,
      shape.map((ring) => ring.map((index) => mesh.points[index]!)),
      distance,
    );
  }

  /**
   * Setzt auf eine Fläche ein Rechteck oder einen Kreis und zieht oder drückt nur ihn. `at` ist die
   * Mitte, gemessen von der Ecke links unten der Fläche, von außen gesehen.
   */
  feature(
    mesh: Mesh,
    face: number,
    shape: { kind: 'rectangle' | 'circle'; at: [number, number]; size: [number, number] },
    distance: number,
  ): Mesh {
    const { corner, right, up } = faceFrame(mesh, face);
    const [width, height] = shape.size;
    const outline =
      shape.kind === 'circle'
        ? circle(width)
        : [
            [-width / 2, -height / 2],
            [width / 2, -height / 2],
            [width / 2, height / 2],
            [-width / 2, height / 2],
          ];
    const ring = outline.map(([x, y]) =>
      corner.map(
        (value, axis) => value + right[axis]! * (x! + shape.at[0]) + up[axis]! * (y! + shape.at[1]),
      ),
    ) as Point3[];
    return this.apply(mesh, face, [ring], distance);
  }

  /** Verschiebt Ecken. Flächen, die dadurch nicht mehr eben sind, werden in Dreiecke zerlegt. */
  move(mesh: Mesh, corners: readonly number[], by: Point3): Mesh {
    const chosen = new Set(corners);
    const points = mesh.points.map((point, index) =>
      chosen.has(index) ? (point.map((value, axis) => value + by[axis]!) as Point3) : point,
    );
    const moved: Mesh = { points, faces: mesh.faces };
    if (meshVolume(moved) < 1) throw new ShapingError('Der Körper hätte keinen Inhalt mehr.');
    return facesOf(
      points,
      trianglesOf(moved).flatMap((triangle) => triangle.corners),
    );
  }

  private apply(mesh: Mesh, face: number, rings: Point3[][], distance: number): Mesh {
    const normal = meshNormal(mesh, mesh.faces[face]!);
    const [low, high] = [Math.min(0, distance), Math.max(0, distance)];
    const shift = (ring: Point3[], by: number) =>
      ring.map((point) => point.map((value, axis) => value + normal[axis]! * by) as Point3);
    const points = [low, high].flatMap((by) => rings.flatMap((ring) => shift(ring, by)));
    const count = points.length / 2;
    let start = 0;
    const indices = rings.map((ring) => ring.map(() => start++));
    const tool: Mesh = {
      points,
      faces: [
        indices.map((ring) => [...ring].reverse()),
        indices.map((ring) => ring.map((index) => index + count)),
        ...indices.flatMap((ring) =>
          ring.map((from, i) => {
            const to = ring[(i + 1) % ring.length]!;
            return [[from, to, to + count, from + count]];
          }),
        ),
      ],
    };
    return this.combine(mesh, tool, distance > 0 ? 'add' : 'subtract');
  }

  private solid(mesh: Mesh): Manifold {
    const input = new this.wasm.Mesh({
      numProp: 3,
      vertProperties: new Float32Array(mesh.points.flat()),
      triVerts: new Uint32Array(trianglesOf(mesh).flatMap(({ corners }) => corners)),
    });
    const manifold = new this.wasm.Manifold(input);
    if (manifold.status() === 'NoError') return manifold;
    manifold.delete();
    throw new ShapingError('Der Körper ist nicht geschlossen.');
  }
}

/** Teile eines Möbels als eigene Körper, für das Abziehen von einem anderen. */
export const partMesh = (origin: Point3, size: Point3): Mesh => {
  const box = boxMesh(size);
  return {
    ...box,
    points: box.points.map((point) => point.map((value, i) => value + origin[i]!) as Point3),
  };
};

/** Fasst Dreiecke zu ebenen Flächen zusammen und lässt Punkte weg, die nur auf Kanten liegen. */
export function facesOf(raw: readonly Point3[], corners: readonly number[]): Mesh {
  // Gleiche Stellen bleiben getrennte Punkte: So darf sich ein Körper an einer Kante selbst berühren.
  const points = raw.map(
    (point) => point.map((value) => Math.round(value / WELD) * WELD) as Point3,
  );
  const triangles: [number, number, number][] = [];
  for (let i = 0; i < corners.length; i += 3)
    triangles.push([corners[i]!, corners[i + 1]!, corners[i + 2]!]);
  const owner = new Map<string, number>();
  triangles.forEach((triangle, number) =>
    triangle.forEach((from, i) => owner.set(`${from},${triangle[(i + 1) % 3]}`, number)),
  );
  const mesh: Mesh = { points, faces: triangles.map((triangle) => [triangle]) };
  const areas = mesh.faces.map((face) => meshNormal(mesh, face));
  const weight = triangles.map(([a, b, c]) => {
    const [p, q, r] = [points[a]!, points[b]!, points[c]!];
    const [u, v] = [q, r].map((at) => at.map((value, i) => value - p[i]!) as Point3);
    return Math.hypot(
      u![1] * v![2] - u![2] * v![1],
      u![2] * v![0] - u![0] * v![2],
      u![0] * v![1] - u![1] * v![0],
    );
  });
  // Große Dreiecke zuerst, sie kennen ihre Ebene am genauesten.
  const order = triangles.map((_, i) => i).sort((a, b) => weight[b]! - weight[a]!);
  const group = new Int32Array(triangles.length).fill(-1);
  const faces: number[][][] = [];
  for (const seed of order) {
    if (group[seed] !== -1) continue;
    const normal = areas[seed]!;
    const level = dot3(points[triangles[seed]![0]]!, normal);
    const members = [seed];
    group[seed] = seed;
    for (let at = 0; at < members.length; at += 1) {
      const triangle = triangles[members[at]!]!;
      triangle.forEach((from, i) => {
        const next = owner.get(`${triangle[(i + 1) % 3]},${from}`);
        if (next === undefined || group[next] !== -1) return;
        const flat = triangles[next]!.every(
          (index) => Math.abs(dot3(points[index]!, normal) - level) < FLAT,
        );
        const facing = dot3(areas[next]!, normal);
        // Splitter ohne Inhalt haben keine eigene Richtung und gehören zu dem, was daneben liegt.
        if (!flat || (facing < 0.9999 && weight[next]! > 1)) return;
        group[next] = seed;
        members.push(next);
      });
    }
    faces.push(
      ...ringsOf(
        points,
        members.map((i) => triangles[i]!),
        normal,
      ),
    );
  }
  return compact(dropCollinear({ points, faces }));
}

/** Der Rand zusammenhängender Dreiecke als Außenringe mit ihren Löchern. */
function ringsOf(points: readonly Point3[], triangles: number[][], normal: Point3): number[][][] {
  const inner = new Set(triangles.flatMap((t) => t.map((from, i) => `${from},${t[(i + 1) % 3]}`)));
  const next = new Map<number, number[]>();
  for (const triangle of triangles)
    triangle.forEach((from, i) => {
      const to = triangle[(i + 1) % 3]!;
      if (!inner.has(`${to},${from}`)) next.set(from, [...(next.get(from) ?? []), to]);
    });
  const { right, up } = axesOf(normal);
  const flat = (index: number): [number, number] => [
    dot3(points[index]!, right),
    dot3(points[index]!, up),
  ];
  const turn = (a: number, b: number, c: number) => {
    const [p, q, r] = [flat(a), flat(b), flat(c)];
    const [x1, y1, x2, y2] = [q[0] - p[0], q[1] - p[1], r[0] - q[0], r[1] - q[1]];
    return Math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2);
  };
  const rings: { ring: number[]; area: number }[] = [];
  for (const start of next.keys())
    while (next.get(start)!.length > 0) {
      const ring = [start];
      let here = next.get(start)!.pop()!;
      while (here !== start) {
        const ways = next.get(here)!;
        // Berühren sich zwei Ringe in einer Ecke, führt die schärfste Linkskurve nicht hinüber.
        const before = ring.at(-1)!;
        ways.sort((a, b) => turn(before, here, a) - turn(before, here, b));
        ring.push(here);
        here = ways.pop()!;
      }
      for (const loop of simple(ring)) rings.push({ ring: loop, area: areaOf(loop.map(flat)) });
    }
  const outers = rings.filter(({ area }) => area > 0);
  const holes = rings.filter(({ area }) => area <= 0);
  return outers.map(({ ring }) => [
    ring,
    ...holes
      .filter((hole) => {
        const home = outers
          .filter((outer) => holds(outer.ring.map(flat), hole.ring.map(flat)))
          .sort((a, b) => a.area - b.area)[0];
        return (home ?? outers[0])?.ring === ring;
      })
      .map((hole) => hole.ring),
  ]);
}

/** Trennt einen Ring überall dort, wo er durch eine Ecke ein zweites Mal läuft. */
function simple(ring: number[]): number[][] {
  const result: number[][] = [];
  const path: number[] = [];
  for (const index of ring) {
    const seen = path.indexOf(index);
    if (seen !== -1) result.push(path.splice(seen));
    path.push(index);
  }
  return [...result, path].filter((loop) => loop.length > 2);
}
const areaOf = (ring: [number, number][]) =>
  ring.reduce((sum, [x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length]!;
    return sum + (x * ny - nx * y) / 2;
  }, 0);
const holds = (outer: [number, number][], hole: [number, number][]) => {
  const [x, y] = hole.reduce(
    ([a, b], [c, d]) => [a + c / hole.length, b + d / hole.length],
    [0, 0],
  );
  return outer.reduce((inside, [x1, y1], i) => {
    const [x2, y2] = outer[(i + 1) % outer.length]!;
    return y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) ? !inside : inside;
  }, false);
};

/** Entfernt Punkte, die in allen ihren Ringen auf einer geraden Kante liegen. */
function dropCollinear({ points, faces }: Mesh): Mesh {
  const needed = new Set<number>();
  for (const ring of faces.flat())
    ring.forEach((index, i) => {
      const [before, after] = [ring.at(i - 1)!, ring[(i + 1) % ring.length]!];
      const [p, q, r] = [points[before]!, points[index]!, points[after]!];
      const line = r.map((value, axis) => value - p[axis]!) as Point3;
      const offset = q.map((value, axis) => value - p[axis]!) as Point3;
      const length = Math.hypot(...line);
      const along = dot3(offset, line) / length;
      const away = Math.sqrt(Math.max(0, dot3(offset, offset) - along * along));
      if (!(away < WELD * 2 && along > 0 && along < length)) needed.add(index);
    });
  const trimmed = faces.map((face) =>
    face.map((ring) => ring.filter((index) => needed.has(index))).filter((ring) => ring.length > 2),
  );
  return { points, faces: trimmed.filter((face) => face.length > 0) };
}

function compact({ points, faces }: Mesh): Mesh {
  const used = [...new Set(faces.flat(2))];
  const index = new Map(used.map((old, i) => [old, i]));
  return {
    points: used.map((old) => points[old]!),
    faces: faces.map((face) => face.map((ring) => ring.map((old) => index.get(old)!))),
  };
}
