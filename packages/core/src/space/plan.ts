import { FormulaError } from '../furniture/formula';
import { partsOf, type Furniture, type Part } from '../furniture/parts';
import type {
  Definition,
  Dimension,
  DimensionPoint,
  Level,
  Light,
  Opening,
  Placement,
  Point3,
  ProjectDocument,
  Room,
  Wall,
} from '../document/schema';
import { analyzeWalls, type PlanAnalysis, type Region, type WallSide } from './analyze';
import { contains, leftOf, minus, plus, times, unit, type Vec2 } from './vec';

export interface RoomPlan {
  room: Room;
  /** `undrawn`: nur als Eintrag angelegt. `open`: Eine begrenzende Wand fehlt oder steht anders. */
  state: 'undrawn' | 'open' | 'closed';
  region?: Region;
}
export interface LevelPlan extends PlanAnalysis {
  level: Level;
  openings: Opening[];
  rooms: RoomPlan[];
  /** Umschlossene Flächen, zu denen kein Raum gehört. */
  unassigned: Region[];
  dimensions: Dimension[];
  bodies: BodyPlan[];
  /** Einzelne Leuchten. */
  lights: Light[];
  /** Alles, was leuchtet: einzelne Leuchten und die Lichtquellen in aufgestellten Körpern. */
  lamps: Light[];
}
/** Ein aufgestellter Körper mit seinem Umriss am Boden. */
export interface BodyPlan {
  placement: Placement;
  definition: Definition;
  footprint: Vec2[];
  /** Teile eines Möbels. Fehlen sie dort, geht eine seiner Regeln nicht auf. */
  parts?: Part[];
}

type Entities = ProjectDocument['entities'];
const TABLES = [
  'levels',
  'walls',
  'openings',
  'rooms',
  'dimensions',
  'placements',
  'definitions',
  'lights',
] as const;
const cache = new WeakMap<object, { entities: Entities; plan: LevelPlan }>();

/** Alles Abgeleitete eines Geschosses. Ohne Änderung kommt dasselbe Ergebnis zurück. */
export function planOfLevel(document: ProjectDocument, levelId: string): LevelPlan | undefined {
  const { entities } = document;
  const level = Object.hasOwn(entities.levels, levelId) ? entities.levels[levelId] : undefined;
  if (!level) return undefined;
  const known = cache.get(level);
  if (known && TABLES.every((table) => known.entities[table] === entities[table]))
    return known.plan;

  const walls = wallsOf(entities, levelId);
  const ids = new Set(walls.map(({ id }) => id));
  const openings = Object.values(entities.openings).filter(({ wallId }) => ids.has(wallId));
  const same = known && known.entities.walls === entities.walls;
  const analysis =
    same && known.entities.openings === entities.openings
      ? known.plan
      : analyzeWalls(
          walls.map((wall) => ({ ...wall, height: wall.height ?? level.height })),
          openings,
        );
  const rooms = Object.values(entities.rooms).filter((room) => room.levelId === levelId);
  const assigned = assignRooms(analysis.regions, rooms);
  const used = new Set(assigned.map(({ region }) => region));
  const bodies = bodiesOf(entities, levelId);
  const lights = Object.values(entities.lights).filter((light) => light.levelId === levelId);
  const plan: LevelPlan = {
    walls: analysis.walls,
    joints: analysis.joints,
    regions: analysis.regions,
    outlines: analysis.outlines,
    problems: analysis.problems,
    level,
    openings,
    rooms: assigned,
    unassigned: analysis.regions.filter((region) => !used.has(region)),
    dimensions: Object.values(entities.dimensions).filter((item) => item.levelId === levelId),
    bodies,
    lights,
    lamps: [...lights, ...bodies.flatMap(lampOf)],
  };
  cache.set(level, { entities, plan });
  return plan;
}

function bodiesOf(entities: Entities, levelId: string): BodyPlan[] {
  return Object.values(entities.placements).flatMap((placement) => {
    const { ref } = placement;
    // Produkte aus der Bibliothek folgen in Phase 6, sie bringen ihre Maße selbst mit.
    const definition =
      'definitionId' in ref && Object.hasOwn(entities.definitions, ref.definitionId)
        ? entities.definitions[ref.definitionId]
        : undefined;
    if (!definition || placement.levelId !== levelId) return [];
    const parts = definition.kind === 'furniture' ? safeParts(definition) : undefined;
    const footprint = footprintOf(placement.transform, definition.size);
    return [{ placement, definition, footprint, ...(parts && { parts }) }];
  });
}

/** Das Licht eines Körpers, mit der Kennung seiner Platzierung. */
function lampOf({ placement, definition }: BodyPlan): Light[] {
  if (!('light' in definition) || !definition.light) return [];
  const { height, ...light } = definition.light;
  const [x, y, z] = placement.transform.position;
  const { id, levelId, createdAt, updatedAt } = placement;
  const name = placement.name ?? definition.name;
  const common = { id, type: 'light', levelId, name, createdAt, updatedAt } as const;
  return [{ ...common, ...light, position: [x, y, z + height] }];
}

/** Geprüft wird beim Ändern. Eine fremde Datei kann trotzdem eine unlösbare Regel enthalten. */
function safeParts(furniture: Furniture): Part[] | undefined {
  try {
    return partsOf(furniture);
  } catch (error) {
    if (error instanceof FormulaError) return undefined;
    throw error;
  }
}

/**
 * Umriss eines Körpers, dessen Ort die Mitte seiner Grundfläche ist, oder eines Teils davon. Ein
 * Teil zählt ab der Ecke links vorn.
 */
export function footprintOf(
  { position, rotation }: Placement['transform'],
  [width, depth]: readonly [number, number, number],
  part: Pick<Part, 'origin' | 'size'> = { origin: [0, 0, 0], size: [width, depth, 0] },
): Vec2[] {
  const [cos, sin] = turnOf(rotation);
  return (
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const
  ).map(([i, j]): Vec2 => {
    const x = part.origin[0] + part.size[0] * i - width / 2;
    const y = part.origin[1] + part.size[1] * j - depth / 2;
    return [position[0] + x * cos - y * sin, position[1] + x * sin + y * cos];
  });
}

/** Kosinus und Sinus, genau bei Vielfachen von 90 Grad: Sonst berührt ein Schrank die Wand nur fast. */
export function turnOf(degrees: number): [cos: number, sin: number] {
  const angle = (degrees * Math.PI) / 180;
  return [Math.cos(angle), Math.sin(angle)].map((value) =>
    Math.abs(value - Math.round(value)) < 1e-12 ? Math.round(value) : value,
  ) as [number, number];
}

/** Bringt eine Stelle des Körpers, gezählt ab seiner Ecke links vorn unten, ins Geschoss. */
export function placeAt(
  { position, rotation }: Placement['transform'],
  [width, depth]: readonly [number, number, number],
): (point: Point3) => Point3 {
  const [cos, sin] = turnOf(rotation);
  return ([px, py, pz]) => {
    const [x, y] = [px - width / 2, py - depth / 2];
    return [position[0] + x * cos - y * sin, position[1] + x * sin + y * cos, position[2] + pz];
  };
}

export const wallsOf = (entities: Entities, levelId: string): Wall[] =>
  Object.values(entities.walls).filter((wall) => wall.levelId === levelId);

const keyOf = (sides: readonly WallSide[]): string =>
  sides
    .map(({ wallId, side }) => `${wallId}:${side}`)
    .sort()
    .join();

function assignRooms(regions: readonly Region[], rooms: readonly Room[]): RoomPlan[] {
  const byKey = new Map(regions.map((region) => [keyOf(region.sides), region]));
  return rooms.map((room) => {
    if (!room.sides) return { room, state: 'undrawn' };
    const key = keyOf(room.sides);
    const region = byKey.get(key);
    if (!region) return { room, state: 'open' };
    byKey.delete(key);
    return { room, state: 'closed', region };
  });
}

/**
 * Räume, deren Wandseiten nicht mehr genau passen, aber überwiegend. Das ist der Fall, wenn eine
 * neue Wand den Raum teilt oder eine verschobene jetzt woanders anstößt. Der größere gemeinsame
 * Teil behält den Raum. Passt weniger als die Hälfte, bleibt er offen.
 */
export function adoptRegions(
  regions: readonly Region[],
  rooms: readonly Room[],
): { id: string; sides: WallSide[] }[] {
  const assigned = assignRooms(regions, rooms);
  const taken = new Set(assigned.map(({ region }) => region));
  const candidates = assigned
    .filter(({ state }) => state === 'open')
    .flatMap(({ room }) => {
      const own = new Set(room.sides!.map(({ wallId, side }) => `${wallId}:${side}`));
      return regions
        .filter((region) => !taken.has(region))
        .map((region) => {
          const shared = region.sides.filter(({ wallId, side }) => own.has(`${wallId}:${side}`));
          const all = own.size + region.sides.length - shared.length;
          return { room, region, score: shared.length / all };
        });
    })
    .filter(({ score }) => score >= 0.5)
    .sort((a, b) => b.score - a.score || b.region.area - a.region.area);
  const result: { id: string; sides: WallSide[] }[] = [];
  for (const { room, region } of candidates) {
    if (taken.has(region) || result.some(({ id }) => id === room.id)) continue;
    taken.add(region);
    result.push({ id: room.id, sides: region.sides.map((side) => ({ ...side })) });
  }
  return result;
}

/** Die umschlossene Fläche an dieser Stelle. In einer Wand oder draußen gibt es keine. */
export const regionAt = (regions: readonly Region[], point: Vec2): Region | undefined =>
  regions.find(
    ({ polygon, holes }) =>
      contains(polygon, point) && !holes.some((hole) => contains(hole, point)),
  );

/** Wo ein Maßpunkt gerade liegt. Gibt es Wand oder Öffnung nicht mehr, gilt der alte Ort. */
export function locate(plan: LevelPlan, { point, anchor }: DimensionPoint): Vec2 {
  if (!anchor) return point;
  if ('wallId' in anchor)
    return plan.walls.get(anchor.wallId)?.corners?.[anchor.end][anchor.side] ?? point;
  const opening = plan.openings.find(({ id }) => id === anchor.openingId);
  const wall = opening && plan.walls.get(opening.wallId)?.wall;
  if (!wall) return point;
  const along = opening.offset + (anchor.edge === 'end' ? opening.width : 0);
  return wallPoint(wall, along, anchor.side);
}

/** Punkt auf der Wandseite oder, ohne Seite, auf der Achse. */
export function wallPoint(wall: Wall, along: number, side?: WallSide['side']): Vec2 {
  const direction = unit(minus(wall.end, wall.start));
  const onAxis = plus(wall.start, times(direction, along));
  if (!side) return onAxis;
  return plus(
    onAxis,
    times(leftOf(direction), side === 'left' ? wall.thickness / 2 : -wall.thickness / 2),
  );
}
