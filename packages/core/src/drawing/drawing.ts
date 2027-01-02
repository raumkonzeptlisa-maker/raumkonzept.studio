import { meshEdges, meshNormal, type Mesh } from '../space/mesh';
import type { Opening, PlanLayer, Point3, ProjectDocument, Wall } from '../document/schema';
import type { Edge, Region } from '../space/analyze';
import { locate, placeAt, planOfLevel, wallPoint, type LevelPlan } from '../space/plan';
import {
  clip,
  contains,
  distance,
  distanceToSegment,
  dot,
  leftOf,
  minus,
  plus,
  signedArea,
  times,
  unit,
  type Vec2,
} from '../space/vec';
import { formatArea, formatLength, type LengthUnit } from '../units/length';

/** Strichstärken auf dem Papier, in Millimetern. */
export const PENS = { cut: 0.5, edge: 0.25, thin: 0.13 } as const;
export type Pen = keyof typeof PENS;

interface Common {
  /** `sheet` ist der Rahmen des Blatts mit Plankopf. */
  layer: PlanLayer | 'sheet';
  /** Das Objekt, zu dem die Form gehört. */
  id?: string;
}
/**
 * Formen in echten Millimetern. Texthöhen und Striche zählen dagegen auf dem Papier. Bildschirm und
 * PDF zeichnen dieselbe Liste, darum gleichen sie sich.
 */
export type Shape = Common &
  (
    | { kind: 'fill'; polygon: Vec2[] }
    | { kind: 'line'; from: Vec2; to: Vec2; pen: Pen; dashed?: boolean }
    /** Winkel in Grad, gegen den Uhrzeigersinn von `from` nach `to`. */
    | { kind: 'arc'; center: Vec2; radius: number; from: number; to: number; pen: Pen }
    | {
        kind: 'text';
        at: Vec2;
        text: string;
        /** Schrifthöhe auf dem Papier. `at` ist die Mitte des Textes oder links davon. */
        size: number;
        align?: 'left';
        /** Drehung in Grad, immer von unten oder rechts lesbar. */
        angle: number;
        bold?: boolean;
      }
  );

/** Zeichnet ein Geschoss im Maßstab 1:`scale`. Ausgeblendete Ebenen fehlen. */
export function drawPlan(document: ProjectDocument, levelId: string, scale: number): Shape[] {
  const plan = planOfLevel(document, levelId);
  if (!plan) return [];
  const { layers, lengthDisplay } = document.settings;
  const shapes: Shape[] = [
    ...drawWalls(plan),
    ...plan.openings.flatMap((opening) => drawOpening(plan, opening, lengthDisplay, scale)),
    ...drawBodies(plan),
    ...drawLights(plan, scale),
    ...drawRooms(plan, scale),
    ...drawDimensions(plan, lengthDisplay, scale),
  ];
  return shapes.filter(({ layer }) => layer === 'sheet' || !layers?.[layer]?.hidden);
}

const directionOf = ({ start, end }: Wall): Vec2 => unit(minus(end, start));

/** Die massiven Teile einer Wand in voller Höhe, also ohne Türen und Fenster. */
export function solidPieces(pieces: readonly Vec2[][], wall: Wall, openings: readonly Opening[]) {
  const direction = directionOf(wall);
  const size = distance(wall.start, wall.end);
  let parts = pieces.map((piece) => [...piece]);
  for (const { offset, width } of openings) {
    const [from, to] = [Math.max(0, offset), Math.min(size, offset + width)];
    if (to <= from) continue;
    parts = parts.flatMap((part) => [
      clip(part, wallPoint(wall, from), times(direction, -1)),
      clip(part, wallPoint(wall, to), direction),
    ]);
  }
  return parts.filter((part) => part.length > 2 && Math.abs(signedArea(part)) > 1);
}

function drawWalls(plan: LevelPlan): Shape[] {
  const layer = 'walls';
  const shapes: Shape[] = [];
  const byWall = new Map<string, Opening[]>();
  for (const opening of plan.openings)
    byWall.set(opening.wallId, [...(byWall.get(opening.wallId) ?? []), opening]);
  for (const [id, { wall, pieces }] of plan.walls) {
    for (const polygon of solidPieces(pieces, wall, byWall.get(id) ?? []))
      shapes.push({ kind: 'fill', layer, id, polygon });
  }
  for (const polygon of plan.joints) shapes.push({ kind: 'fill', layer, polygon });
  const edges = [...plan.regions.flatMap((region) => region.edges), ...plan.outlines.flat()];
  for (const edge of edges) {
    const wall = edge.on && plan.walls.get(edge.on.wallId)?.wall;
    const gaps = wall ? (byWall.get(wall.id) ?? []) : [];
    for (const { from, to } of wall ? withoutGaps(edge, wall, gaps) : [edge])
      shapes.push({ kind: 'line', layer, ...(wall && { id: wall.id }), from, to, pen: 'cut' });
  }
  return shapes;
}

function withoutGaps(edge: Edge, wall: Wall, openings: readonly Opening[]): Omit<Edge, 'on'>[] {
  const direction = directionOf(wall);
  const along = (point: Vec2) => dot(minus(point, wall.start), direction);
  const reversed = along(edge.from) > along(edge.to);
  const [a, b] = reversed ? [edge.to, edge.from] : [edge.from, edge.to];
  const [start, end] = [along(a), along(b)];
  let parts: [number, number][] = [[start, end]];
  for (const { offset, width } of openings)
    parts = parts.flatMap(([from, to]): [number, number][] => [
      [from, Math.min(to, offset)],
      [Math.max(from, offset + width), to],
    ]);
  const at = (value: number) => plus(a, times(direction, value - start));
  return parts
    .filter(([from, to]) => to - from > 0.01)
    .map(([from, to]) => ({ from: at(from), to: at(to) }));
}

function drawOpening(
  plan: LevelPlan,
  opening: Opening,
  lengths: LengthUnit,
  scale: number,
): Shape[] {
  const shape = plan.walls.get(opening.wallId);
  if (!shape) return [];
  const { wall } = shape;
  const common = { layer: 'openings', id: opening.id } as const;
  const { offset, width, kind, sill, height } = opening;
  const end = offset + width;
  const line = (from: Vec2, to: Vec2, pen: Pen, dashed = false): Shape => ({
    kind: 'line',
    ...common,
    from,
    to,
    pen,
    ...(dashed && { dashed }),
  });
  const shapes = [offset, end].map((at) =>
    line(wallPoint(wall, at, 'left'), wallPoint(wall, at, 'right'), 'cut'),
  );
  for (const side of ['left', 'right'] as const)
    shapes.push(
      line(
        wallPoint(wall, offset, side),
        wallPoint(wall, end, side),
        kind === 'window' ? 'edge' : 'thin',
        kind !== 'window',
      ),
    );
  if (kind === 'window') shapes.push(line(wallPoint(wall, offset), wallPoint(wall, end), 'edge'));

  const textSide = opening.opensTo === 'left' ? 'right' : 'left';
  if (kind === 'door' && opening.hinge && opening.opensTo) {
    const side = opening.opensTo;
    const atStart = opening.hinge === 'start';
    const hinge = wallPoint(wall, atStart ? offset : end, side);
    const closed = minus(wallPoint(wall, atStart ? end : offset, side), hinge);
    const normal = times(leftOf(directionOf(wall)), side === 'left' ? 1 : -1);
    const tip = plus(hinge, times(normal, width));
    const angle = ([x, y]: Vec2) => (Math.atan2(y, x) * 180) / Math.PI;
    const [open, shut] = [angle(normal), angle(closed)];
    const counter = (((open - shut) % 360) + 360) % 360 < 180;
    shapes.push(line(hinge, tip, 'edge'), {
      kind: 'arc',
      ...common,
      center: hinge,
      radius: width,
      from: counter ? shut : open,
      to: counter ? open : shut,
      pen: 'thin',
    });
  }

  const size = `${formatLength(width, lengths)} / ${formatLength(height, lengths)}`;
  const label = kind === 'window' ? `${size}  BRH ${formatLength(sill, lengths)}` : size;
  const normal = times(leftOf(directionOf(wall)), textSide === 'left' ? 1 : -1);
  shapes.push({
    kind: 'text',
    ...common,
    at: plus(wallPoint(wall, offset + width / 2, textSide), times(normal, 2.2 * scale)),
    text: label,
    size: 1.8,
    angle: readable(directionOf(wall)),
  });
  return shapes;
}

/** Grad im Bereich (−90, 90], damit Text nie auf dem Kopf steht. */
function readable([x, y]: Vec2): number {
  const angle = Math.round(((Math.atan2(y, x) * 180) / Math.PI) * 1e6) / 1e6;
  if (angle > 90) return angle - 180;
  return angle <= -90 ? angle + 180 : angle;
}

function drawBodies(plan: LevelPlan): Shape[] {
  return plan.bodies.flatMap(({ placement, definition, footprint }): Shape[] => {
    const common = { layer: 'furniture', id: placement.id } as const;
    const [a, b, c, d] = footprint as [Vec2, Vec2, Vec2, Vec2];
    const lines = (
      definition.kind === 'mesh'
        ? topEdges(definition, placeAt(placement.transform, definition.size))
        : ([a, b, c, d] as const).map((from, i): [Vec2, Vec2] => [from, footprint[(i + 1) % 4]!])
    ).map(([from, to]): Shape => ({ kind: 'line', ...common, from, to, pen: 'edge' }));
    return [
      ...lines,
      {
        kind: 'text',
        ...common,
        at: times(plus(a, c), 0.5),
        text: placement.name ?? definition.name,
        size: 1.8,
        angle: readable(unit(minus(b, a))),
      },
    ];
  });
}

/** Kanten aller Flächen, die nach oben zeigen. So sieht man den Körper von oben. */
function topEdges(mesh: Mesh, place: (point: Point3) => Point3): [Vec2, Vec2][] {
  const up = mesh.faces.map((face) => meshNormal(mesh, face)[2] > 1e-6);
  const seen = new Set<string>();
  return meshEdges(mesh).flatMap(({ ends, faces }): [Vec2, Vec2][] => {
    if (!faces.some((face) => up[face])) return [];
    const [[x1, y1], [x2, y2]] = ends.map((end) => place(mesh.points[end]!)) as [Point3, Point3];
    const key = [`${x1},${y1}`, `${x2},${y2}`].sort().join();
    if (Math.hypot(x2 - x1, y2 - y1) < 0.01 || seen.has(key)) return [];
    seen.add(key);
    return [
      [
        [x1, y1],
        [x2, y2],
      ],
    ];
  });
}

/** Leuchte als Kreis mit Kreuz, der Strahler zusätzlich mit innerem Kreis. */
function drawLights(plan: LevelPlan, scale: number): Shape[] {
  return plan.lights.flatMap(({ id, kind, position }): Shape[] => {
    const common = { layer: 'lights', id, pen: 'thin' } as const;
    const center: Vec2 = [position[0], position[1]];
    const ring = (radius: number) =>
      [0, 180].map((from): Shape => ({
        kind: 'arc',
        ...common,
        center,
        radius,
        from,
        to: from + 180,
      }));
    const reach = 1.8 * scale;
    const arm = reach * Math.SQRT1_2;
    const cross = [
      [arm, arm],
      [arm, -arm],
    ].map(([x, y]): Shape => ({
      kind: 'line',
      ...common,
      from: [center[0] - x!, center[1] - y!],
      to: [center[0] + x!, center[1] + y!],
    }));
    return [...ring(reach), ...cross, ...(kind === 'spot' ? ring(reach / 2) : [])];
  });
}

function drawRooms(plan: LevelPlan, scale: number): Shape[] {
  return plan.rooms.flatMap(({ room, region }): Shape[] => {
    if (!region) return [];
    const [x, y] = labelPoint(region);
    const common = { kind: 'text', layer: 'rooms', id: room.id, angle: 0 } as const;
    const name = room.number ? `${room.number}  ${room.name}` : room.name;
    return [
      { ...common, at: [x, y + 2 * scale], text: name, size: 3.5, bold: true },
      { ...common, at: [x, y - 2.5 * scale], text: formatArea(region.area), size: 2.5 },
    ];
  });
}

const labelPoints = new WeakMap<Region, Vec2>();

/** Ein Punkt möglichst weit weg von allen Wänden, damit der Raumstempel hineinpasst. */
export function labelPoint(region: Region): Vec2 {
  // Flächen ändern sich nur mit den Wänden. Beim Ziehen von Möbeln gilt dieselbe Stelle weiter.
  const known = labelPoints.get(region) ?? findLabelPoint(region);
  labelPoints.set(region, known);
  return known;
}

function findLabelPoint({ polygon, holes }: Region): Vec2 {
  const edges = [polygon, ...holes].flatMap((ring) =>
    ring.map((point, i) => [point, ring[(i + 1) % ring.length]!] as const),
  );
  const room = (point: Vec2) => {
    const away = Math.min(...edges.map(([a, b]) => distanceToSegment(point, a, b)));
    const inside = contains(polygon, point) && !holes.some((hole) => contains(hole, point));
    return inside ? away : -away;
  };
  const [xs, ys] = [polygon.map(([x]) => x), polygon.map(([, y]) => y)];
  const [min, max]: [Vec2, Vec2] = [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];
  // Im rechteckigen Raum genau die Mitte, sonst die beste Stelle eines immer feineren Rasters.
  let best: Vec2 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
  let value = room(best);
  let step: Vec2 = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2];
  for (let round = 0; round < 6; round++) {
    const center = best;
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        const point: Vec2 = [center[0] + (i / 4) * step[0], center[1] + (j / 4) * step[1]];
        const here = room(point);
        if (here > value + 1) [best, value] = [point, here];
      }
    }
    step = [step[0] / 3, step[1] / 3];
  }
  return best;
}

function drawDimensions(plan: LevelPlan, lengths: LengthUnit, scale: number): Shape[] {
  return plan.dimensions.flatMap((dimension): Shape[] => {
    const common = { layer: 'dimensions', id: dimension.id } as const;
    const radians = (dimension.angle * Math.PI) / 180;
    const direction: Vec2 = [Math.cos(radians), Math.sin(radians)];
    const normal = leftOf(direction);
    // Der Abstand zum nächsten gemessenen Punkt bleibt, damit keine verschobene Wand die Linie überdeckt.
    const gaps = dimension.points.map((stop) => ({
      gap: dot(minus(dimension.through, stop.point), normal),
      level: dot(locate(plan, stop), normal),
    }));
    const nearest = gaps.sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap))[0]!;
    const base = nearest.level + nearest.gap;
    const stops = dimension.points
      .map((point) => locate(plan, point))
      .map((point) => ({ point, along: dot(point, direction) }))
      .sort((a, b) => a.along - b.along);
    const onLine = (along: number) => plus(times(direction, along), times(normal, base));
    const line = (from: Vec2, to: Vec2, pen: Pen): Shape => ({
      kind: 'line',
      ...common,
      from,
      to,
      pen,
    });
    const over = 1.5 * scale;
    const shapes: Shape[] = [
      line(onLine(stops[0]!.along - over), onLine(stops.at(-1)!.along + over), 'thin'),
    ];
    const tick = times(unit(plus(direction, normal)), 1.5 * scale);
    for (const { point, along } of stops) {
      const foot = onLine(along);
      shapes.push(line(minus(foot, tick), plus(foot, tick), 'edge'));
      const gap = dot(minus(foot, point), normal);
      // Die Hilfslinie beginnt mit etwas Abstand zum gemessenen Punkt.
      if (Math.abs(gap) > 2 * scale) {
        const towards = times(normal, Math.sign(gap));
        shapes.push(
          line(plus(point, times(towards, scale)), plus(foot, times(towards, scale)), 'thin'),
        );
      }
    }
    const angle = readable(direction);
    const turned = (angle * Math.PI) / 180;
    const above: Vec2 = [-Math.sin(turned), Math.cos(turned)];
    for (let i = 1; i < stops.length; i++) {
      const [from, to] = [stops[i - 1]!.along, stops[i]!.along];
      if (to - from < 0.5) continue;
      shapes.push({
        kind: 'text',
        ...common,
        at: plus(onLine((from + to) / 2), times(above, 2 * scale)),
        text: formatLength(to - from, lengths),
        size: 2.5,
        angle,
      });
    }
    return shapes;
  });
}

/** Kleinstes Rechteck um alle Formen, ohne die Breite der Texte. */
export function boundsOf(shapes: readonly Shape[]): { min: Vec2; max: Vec2 } | undefined {
  const points = shapes.flatMap((shape): Vec2[] => {
    if (shape.kind === 'fill') return shape.polygon;
    if (shape.kind === 'line') return [shape.from, shape.to];
    if (shape.kind === 'text') return [shape.at];
    const { center, radius } = shape;
    return [
      [center[0] - radius, center[1] - radius],
      [center[0] + radius, center[1] + radius],
    ];
  });
  if (points.length === 0) return undefined;
  const [min, max]: [Vec2, Vec2] = [
    [Infinity, Infinity],
    [-Infinity, -Infinity],
  ];
  for (const [x, y] of points) {
    min[0] = Math.min(min[0], x);
    min[1] = Math.min(min[1], y);
    max[0] = Math.max(max[0], x);
    max[1] = Math.max(max[1], y);
  }
  return { min, max };
}
