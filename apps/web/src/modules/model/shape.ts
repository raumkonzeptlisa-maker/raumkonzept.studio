import {
  boxMesh,
  meshArea,
  meshEdges,
  meshNormal,
  placeAt,
  type BodyPlan,
  type Definition,
  type Mesh,
  type Placement,
  type Point3,
} from '@interior-studio/core';
import type { Shaper } from '@interior-studio/render/shaping';
import { useSyncExternalStore } from 'react';
import { setPlan } from '@/modules/plan/plan-state';
import type { ProjectSession } from '@interior-studio/io';

/** Die Form eines Körpers, den man frei bearbeiten kann. */
export function meshOf(definition: Definition): Mesh | undefined {
  if (definition.kind === 'mesh') return definition;
  return definition.kind === 'box' ? boxMesh(definition.size) : undefined;
}

let shaper: Shaper | undefined;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
export const shaperNow = () => shaper;

/** Lädt das Rechenwerk beim ersten Gebrauch. Ohne Netz liegt es im Speicher der App. */
export function loadShaping(): Promise<void> {
  loading ??= (async () => {
    try {
      const { loadShaper } = await import('@interior-studio/render/shaping');
      shaper = await loadShaper();
      listeners.forEach((listener) => listener());
    } catch (error) {
      loading = undefined;
      throw error;
    }
  })();
  return loading;
}
export const useShaper = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, shaperNow);

/** Führt eine Umformung aus. Geht sie nicht auf, kommt der Grund zurück. */
export function tryShape(
  action: (shaper: Shaper) => Mesh,
): { mesh: Mesh } | { error: string } | undefined {
  if (!shaper) return undefined;
  try {
    return { mesh: action(shaper) };
  } catch (error) {
    if (error instanceof Error && error.name === 'ShapingError') return { error: error.message };
    throw error;
  }
}

/** Gegenstück zu `placeAt`: aus dem Geschoss zurück in die Maße des Körpers. */
export function intoBody(
  transform: Placement['transform'],
  size: Point3,
): (point: Point3) => Point3 {
  const [origin, right, back] = (
    [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
    ] as Point3[]
  ).map(placeAt(transform, size)) as [Point3, Point3, Point3];
  return (point) => {
    const [x, y, z] = point.map((value, axis) => value - origin[axis]!) as Point3;
    return [
      x * (right[0] - origin[0]) + y * (right[1] - origin[1]),
      x * (back[0] - origin[0]) + y * (back[1] - origin[1]),
      z,
    ];
  };
}

/** Ein anderer Körper in den Maßen von diesem, bei Möbeln jedes Teil für sich. */
export function toolsFrom(target: BodyPlan, other: BodyPlan): Mesh[] {
  const { definition, placement, parts } = other;
  const shape = meshOf(definition);
  const meshes = shape
    ? [shape]
    : (parts ?? []).map(({ origin, size }) => {
        const box = boxMesh(size);
        return {
          ...box,
          points: box.points.map((at) => at.map((value, i) => value + origin[i]!) as Point3),
        };
      });
  const place = placeAt(placement.transform, definition.size);
  const into = intoBody(target.placement.transform, target.definition.size);
  return meshes.map(({ points, faces }) => ({
    points: points.map((point) => into(place(point))),
    faces,
  }));
}

/** Sucht nach einer Umformung die Fläche, die an der Stelle der alten weitergeht. */
export function keepFace(
  session: ProjectSession,
  definitionId: string,
  mesh: Mesh,
  face: number,
  before: Definition,
): void {
  const old = meshOf(before)!;
  const normal = meshNormal(old, old.faces[face]!);
  const definition = session.getState().history.document.entities.definitions[definitionId]!;
  const level = (shape: Mesh, rings: number[][]) =>
    shape.points[rings[0]![0]!]!.reduce((sum, value, axis) => sum + value * normal[axis]!, 0);
  const wanted = meshArea(old, old.faces[face]!);
  const candidates = mesh.faces
    .map((rings, index) => ({
      index,
      facing: meshNormal(mesh, rings).reduce((sum, value, axis) => sum + value * normal[axis]!, 0),
      area: Math.abs(meshArea(mesh, rings) - wanted),
      level: level(mesh, rings),
    }))
    .filter(({ facing }) => facing > 0.999)
    .sort((a, b) => a.area - b.area || b.level - a.level);
  setPlan({
    spot: candidates[0] && { definition, spot: { kind: 'face', face: candidates[0].index } },
  });
}

const SIDES: [string, Point3][] = [
  ['Oben', [0, 0, 1]],
  ['Unten', [0, 0, -1]],
  ['Vorn', [0, -1, 0]],
  ['Hinten', [0, 1, 0]],
  ['Links', [-1, 0, 0]],
  ['Rechts', [1, 0, 0]],
];
const ROUND = Math.cos((30 * Math.PI) / 180);

export interface SpotNames {
  faces: { face: number; name: string }[];
  edges: { ends: [number, number]; name: string }[];
  corners: { corner: number; name: string }[];
}
/** Alle Stellen mit Namen. Die schmalen Streifen einer Rundung fehlen, sie gehören zusammen. */
export function spotsOf(mesh: Mesh): SpotNames {
  const normals = mesh.faces.map((rings) => meshNormal(mesh, rings));
  const sides = normals.map(
    (normal) =>
      SIDES.find(([, side]) =>
        side.every((value, i) => Math.abs(value - normal[i]!) < 1e-3),
      )?.[0] ?? 'Schräg',
  );
  const edges = meshEdges(mesh);
  const round = new Set<number>();
  const soft = edges.filter(({ faces: [a, b] }) => {
    const facing = normals[a!]!.reduce((sum, value, i) => sum + value * normals[b!]![i]!, 0);
    if (facing <= ROUND) return false;
    round.add(a!).add(b!);
    return true;
  });
  const hidden = new Set(soft);
  const numbered = (names: string[]) => {
    const count = new Map<string, number>();
    return names.map((name) => {
      const number = (count.get(name) ?? 0) + 1;
      count.set(name, number);
      return names.filter((other) => other === name).length > 1 ? `${name} ${number}` : name;
    });
  };
  const faces = sides.flatMap((_, face) => (round.has(face) ? [] : [face]));
  const sharp = edges.filter(
    (edge) => !hidden.has(edge) && !edge.faces.some((face) => round.has(face)),
  );
  const around = new Map<number, Set<number>>();
  for (const { ends, faces: both } of sharp)
    for (const end of ends) around.set(end, new Set([...(around.get(end) ?? []), ...both]));
  const join = (list: Iterable<number>) => [...list].map((face) => sides[face]!).join(' / ');
  const faceNames = numbered(faces.map((face) => sides[face]!));
  const edgeNames = numbered(sharp.map(({ faces: both }) => join(both)));
  const cornerNames = numbered([...around.values()].map(join));
  return {
    faces: faces.map((face, i) => ({ face, name: faceNames[i]! })),
    edges: sharp.map(({ ends }, i) => ({ ends, name: edgeNames[i]! })),
    corners: [...around.keys()].map((corner, i) => ({ corner, name: cornerNames[i]! })),
  };
}
