import type { Opening, Point3, SectionCut, Wall } from '../document/schema';
import { solidPieces } from '../drawing/drawing';
import type { Part } from '../furniture/parts';
import { ellipse, shapeOf } from '../furniture/shapes';
import type { Mesh } from './mesh';
import { footprintOf, placeAt, wallPoint, type BodyPlan, type LevelPlan } from './plan';
import { clip, cross, distance, minus, plus, signedArea, times, unit, type Vec2 } from './vec';

export type SolidKind = 'wall' | 'floor' | 'ceiling' | 'glass' | 'door' | 'body';
/** Senkrechter Körper über einer Grundfläche. Höhen zählen ab dem Fußboden des Geschosses. */
export interface Solid {
  kind: SolidKind;
  /** Wand, Öffnung, Raum oder aufgestellter Körper, zu dem er gehört. */
  id?: string;
  polygon: Vec2[];
  holes?: Vec2[][];
  bottom: number;
  top: number;
  /** Material aus dem Projekt. */
  materialId?: string;
  /** Platz am Möbel. Ohne Material folgt daraus eine neutrale Farbe. */
  slot?: string;
  /** Ein rundes Teil. Umriss und Höhen sind dann sein Quader, die Form liefert `formOf`. */
  form?: Pick<Part, 'shape' | 'size' | 'radius' | 'origin'> & {
    transform: BodyPlan['placement']['transform'];
    body: Point3;
  };
}

/** Die runde Form eines Teils im Geschoss, ungeschnitten. */
export function formOf({ form }: Solid): Mesh | undefined {
  const mesh = form && shapeOf(form);
  if (!mesh) return undefined;
  const place = placeAt(form.transform, form.body);
  const [x, y, z] = form.origin;
  return {
    faces: mesh.faces,
    points: mesh.points.map((at) => place([at[0] + x, at[1] + y, at[2] + z])),
  };
}

const FLOOR = 10;
const GLASS = 24;
const LEAF = 40;

/** Alle Körper eines Geschosses, auf Wunsch geschnitten. Die Schnittflächen sind geschlossen. */
export function solidsOf(
  plan: LevelPlan,
  cut?: SectionCut,
  { ceiling = false }: { ceiling?: boolean } = {},
): Solid[] {
  const solids = [
    ...(ceiling ? ceilingSolids(plan) : []),
    ...wallSolids(plan),
    ...floorSolids(plan),
    ...plan.bodies.flatMap(partSolids),
  ];
  return cut ? solids.flatMap((solid) => cutSolid(solid, cut)) : solids;
}

function wallSolids(plan: LevelPlan): Solid[] {
  const heights = [...plan.walls.values()].map(({ wall }) => wall.height ?? plan.level.height);
  const solids: Solid[] = plan.joints.map((polygon) => ({
    kind: 'wall',
    polygon,
    bottom: 0,
    top: Math.max(0, ...heights),
  }));
  for (const [id, { wall, pieces }] of plan.walls) {
    const top = wall.height ?? plan.level.height;
    const openings = plan.openings.filter(({ wallId }) => wallId === id);
    for (const polygon of solidPieces(pieces, wall, openings))
      solids.push({ kind: 'wall', id, polygon, bottom: 0, top, ...surface(wall.materialId) });
    for (const opening of openings) solids.push(...openingSolids(wall, pieces, opening, top));
  }
  return solids;
}

const surface = (materialId: string | undefined) =>
  materialId === undefined ? {} : { materialId };

/** Brüstung und Sturz, dazu Scheibe oder Türblatt. */
function openingSolids(
  wall: Wall,
  pieces: readonly Vec2[][],
  { id, kind, offset, width, height, sill }: Opening,
  top: number,
): Solid[] {
  const direction = unit(minus(wall.end, wall.start));
  const between = pieces
    .map((piece) =>
      clip(
        clip(piece, wallPoint(wall, offset), direction),
        wallPoint(wall, offset + width),
        times(direction, -1),
      ),
    )
    .filter((polygon) => polygon.length > 2 && Math.abs(signedArea(polygon)) > 1);
  const head = Math.min(top, sill + height);
  const solids = between.flatMap((polygon): Solid[] => {
    const part = (bottom: number, upper: number): Solid[] =>
      upper - bottom > 0.01
        ? [{ kind: 'wall', id: wall.id, polygon, bottom, top: upper, ...surface(wall.materialId) }]
        : [];
    return [...part(0, Math.min(sill, top)), ...part(head, top)];
  });
  if (kind === 'passage' || head - sill < 0.01) return solids;
  const thick = Math.min(kind === 'window' ? GLASS : LEAF, wall.thickness);
  const polygon = strip(wall, offset, offset + width, thick);
  return [
    ...solids,
    { kind: kind === 'window' ? 'glass' : 'door', id, polygon, bottom: sill, top: head },
  ];
}

/** Streifen um die Achse, gegen den Uhrzeigersinn. */
function strip(wall: Wall, from: number, to: number, thickness: number): Vec2[] {
  const thin = { ...wall, thickness };
  return [
    wallPoint(thin, from, 'right'),
    wallPoint(thin, to, 'right'),
    wallPoint(thin, to, 'left'),
    wallPoint(thin, from, 'left'),
  ];
}

/** Decken über den umschlossenen Flächen. Gezeigt werden sie nur, wenn man im Raum steht. */
const ceilingSolids = (plan: LevelPlan): Solid[] =>
  plan.regions.map(({ polygon, holes }) => ({
    kind: 'ceiling',
    polygon,
    ...(holes.length > 0 && { holes }),
    bottom: plan.level.height,
    top: plan.level.height + FLOOR,
  }));

function floorSolids(plan: LevelPlan): Solid[] {
  const roomOf = new Map(plan.rooms.map(({ room, region }) => [region, room]));
  const rooms = plan.regions.map((region): Solid => {
    const room = roomOf.get(region);
    return {
      kind: 'floor',
      ...(room && { id: room.id }),
      ...surface(room?.floorMaterialId),
      polygon: region.polygon,
      ...(region.holes.length > 0 && { holes: region.holes }),
      bottom: -FLOOR,
      top: 0,
    };
  });
  // Ohne diese Stücke wäre in jeder Tür ein Spalt im Boden.
  const thresholds = plan.openings.flatMap(({ wallId, offset, width, sill }): Solid[] => {
    const wall = plan.walls.get(wallId)?.wall;
    if (!wall || sill > 0) return [];
    const polygon = strip(wall, offset, offset + width, wall.thickness);
    return [{ kind: 'floor', polygon, bottom: -FLOOR, top: 0 }];
  });
  return [...rooms, ...thresholds];
}

/** Der Körper als Ganzes, für Kollisionen und wo Teile keine Rolle spielen. */
const wholeBody = ({ placement, definition, footprint }: BodyPlan): Solid => ({
  kind: 'body',
  id: placement.id,
  polygon: footprint,
  bottom: placement.transform.position[2],
  top: placement.transform.position[2] + definition.size[2],
});

/** Möbel aus ihren Teilen, andere Körper als Quader. Die freie Form zeichnet das Modell selbst. */
function partSolids(body: BodyPlan): Solid[] {
  const { placement, definition, parts } = body;
  const whole = wholeBody(body);
  if (definition.kind === 'box' || definition.kind === 'mesh')
    return [{ ...whole, ...surface(definition.materialId) }];
  if (definition.kind !== 'furniture' || !parts) return [whole];
  const { transform } = placement;
  const area = (origin: Point3, size: Point3) =>
    footprintOf(transform, definition.size, { origin, size });
  return parts.map(({ slot, origin, size, shape, radius, hole }) => {
    const bottom = whole.bottom + origin[2];
    return {
      ...whole,
      polygon: area(origin, size),
      ...(hole && {
        holes: [
          area(
            [origin[0] + hole.origin[0], origin[1] + hole.origin[1], 0],
            [hole.size[0], hole.size[1], 0],
          ),
        ],
      }),
      bottom,
      top: bottom + size[2],
      slot,
      ...surface(definition.materials?.[slot]),
      ...(shape && {
        form: {
          shape,
          size,
          origin,
          transform,
          body: definition.size,
          ...(radius !== undefined && { radius }),
        },
      }),
    };
  });
}

/** Konvexe Stücke eines Möbels. Um einen Ausschnitt herum sind es vier Streifen. */
function solidPartsOf(body: BodyPlan): Solid[] {
  const { placement, definition, parts } = body;
  const whole = wholeBody(body);
  if (!parts) return [whole];
  const place = placeAt(placement.transform, definition.size);
  return parts.flatMap(({ origin, size, shape, hole }): Solid[] => {
    const bottom = whole.bottom + origin[2];
    const at = (outline: Vec2[]): Solid => ({
      ...whole,
      polygon: outline.map(([x, y]): Vec2 => {
        const [px, py] = place([origin[0] + x, origin[1] + y, 0]);
        return [px, py];
      }),
      bottom,
      top: bottom + size[2],
    });
    const [width, depth] = size;
    if (shape === 'cylinder') return [at(ellipse(width, depth))];
    const strip = (x0: number, y0: number, x1: number, y1: number) =>
      at([
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ]);
    if (!hole) return [strip(0, 0, width, depth)];
    const [x, y] = hole.origin;
    const [right, rear] = [x + hole.size[0], y + hole.size[1]];
    return [
      strip(0, 0, width, y),
      strip(0, rear, width, depth),
      strip(0, y, x, rear),
      strip(right, y, width, rear),
    ];
  });
}

function cutSolid(solid: Solid, { axis, at, keep }: SectionCut): Solid[] {
  if (axis === 'z') {
    const bottom = keep === 'low' ? solid.bottom : Math.max(solid.bottom, at);
    const top = keep === 'low' ? Math.min(solid.top, at) : solid.top;
    return top - bottom > 0.01 ? [{ ...solid, bottom, top }] : [];
  }
  const sign = keep === 'low' ? -1 : 1;
  const normal: Vec2 = axis === 'x' ? [sign, 0] : [0, sign];
  const point: Vec2 = axis === 'x' ? [at, 0] : [0, at];
  const trimmed = (ring: Vec2[]) => clip(ring, point, normal);
  const polygon = trimmed(solid.polygon);
  if (polygon.length < 3 || Math.abs(signedArea(polygon)) < 1) return [];
  const holes = solid.holes?.map(trimmed).filter((hole) => Math.abs(signedArea(hole)) > 1);
  const result: Solid = { ...solid, polygon, holes: holes ?? [] };
  if (result.holes?.length === 0) delete result.holes;
  return [result];
}

/** Derselbe Körper als geschlossenes Netz aus ebenen Flächen. */
export function solidMesh(solid: Solid): Mesh {
  const form = formOf(solid);
  if (form) return form;
  const { polygon, holes = [], bottom, top } = solid;
  // Außen gegen den Uhrzeigersinn, Löcher andersherum.
  const turned = (ring: Vec2[], sign: number) => {
    const clean = ring.filter((point, i) => distance(point, ring.at(i - 1)!) > 0.01);
    return Math.sign(signedArea(clean)) === sign ? clean : clean.reverse();
  };
  const rings = [turned([...polygon], 1), ...holes.map((hole) => turned([...hole], -1))];
  const points: Mesh['points'] = [];
  const faces: Mesh['faces'] = [[], []];
  for (const ring of rings) {
    const first = points.length;
    const count = ring.length;
    for (const z of [bottom, top]) for (const [x, y] of ring) points.push([x, y, z]);
    const low = ring.map((_, i) => first + i);
    faces[0]!.push([...low].reverse());
    faces[1]!.push(low.map((i) => i + count));
    low.forEach((from, i) => {
      const to = low[(i + 1) % count]!;
      faces.push([[from, to, to + count, from + count]]);
    });
  }
  return { points, faces };
}

/** Rauminhalt in Kubikmillimetern. */
export const volumeOf = ({ polygon, holes = [], bottom, top }: Solid): number =>
  (Math.abs(signedArea(polygon)) -
    holes.reduce((sum, hole) => sum + Math.abs(signedArea(hole)), 0)) *
  (top - bottom);

export interface Collision {
  /** Der aufgestellte Körper. */
  id: string;
  /** Die Wand, Öffnung oder der andere Körper. */
  other: string;
}

/** Auf einem Teppich darf etwas stehen. */
const isFlat = ({ solid: { bottom, top } }: Bounded): boolean => bottom < 1 && top <= 30;

/** Erst ab dieser Tiefe gilt eine Berührung als Überschneidung. */
const TOLERANCE = 0.5;

/**
 * Körper, die ineinander oder in einer Wand stehen. Berühren ist erlaubt. Bei Möbeln zählen ihre
 * Teile: Ein Stuhl passt unter den Tisch und eine Spüle in den Ausschnitt. `whole` prüft dagegen
 * ganze Quader, etwa bei der Suche nach einem freien Platz.
 */
export function collisionsOf(plan: LevelPlan, { whole = false } = {}): Collision[] {
  const bodies = plan.bodies.map(wholeBody).map(withBounds);
  const refined = new Map<Bounded, Bounded[]>();
  const partsAt = (index: number): Bounded[] => {
    const own = bodies[index]!;
    const known = refined.get(own) ?? solidPartsOf(plan.bodies[index]!).map(withBounds);
    refined.set(own, known);
    return known;
  };
  const fixed = wallSolids(plan)
    .filter(({ id }) => id !== undefined)
    .map(withBounds);
  const result: Collision[] = [];
  const check = (body: Bounded, other: Bounded, pieces: () => [Bounded[], Bounded[]]) => {
    const [id, otherId] = [body.solid.id!, other.solid.id!];
    if (result.some((known) => known.id === id && known.other === otherId)) return;
    if (other.solid.kind === 'body' && (isFlat(body) || isFlat(other))) return;
    if (!overlap(body, other)) return;
    const [own, others] = whole ? [[body], [other]] : pieces();
    if (own.some((one) => others.some((two) => overlap(one, two))))
      result.push({ id, other: otherId });
  };
  bodies.forEach((body, i) => {
    for (const other of fixed) check(body, other, () => [partsAt(i), [other]]);
    for (let j = i + 1; j < bodies.length; j += 1)
      check(body, bodies[j]!, () => [partsAt(i), partsAt(j)]);
  });
  return result;
}

interface Bounded {
  solid: Solid;
  min: Vec2;
  max: Vec2;
}
const withBounds = (solid: Solid): Bounded => {
  const [xs, ys] = [solid.polygon.map(([x]) => x), solid.polygon.map(([, y]) => y)];
  return {
    solid,
    min: [Math.min(...xs), Math.min(...ys)],
    max: [Math.max(...xs), Math.max(...ys)],
  };
};

/** Ob sich zwei konvexe Umrisse überschneiden. Berühren ist erlaubt. */
export const footprintsOverlap = (a: Vec2[], b: Vec2[]): boolean =>
  overlap(
    withBounds({ kind: 'body', polygon: a, bottom: 0, top: 1000 }),
    withBounds({ kind: 'body', polygon: b, bottom: 0, top: 1000 }),
  );

/** Trennende Achse: Zwei konvexe Flächen sind getrennt, sobald eine Kante beide trennt. */
function overlap(a: Bounded, b: Bounded): boolean {
  if (Math.min(a.solid.top, b.solid.top) - Math.max(a.solid.bottom, b.solid.bottom) <= TOLERANCE)
    return false;
  for (const axis of [0, 1] as const)
    if (Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]) <= TOLERANCE)
      return false;
  const separated = (one: Vec2[], other: Vec2[]) => {
    const turn = Math.sign(signedArea(one));
    return one.some((from, i) => {
      const to = one[(i + 1) % one.length]!;
      if (distance(from, to) < 1e-6) return false;
      const direction = unit(minus(to, from));
      return other.every((point) => turn * cross(direction, minus(point, from)) <= TOLERANCE);
    });
  };
  return (
    !separated(a.solid.polygon, b.solid.polygon) && !separated(b.solid.polygon, a.solid.polygon)
  );
}

/** Ab diesem Höhenunterschied stehen Möbel nicht mehr nebeneinander, sondern übereinander. */
const SAME_ROW = 1;

/**
 * Rückt einen Körper lückenlos neben einen anderen mit derselben Drehung oder mittig in dessen
 * Ausschnitt. Steht er nicht an einer Wand, schließt er auch vorn bündig ab.
 */
export function besideBody(
  plan: LevelPlan,
  id: string,
  point: Vec2,
  rotation: number,
  reach: number,
  atWall = false,
): Vec2 | undefined {
  const own = plan.bodies.find(({ placement }) => placement.id === id);
  if (!own) return undefined;
  const [width, depth, height] = own.definition.size;
  const low = own.placement.transform.position[2];
  let best: { point: Vec2; away: number } | undefined;
  const offer = (candidate: Vec2) => {
    const away = distance(candidate, point);
    if (away <= reach && away < (best?.away ?? Infinity)) best = { point: candidate, away };
  };
  for (const { placement, definition, parts } of plan.bodies) {
    const { transform } = placement;
    if (placement.id === id) continue;
    const place = placeAt(transform, definition.size);
    const at = (x: number, y: number): Vec2 => {
      const [px, py] = place([x, y, 0]);
      return [px, py];
    };
    const turned = Math.abs(((transform.rotation - rotation) % 360) + 540) % 360;
    if (Math.abs(turned - 180) > 0.01) continue;
    for (const { origin, hole } of parts ?? [])
      if (hole && hole.size[0] < width + 200 && hole.size[1] < depth + 200)
        offer(
          at(
            origin[0] + hole.origin[0] + hole.size[0] / 2,
            origin[1] + hole.origin[1] + hole.size[1] / 2,
          ),
        );
    const bottom = transform.position[2];
    const shared = Math.min(bottom + definition.size[2], low + height) - Math.max(bottom, low);
    if (shared < SAME_ROW) continue;
    for (const x of [-width / 2, definition.size[0] + width / 2]) {
      // An der Wand bestimmt sie die Tiefe, sonst liegen die Vorderseiten in einer Flucht.
      const y = atWall ? definition.size[1] - depth / 2 : depth / 2;
      offer(at(x, y));
    }
  }
  return best?.point;
}

/**
 * Stellt einen Körper mit dem Rücken an die nächste Wandseite, wenn er nah genug steht. Seine
 * Vorderseite zeigt ohne Drehung nach unten im Plan.
 */
export function againstWall(
  plan: LevelPlan,
  point: Vec2,
  [, depth]: readonly [number, number, number],
  reach: number,
): { point: Vec2; rotation: number } | undefined {
  let best: { point: Vec2; rotation: number; away: number } | undefined;
  for (const { from, to } of plan.regions.flatMap(({ edges }) => edges.filter(({ on }) => on))) {
    const size = distance(from, to);
    if (size < 1) continue;
    // Räume laufen gegen den Uhrzeigersinn, innen ist links.
    const direction = unit(minus(to, from));
    const inwards: Vec2 = [-direction[1], direction[0]];
    const offset = minus(point, from);
    const along = offset[0] * direction[0] + offset[1] * direction[1];
    const away = cross(direction, offset);
    if (along < 0 || along > size || away < -reach || away > depth / 2 + reach) continue;
    if (Math.abs(away) >= (best?.away ?? Infinity)) continue;
    const foot = plus(from, times(direction, along));
    const angle = (Math.atan2(-direction[1], -direction[0]) * 180) / Math.PI;
    best = {
      point: plus(foot, times(inwards, depth / 2)),
      rotation: Math.round((((angle % 360) + 360) % 360) * 1e6) / 1e6,
      away: Math.abs(away),
    };
  }
  return best && { point: best.point, rotation: best.rotation };
}
