import type { Opening, Wall } from '../document/schema';
import {
  between,
  contains,
  cross,
  crossesItself,
  distance,
  dot,
  leftOf,
  length,
  lineIntersection,
  minus,
  plus,
  projection,
  SAME_POINT,
  signedArea,
  times,
  unit,
  type Vec2,
} from './vec';

/** Seite einer Wand, von ihrem Anfang aus gesehen. */
export type Side = 'left' | 'right';
export interface WallSide {
  wallId: string;
  side: Side;
}

export type PlanProblemCode =
  /** Liegt ganz oder teilweise auf einer anderen Wand. */
  | 'wall-overlap'
  /** Kürzer, als es die Anschlüsse an ihren Enden zulassen. */
  | 'wall-too-short'
  /** Ragt über die Wand hinaus. */
  | 'opening-outside'
  /** Überschneidet eine andere Öffnung. */
  | 'opening-overlap'
  /** An der Öffnung stößt eine Wand an. */
  | 'opening-blocked'
  /** Höher als die Wand. */
  | 'opening-too-high';
export interface PlanProblem {
  code: PlanProblemCode;
  id: string;
}

export interface Edge {
  from: Vec2;
  to: Vec2;
  /** Fehlt bei Stirnseiten und Absätzen zwischen zwei Wänden. */
  on?: WallSide;
}
export interface Region {
  /** Lichte Begrenzung gegen den Uhrzeigersinn. */
  polygon: Vec2[];
  edges: Edge[];
  /** Freistehende Wände und Pfeiler darin. */
  holes: Vec2[][];
  sides: WallSide[];
  /** mm², ohne die Löcher. */
  area: number;
  perimeter: number;
}
export interface WallShape {
  wall: Wall;
  /** Flächen der Wand ohne Abzug der Öffnungen, zusammen mit den Gehrungen lückenlos. */
  pieces: Vec2[][];
  length: number;
  /** Sichtbare Ecken an beiden Enden. Fehlen, wenn die Wand ganz auf einer anderen liegt. */
  corners?: Record<'start' | 'end', Record<Side, Vec2>>;
}
export interface PlanAnalysis {
  walls: Map<string, WallShape>;
  /** Füllstücke an abgeschnittenen spitzen Ecken. */
  joints: Vec2[][];
  regions: Region[];
  /** Außenkanten zusammenhängender Wände. */
  outlines: Edge[][];
  problems: PlanProblem[];
}

/** Eine spitze Außenecke steht höchstens so viele halbe Wanddicken vor, danach wird sie gekappt. */
const MITRE_LIMIT = 4;

/** Ein Wandstück zwischen zwei Knoten, von einem davon aus gesehen. */
interface Arm {
  wallId: string;
  /** Wahr, wenn der Arm in Richtung der Wand läuft. */
  forward: boolean;
  from: number;
  to: number;
  direction: Vec2;
  half: number;
  size: number;
  angle: number;
  /** Derselbe Abschnitt, vom anderen Knoten aus. */
  twin: Arm;
  /** Ecken zwischen der linken Seite dieses Arms und der rechten des nächsten. */
  corners: Vec2[];
  /** Wahr, wenn die linke Seite hier glatt in die nächste Wand übergeht, ohne Ecke. */
  smooth: boolean;
  next: Arm;
  previous: Arm;
}

/** Leitet aus den Wänden eines Geschosses Umrisse, Anschlüsse und Räume ab. Wirft nie. */
export function analyzeWalls(walls: readonly Wall[], openings: readonly Opening[]): PlanAnalysis {
  const problems: PlanProblem[] = [];
  const report = (code: PlanProblemCode, id: string) => {
    if (!problems.some((known) => known.code === code && known.id === id))
      problems.push({ code, id });
  };
  const { nodes, arms, paths } = buildGraph(walls, report);
  const joints: Vec2[][] = [];
  for (const around of arms) connect(around, nodes, joints);

  const shapes = new Map<string, WallShape>(
    walls.map((wall) => [wall.id, { wall, pieces: [], length: distance(wall.start, wall.end) }]),
  );
  for (const [wallId, path] of paths) {
    const shape = shapes.get(wallId)!;
    const [first, last] = [path[0], path.at(-1)];
    if (!first || !last) continue;
    shape.corners = {
      start: { left: leftCorner(first), right: rightCorner(first) },
      end: { left: rightCorner(last.twin), right: leftCorner(last.twin) },
    };
    // Kreuzt eine andere Wand, läuft nur eine der beiden durch.
    for (let i = 0; i < path.length;) {
      const from = path[i]!;
      let to = from;
      while (++i < path.length && passing(arms[path[i]!.from]!) === wallId) to = path[i]!;
      shape.pieces.push(
        [
          innerPoint(from, nodes, arms),
          rightCorner(from),
          leftCorner(to.twin),
          innerPoint(to.twin, nodes, arms),
          rightCorner(to.twin),
          leftCorner(from),
        ].filter((point) => point !== undefined),
      );
    }
  }
  for (const arm of arms.flat()) {
    if (arm.smooth) continue;
    const { end } = straightRun(arm);
    if (dot(minus(rightCorner(end.twin), leftCorner(arm)), arm.direction) < -SAME_POINT)
      report('wall-too-short', arm.wallId);
  }
  const { regions, outlines } = traceRegions(arms, nodes);
  checkOpenings(walls, openings, report);
  return { walls: shapes, joints, regions, outlines, problems };
}

function buildGraph(
  walls: readonly Wall[],
  report: (code: PlanProblemCode, id: string) => void,
): { nodes: Vec2[]; arms: Arm[][]; paths: Map<string, Arm[]> } {
  const nodes: Vec2[] = [];
  const grid = new Map<string, number[]>();
  const cell = (value: number) => Math.round(value / (SAME_POINT * 4));
  const nodeAt = (point: Vec2): number => {
    const [x, y] = [cell(point[0]), cell(point[1])];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const index of grid.get(`${x + dx}:${y + dy}`) ?? [])
          if (distance(nodes[index]!, point) < SAME_POINT) return index;
      }
    }
    const index = nodes.push(point) - 1;
    const key = `${x}:${y}`;
    grid.set(key, [...(grid.get(key) ?? []), index]);
    return index;
  };
  // Enden zuerst, damit Kreuzungen auf ihnen landen und nicht knapp daneben.
  const stops = walls.map((wall) => [
    { at: 0, node: nodeAt(wall.start) },
    { at: 1, node: nodeAt(wall.end) },
  ]);

  const boxes = walls.map(({ start, end }) => [
    Math.min(start[0], end[0]) - 1,
    Math.min(start[1], end[1]) - 1,
    Math.max(start[0], end[0]) + 1,
    Math.max(start[1], end[1]) + 1,
  ]);
  for (let i = 0; i < walls.length; i++) {
    const [a, box] = [walls[i]!, boxes[i]!];
    for (let j = i + 1; j < walls.length; j++) {
      const other = boxes[j]!;
      if (box[0]! > other[2]! || other[0]! > box[2]! || box[1]! > other[3]! || other[1]! > box[3]!)
        continue;
      const b = walls[j]!;
      let touching = false;
      for (const [point, wall, list] of [
        [a.start, b, stops[j]!],
        [a.end, b, stops[j]!],
        [b.start, a, stops[i]!],
        [b.end, a, stops[i]!],
      ] as const) {
        const at = projection(point, wall.start, wall.end);
        if (distance(between(wall.start, wall.end, at), point) >= SAME_POINT) continue;
        if (at < -1e-9 || at > 1 + 1e-9) continue;
        touching = true;
        list.push({ at, node: nodeAt(point) });
      }
      if (touching) continue;
      const point = lineIntersection(
        a.start,
        minus(a.end, a.start),
        b.start,
        minus(b.end, b.start),
      );
      if (!point) continue;
      const [onA, onB] = [projection(point, a.start, a.end), projection(point, b.start, b.end)];
      if (onA <= 0 || onA >= 1 || onB <= 0 || onB >= 1) continue;
      const node = nodeAt(point);
      stops[i]!.push({ at: onA, node });
      stops[j]!.push({ at: onB, node });
    }
  }

  const arms: Arm[][] = nodes.map(() => []);
  const segments = new Set<string>();
  const paths = new Map<string, Arm[]>();
  // Dicke Wände zuerst: Liegen zwei aufeinander, bleibt die dickere.
  const order = walls
    .map((_, index) => index)
    .sort((i, j) => walls[j]!.thickness - walls[i]!.thickness);
  for (const index of order) {
    const wall = walls[index]!;
    const path = stops[index]!.sort((a, b) => a.at - b.at)
      .map(({ node }) => node)
      .filter((node, i, all) => node !== all[i - 1]);
    for (let i = 0; i + 1 < path.length; i++) {
      const [from, to] = [path[i]!, path[i + 1]!];
      const key = from < to ? `${from}:${to}` : `${to}:${from}`;
      if (segments.has(key)) {
        report('wall-overlap', wall.id);
        continue;
      }
      const vector = minus(nodes[to]!, nodes[from]!);
      const direction = unit(vector);
      const base = {
        wallId: wall.id,
        half: wall.thickness / 2,
        size: length(vector),
        corners: [],
        smooth: false,
      };
      const arm = {
        ...base,
        forward: true,
        from,
        to,
        direction,
        angle: Math.atan2(direction[1], direction[0]),
      } as unknown as Arm;
      const back = times(direction, -1);
      const twin = {
        ...base,
        corners: [],
        forward: false,
        from: to,
        to: from,
        direction: back,
        angle: Math.atan2(back[1], back[0]),
      } as unknown as Arm;
      arm.twin = twin;
      twin.twin = arm;
      segments.add(key);
      paths.set(wall.id, [...(paths.get(wall.id) ?? []), arm]);
      arms[from]!.push(arm);
      arms[to]!.push(twin);
    }
  }
  return { nodes, arms, paths };
}

/** Bestimmt an einem Knoten die Ecken zwischen benachbarten Armen, gegen den Uhrzeigersinn. */
function connect(around: Arm[], nodes: Vec2[], joints: Vec2[][]): void {
  around.sort((a, b) => a.angle - b.angle);
  around.forEach((arm, index) => {
    const next = around[(index + 1) % around.length]!;
    arm.next = next;
    next.previous = arm;
    const node = nodes[arm.from]!;
    const left = plus(node, times(leftOf(arm.direction), arm.half));
    const right = minus(node, times(leftOf(next.direction), next.half));
    if (arm === next) {
      arm.corners = [left, right];
      return;
    }
    const turn = cross(arm.direction, next.direction);
    const straight = Math.abs(turn) < 1e-6 && dot(arm.direction, next.direction) < 0;
    if (straight) {
      arm.smooth = distance(left, right) < SAME_POINT;
      arm.corners = arm.smooth ? [left] : [left, right];
      return;
    }
    const corner = lineIntersection(left, arm.direction, right, next.direction);
    const limit = MITRE_LIMIT * Math.max(arm.half, next.half);
    // Außenecke: Die Seiten treffen sich hinter dem Knoten. Spitze Ecken werden gekappt. Laufen
    // verschieden dicke Wände fast geradeaus, läge die Ecke weit weg, und ein Absatz ist richtig.
    const obtuse = dot(arm.direction, next.direction) < 0;
    if (!corner || ((turn < 0 || obtuse) && distance(corner, node) > limit)) {
      arm.corners = [left, right];
      joints.push([node, left, right]);
      return;
    }
    arm.corners = [corner];
  });
}

const sideOf = ({ wallId, forward }: Arm): WallSide => ({
  wallId,
  side: forward ? 'left' : 'right',
});
const leftCorner = (arm: Arm): Vec2 => arm.corners[0]!;
const rightCorner = (arm: Arm): Vec2 => arm.previous.corners.at(-1)!;

/** Die Wand, die an diesem Knoten durchläuft. Kreuzen sich mehrere, gewinnt die dickste. */
function passing(around: readonly Arm[]): string | undefined {
  return around
    .filter((arm) => arm.forward && around.some((o) => !o.forward && o.wallId === arm.wallId))
    .sort((a, b) => b.half - a.half || (a.wallId < b.wallId ? -1 : 1))[0]?.wallId;
}

/** Bis wohin ein Wandstück in den Knoten reicht. An einer durchlaufenden Wand endet es außen. */
function innerPoint(arm: Arm, nodes: Vec2[], arms: Arm[][]): Vec2 | undefined {
  const node = nodes[arm.from]!;
  const through = passing(arms[arm.from]!);
  if (through === undefined || through === arm.wallId) return node;
  let [left, right] = [arm, arm];
  while (left.next.wallId !== through) left = left.next;
  while (right.previous.wallId !== through) right = right.previous;
  if (left === right) return undefined;
  const [a, b] = [left.corners.at(-1)!, right.previous.corners[0]!];
  return between(a, b, Math.min(1, Math.max(0, projection(node, a, b))));
}

/** Folgt der linken Seite bis zur nächsten echten Ecke. */
function straightRun(start: Arm): { arms: Arm[]; end: Arm } {
  const arms = [start];
  let end = start;
  while (end.twin.previous.smooth) arms.push((end = end.twin.previous));
  return { arms, end };
}

function traceRegions(arms: Arm[][], nodes: Vec2[]): Pick<PlanAnalysis, 'regions' | 'outlines'> {
  const seen = new Set<Arm>();
  const regions: Region[] = [];
  const outlines: { edges: Edge[]; polygon: Vec2[]; sides: WallSide[] }[] = [];
  for (const start of arms.flat()) {
    if (seen.has(start)) continue;
    const loop: Arm[] = [];
    for (let arm = start; !seen.has(arm); arm = arm.twin.previous) {
      seen.add(arm);
      loop.push(arm);
    }
    const polygon: Vec2[] = [];
    const edges: Edge[] = [];
    const sides: WallSide[] = [];
    for (const arm of loop) {
      const on = sideOf(arm);
      if (!sides.some((side) => side.wallId === on.wallId && side.side === on.side)) sides.push(on);
      if (arm.smooth) continue;
      // Ecken am Anfang dieses Arms, von der vorigen Wand kommend.
      const corners = [...arm.corners].reverse();
      polygon.push(...corners);
      for (let i = 1; i < corners.length; i++)
        edges.push({ from: corners[i - 1]!, to: corners[i]! });
      const run = straightRun(arm);
      const [first, last] = [leftCorner(arm), rightCorner(run.end.twin)];
      // Gehen mehrere Wände glatt ineinander über, bekommt jede ihren Abschnitt.
      let from = first;
      run.arms.forEach((part, i) => {
        const following = run.arms[i + 1];
        if (following?.wallId === part.wallId) return;
        const at = following ? projection(leftCorner(following), first, last) : 1;
        const to = between(first, last, Math.min(1, Math.max(projection(from, first, last), at)));
        if (distance(from, to) > 0) edges.push({ from, to, on: sideOf(part) });
        from = to;
      });
    }
    const axis = signedArea(loop.map(({ from }) => nodes[from]!));
    if (axis > SAME_POINT) {
      const area = signedArea(polygon);
      // Ist zwischen den Wänden kein Platz, gibt es auch keinen Raum.
      if (area <= 0 || crossesItself(polygon)) continue;
      const perimeter = edges.reduce((sum, { from, to }) => sum + distance(from, to), 0);
      regions.push({ polygon, edges, holes: [], sides, area, perimeter });
    } else {
      outlines.push({ polygon, edges, sides });
    }
  }

  for (const { polygon, edges, sides } of outlines) {
    const around = regions
      .filter(
        (region) => !region.sides.some((side) => sides.some((own) => own.wallId === side.wallId)),
      )
      .filter((region) => polygon.every((point) => contains(region.polygon, point)))
      .sort((a, b) => signedArea(a.polygon) - signedArea(b.polygon))[0];
    if (!around) continue;
    around.holes.push(polygon);
    around.sides.push(...sides);
    around.area -= Math.abs(signedArea(polygon));
    around.perimeter += edges.reduce((sum, { from, to }) => sum + distance(from, to), 0);
  }
  return { regions, outlines: outlines.map(({ edges }) => edges) };
}

function checkOpenings(
  walls: readonly Wall[],
  openings: readonly Opening[],
  report: (code: PlanProblemCode, id: string) => void,
): void {
  const byWall = new Map<string, Opening[]>();
  for (const opening of openings)
    byWall.set(opening.wallId, [...(byWall.get(opening.wallId) ?? []), opening]);
  for (const wall of walls) {
    const own = byWall.get(wall.id) ?? [];
    if (own.length === 0) continue;
    const size = distance(wall.start, wall.end);
    const direction = unit(minus(wall.end, wall.start));
    // Wo andere Wände anstoßen, samt deren halber Dicke.
    const blocked: [number, number][] = [];
    for (const other of walls) {
      if (other === wall) continue;
      for (const point of [other.start, other.end]) {
        const along = dot(minus(point, wall.start), direction);
        const away = Math.abs(cross(direction, minus(point, wall.start)));
        if (away > wall.thickness / 2 + SAME_POINT || along < 0 || along > size) continue;
        const slant = Math.abs(cross(direction, unit(minus(other.end, other.start))));
        const reach = slant < 1e-3 ? 0 : other.thickness / 2 / slant;
        blocked.push([along - reach, along + reach]);
      }
    }
    for (const opening of own) {
      const [from, to] = [opening.offset, opening.offset + opening.width];
      if (from < -SAME_POINT || to > size + SAME_POINT) report('opening-outside', opening.id);
      else if (blocked.some(([a, b]) => a < to - SAME_POINT && b > from + SAME_POINT))
        report('opening-blocked', opening.id);
      for (const other of own) {
        if (other === opening) continue;
        if (other.offset < to - SAME_POINT && other.offset + other.width > from + SAME_POINT)
          report('opening-overlap', opening.id);
      }
      if (wall.height !== undefined && opening.sill + opening.height > wall.height + SAME_POINT)
        report('opening-too-high', opening.id);
    }
  }
}
