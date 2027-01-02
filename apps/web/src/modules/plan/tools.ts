import {
  againstWall,
  besideBody,
  atDistance,
  CommandError,
  execute,
  fitOpening,
  newId,
  parseLength,
  snap,
  vec,
  wallsAroundRoom,
  wallsFromPath,
  type Command,
  type CommandErrorCode,
  type DimensionPoint,
  type History,
  type LevelPlan,
  type Picked,
  type ProjectDocument,
  type Snap,
  type Vec2,
  type WallReference,
} from '@interior-studio/core';

export type Tool = 'select' | 'room' | 'wall' | 'door' | 'window' | 'passage' | 'dimension';
export type OpeningTool = Extract<Tool, 'door' | 'window' | 'passage'>;
export interface OpeningSize {
  width: number;
  height: number;
  sill: number;
}
export type DimensionDirection = 'auto' | 'horizontal' | 'vertical' | 'parallel';
export interface ToolOptions {
  thickness: number;
  reference: WallReference;
  sizes: Record<OpeningTool, OpeningSize>;
  direction: DimensionDirection;
}
export const DEFAULT_OPTIONS: ToolOptions = {
  thickness: 115,
  reference: 'left',
  sizes: {
    door: { width: 885, height: 2010, sill: 0 },
    window: { width: 1200, height: 1300, sill: 900 },
    passage: { width: 1000, height: 2100, sill: 0 },
  },
  direction: 'auto',
};

export const isOpeningTool = (tool: Tool): tool is OpeningTool =>
  tool === 'door' || tool === 'window' || tool === 'passage';

export interface ToolContext {
  tool: Tool;
  options: ToolOptions;
  plan: LevelPlan;
  /** So nah zählt als getroffen, in Millimetern im Plan. */
  reach: number;
  grid: number;
  /** Linien von Vorlagen in der Nähe des Zeigers. */
  underlay?: (pointer: Vec2) => (readonly [Vec2, Vec2])[];
  /** Name für einen neuen Raum. */
  roomName: string;
}

/** Wohin der Zeiger mit dem gewählten Werkzeug springt. */
export function aim(
  { tool, options, plan, reach, grid, underlay }: ToolContext,
  points: readonly Snap[],
  pointer: Vec2,
): Snap {
  if (tool === 'select' || isOpeningTool(tool)) return { point: pointer, kind: 'grid' };
  const own = points.map(({ point }) => point);
  return snap(plan, pointer, {
    reach,
    grid,
    underlay: underlay?.(pointer),
    target: tool === 'wall' && options.reference === 'axis' ? 'axes' : 'faces',
    ...(tool === 'wall' && { from: own.at(-1), own }),
  });
}

/** Der Befehl, den ein Klick an dieser Stelle abschließen würde. */
export function commandAt(
  context: ToolContext,
  points: readonly Snap[],
  target: Snap,
): Command | undefined {
  const { tool, options, plan } = context;
  const levelId = plan.level.id;
  if (tool === 'room') {
    const first = points[0];
    return first && roomCommand(context, first.point, target.point);
  }
  if (tool === 'wall') {
    const path = [...points.map(({ point }) => point), target.point];
    const walls = wallsFromPath(path, options.thickness, options.reference);
    if (walls.length === 0) return undefined;
    return { type: 'addWalls', levelId, walls: walls.map((wall) => ({ ...wall, id: newId() })) };
  }
  if (isOpeningTool(tool)) return openingCommand(context, tool, target.point);
  if (tool === 'dimension' && points.length >= 2) {
    const angle = angleFor(options.direction, points, target.point);
    return {
      type: 'addDimension',
      id: newId(),
      dimension: {
        levelId,
        points: points.map(({ point, anchor }): DimensionPoint => ({
          point,
          ...(anchor && { anchor }),
        })),
        angle,
        through: target.point,
      },
    };
  }
  return undefined;
}

function roomCommand(
  { plan, options, roomName }: ToolContext,
  a: Vec2,
  b: Vec2,
): Command | undefined {
  if (Math.abs(a[0] - b[0]) < 1 || Math.abs(a[1] - b[1]) < 1) return undefined;
  const at = vec.between(a, b, 0.5);
  const room = { id: newId(), name: roomName, at };
  const levelId = plan.level.id;
  const walls = wallsAroundRoom(plan, a, b, options.thickness);
  // Stehen schon alle Wände, fehlt nur der Raum selbst.
  return walls.length === 0
    ? { type: 'addRoom', levelId, ...room }
    : {
        type: 'addWalls',
        levelId,
        walls: walls.map((wall) => ({ ...wall, id: newId() })),
        room,
      };
}

function openingCommand(
  { plan, options, reach }: ToolContext,
  kind: OpeningTool,
  point: Vec2,
): Command | undefined {
  const hit = nearestWall(plan, point, reach);
  if (!hit) return undefined;
  const size = options.sizes[kind];
  const offset = fitOpening(plan, hit.wallId, hit.along, size.width, { step: 10 });
  if (offset === undefined) return undefined;
  return {
    type: 'addOpening',
    id: newId(),
    opening: {
      wallId: hit.wallId,
      kind,
      offset,
      ...size,
      // Die Tür geht zu der Seite auf, auf der der Zeiger steht.
      ...(kind === 'door' && { hinge: 'start', opensTo: hit.side }),
    },
  };
}

export function nearestWall(plan: LevelPlan, point: Vec2, reach: number) {
  let best: { wallId: string; along: number; side: 'left' | 'right'; away: number } | undefined;
  for (const [wallId, { wall, length }] of plan.walls) {
    const away = vec.distanceToSegment(point, wall.start, wall.end);
    if (away > wall.thickness / 2 + reach || away >= (best?.away ?? Infinity)) continue;
    const along = vec.projection(point, wall.start, wall.end) * length;
    const side =
      vec.cross(vec.minus(wall.end, wall.start), vec.minus(point, wall.start)) >= 0
        ? 'left'
        : 'right';
    best = { wallId, along, side, away };
  }
  return best;
}

/** Ohne feste Richtung entscheidet, auf welcher Seite der Punkte die Maßlinie liegen soll. */
function angleFor(direction: DimensionDirection, points: readonly Snap[], at: Vec2): number {
  if (direction === 'horizontal') return 0;
  if (direction === 'vertical') return 90;
  const [first, last] = [points[0]!.point, points.at(-1)!.point];
  if (direction === 'parallel') {
    const [x, y] = vec.minus(last, first);
    return Math.round(((Math.atan2(y, x) * 180) / Math.PI) * 1e6) / 1e6;
  }
  const size = [0, 1].map((axis) => {
    const values = points.map(({ point }) => point[axis]!);
    const [min, max] = [Math.min(...values), Math.max(...values)];
    return { extent: max - min, outside: Math.max(min - at[axis]!, at[axis]! - max, 0) };
  }) as [Extent, Extent];
  const [x, y] = size;
  if (x.extent < 1) return 90;
  if (y.extent < 1) return 0;
  if (x.outside !== y.outside) return y.outside > x.outside ? 0 : 90;
  return x.extent >= y.extent ? 0 : 90;
}
interface Extent {
  extent: number;
  outside: number;
}

/** Ein Klick setzt den nächsten Punkt oder schließt die Form ab. */
export function click(
  context: ToolContext,
  points: readonly Snap[],
  target: Snap,
): { points: Snap[]; command?: Command } {
  const { tool } = context;
  if (isOpeningTool(tool)) {
    const command = commandAt(context, points, target);
    return { points: [], ...(command && { command }) };
  }
  const same = (other: Snap | undefined) => other && vec.samePoint(other.point, target.point);
  if (tool === 'room') {
    if (points.length === 0) return { points: [target] };
    const command = commandAt(context, points, target);
    return command ? { points: [], command } : { points: [...points] };
  }
  if (tool === 'wall') {
    // Noch einmal auf den letzten Punkt beendet den Zug, zurück auf den ersten schließt ihn.
    const closes = points.length > 2 && same(points[0]);
    if (same(points.at(-1)) || closes) {
      const command = commandAt(context, points, target);
      return command ? { points: [], command } : { points: [...points] };
    }
    return { points: [...points, target] };
  }
  if (tool === 'dimension') {
    // Ecken sammeln, ein Klick daneben setzt die Maßlinie ab.
    if (target.kind === 'corner')
      return { points: points.some((point) => same(point)) ? [...points] : [...points, target] };
    const command = commandAt(context, points, target);
    return command ? { points: [], command } : { points: [...points] };
  }
  return { points: [] };
}

/** Getipptes Maß: bei der Wand die Länge, beim Raum Breite und Tiefe. */
export function typed(
  { tool, plan, reach }: ToolContext,
  points: readonly Snap[],
  pointer: Vec2,
  text: string,
  unit: 'mm' | 'cm' | 'm',
): { from?: Snap; target: Snap } | undefined {
  const snapOf = (point: Vec2): Snap => ({ point, kind: 'grid' });
  if (tool === 'wall') {
    const [last, size] = [points.at(-1), parseLength(text, unit)];
    if (!last || size === undefined || size <= 0) return undefined;
    return { target: snapOf(atDistance(last.point, pointer, size)) };
  }
  if (tool !== 'room') return undefined;
  const sizes = text.split(/\s*[x×*]\s*/i).map((part) => parseLength(part, unit));
  const [width, depth] = sizes;
  if (sizes.length !== 2 || !width || !depth || width < 0 || depth < 0) return undefined;
  // Ohne ersten Punkt beginnt ein leerer Plan im Ursprung, sonst am Zeiger.
  const from = points[0] ?? snapOf(plan.walls.size === 0 ? [0, 0] : pointer);
  // Steht der Zeiger noch auf der ersten Ecke, geht es nach rechts oben.
  const towards = vec.minus(pointer, from.point);
  const target = snapOf([
    from.point[0] + (towards[0]! < -reach ? -width : width),
    from.point[1] + (towards[1]! < -reach ? -depth : depth),
  ]);
  return { ...(points.length === 0 && { from }), target };
}

export type Grip = { kind: 'start' | 'end'; wallId: string } | ({ kind: 'body' } & Picked);

/** Der Befehl, der ein angefasstes Objekt vom Anfang der Bewegung bis hierher bringt. */
export function dragCommand(
  plan: LevelPlan,
  grip: Grip,
  from: Vec2,
  to: Vec2,
  snapped: Snap,
): Command | undefined {
  if (grip.kind !== 'body') {
    const wall = plan.walls.get(grip.wallId)?.wall;
    return (
      wall && {
        type: 'moveCorner',
        levelId: plan.level.id,
        from: wall[grip.kind],
        to: snapped.point,
      }
    );
  }
  const offset = vec.minus(to, from);
  if (grip.layer === 'walls') {
    const wall = plan.walls.get(grip.id)?.wall;
    if (!wall) return undefined;
    const normal = vec.leftOf(vec.unit(vec.minus(wall.end, wall.start)));
    const distance = Math.round(vec.dot(offset, normal) / 10) * 10;
    return distance === 0 ? undefined : { type: 'moveWall', id: grip.id, distance };
  }
  if (grip.layer === 'openings') {
    const opening = plan.openings.find(({ id }) => id === grip.id);
    const wall = opening && plan.walls.get(opening.wallId)?.wall;
    if (!wall) return undefined;
    const along = vec.dot(offset, vec.unit(vec.minus(wall.end, wall.start)));
    const center = opening.offset + opening.width / 2 + along;
    const place = { except: opening.id, step: 10 };
    const moved = fitOpening(plan, wall.id, center, opening.width, place);
    if (moved === undefined) return undefined;
    return { type: 'updateOpening', id: opening.id, changes: { offset: moved } };
  }
  if (grip.layer === 'furniture') {
    const body = plan.bodies.find(({ placement }) => placement.id === grip.id);
    return body && moveBody(plan, body, offset);
  }
  if (grip.layer === 'lights') {
    const light = plan.lights.find(({ id }) => id === grip.id);
    if (!light) return undefined;
    const [x, y, z] = light.position;
    const at = [x + offset[0], y + offset[1]].map((value) => Math.round(value / 10) * 10);
    if (at[0] === x && at[1] === y) return undefined;
    return { type: 'updateLight', id: light.id, changes: { position: [at[0]!, at[1]!, z] } };
  }
  const dimension = plan.dimensions.find(({ id }) => id === grip.id);
  if (!dimension) return undefined;
  const through = vec.plus(dimension.through, offset);
  return { type: 'updateDimension', id: dimension.id, changes: { through } };
}

/** So nah an einer Wand rückt ein Körper mit dem Rücken an sie heran. */
const WALL_REACH = 120;
/** So nah rastet er neben einem anderen Körper ein. */
const BODY_REACH = 80;

function moveBody(
  plan: LevelPlan,
  { placement, definition }: LevelPlan['bodies'][number],
  offset: Vec2,
): Command | undefined {
  const [x, y, z] = placement.transform.position;
  const round = (value: number) => Math.round(value / 10) * 10;
  const free: Vec2 = [x + offset[0], y + offset[1]];
  const wall = againstWall(plan, free, definition.size, WALL_REACH);
  const rotation = wall?.rotation ?? placement.transform.rotation;
  const near = wall?.point ?? free;
  const point = besideBody(plan, placement.id, near, rotation, BODY_REACH, wall !== undefined) ??
    wall?.point ?? [round(free[0]), round(free[1])];
  if (vec.samePoint(point, [x, y]) && rotation === placement.transform.rotation) return undefined;
  return {
    type: 'updatePlacement',
    id: placement.id,
    changes: { position: [point[0], point[1], z], rotation },
  };
}

/** Entfernt die Auswahl. Mehrere Wände verschwinden in einem Schritt. */
export function removeCommand({ layer, ids }: Selection): Command | undefined {
  const [id] = ids;
  if (id === undefined) return undefined;
  if (layer === 'walls') return { type: 'removeWalls', ids: [...ids] };
  if (layer === 'openings') return { type: 'removeOpening', id };
  if (layer === 'furniture') return { type: 'removePlacement', id };
  if (layer === 'lights') return { type: 'removeLight', id };
  return layer === 'rooms' ? { type: 'removeRoom', id } : { type: 'removeDimension', id };
}
export interface Selection {
  layer: Picked['layer'];
  ids: readonly string[];
}

/** Was ein Befehl neu anlegt, damit es danach ausgewählt ist. */
export function createdBy(command: Command): Selection | undefined {
  if (command.type === 'addRoom') return { layer: 'rooms', ids: [command.id] };
  if (command.type === 'addOpening') return { layer: 'openings', ids: [command.id] };
  if (command.type === 'addDimension') return { layer: 'dimensions', ids: [command.id] };
  if (command.type === 'addLight') return { layer: 'lights', ids: [command.id] };
  if (command.type === 'addBody' || command.type === 'repeatBody')
    return { layer: 'furniture', ids: [command.id] };
  if (command.type !== 'addWalls') return undefined;
  return command.room
    ? { layer: 'rooms', ids: [command.room.id] }
    : { layer: 'walls', ids: command.walls.map(({ id }) => id) };
}

/**
 * Führt einen Befehl probeweise aus. So zeigt die Vorschau genau das, was danach gilt. Umschließen
 * die Wände eines neuen Raums keine eigene Fläche, entstehen nur die Wände.
 */
export function tryOut(
  history: History,
  command: Command,
  at: string,
): { command: Command; document: ProjectDocument } | { error: CommandErrorCode } {
  try {
    return { command, document: execute(history, command, at).document };
  } catch (error) {
    if (!(error instanceof CommandError)) throw error;
    const noArea = error.code === 'no-region' || error.code === 'region-taken';
    if (noArea && command.type === 'addWalls' && command.room) {
      const walls: Command = { ...command };
      delete walls.room;
      return tryOut(history, walls, at);
    }
    return { error: error.code };
  }
}
