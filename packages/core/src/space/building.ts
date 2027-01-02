import type { Command, OpeningData } from '../document/commands';
import { execute, startHistory } from '../document/history';
import type { ProjectDocument } from '../document/schema';
import { planOfLevel, regionAt } from './plan';
import { dot, length, lineIntersection, minus, plus, times, unit, type Vec2 } from './vec';

export interface BuildingWall {
  start: Vec2;
  end: Vec2;
  thickness: number;
  height: number;
  openings: Omit<OpeningData, 'wallId'>[];
}
/** Ein Geschoss aus einem anderen Programm, in Millimetern. Höhen zählen ab seinem Fußboden. */
export interface BuildingLevel {
  name: string;
  elevation: number;
  height: number;
  walls: BuildingWall[];
  /** `at` ist ein Punkt im Raum. */
  rooms: { name: string; number?: string; at: Vec2 }[];
}

/** So weit darf eine Lücke zwischen zwei Wänden sein, zusätzlich zur halben Wanddicke. */
const GAP = 20;

/**
 * Andere Programme lassen Wände oft an der Außenkante der nächsten enden. Hier treffen sich die
 * Achsen. Darum rückt jedes Ende auf die Achse der Wand, an der es anliegt.
 */
export function joinWalls<T extends Pick<BuildingWall, 'start' | 'end' | 'thickness'>>(
  walls: readonly T[],
): T[] {
  const moved = (wall: T, end: 'start' | 'end'): Vec2 => {
    const point = wall[end];
    const other = wall[end === 'start' ? 'end' : 'start'];
    const outwards = unit(minus(point, other));
    let best: { point: Vec2; away: number } | undefined;
    for (const next of walls) {
      if (next === wall) continue;
      const direction = unit(minus(next.end, next.start));
      const hit = lineIntersection(point, outwards, next.start, direction);
      if (!hit) continue;
      const slant = Math.abs(outwards[0] * direction[1] - outwards[1] * direction[0]);
      // Bei sehr spitzen Winkeln läge der Schnittpunkt weit weg.
      if (slant < 0.2) continue;
      const reach = (next.thickness / 2 + GAP) / slant;
      const shift = dot(minus(hit, point), outwards);
      const along = dot(minus(hit, next.start), direction);
      const room = wall.thickness / 2 / slant + GAP;
      if (along < -room || along > length(minus(next.end, next.start)) + room) continue;
      if (Math.abs(shift) > reach || Math.abs(shift) >= (best?.away ?? Infinity)) continue;
      best = { point: hit, away: Math.abs(shift) };
    }
    return best ? (best.point.map((value) => Math.round(value * 1000) / 1000) as Vec2) : point;
  };
  return walls.map((wall) => {
    const [start, end] = [moved(wall, 'start'), moved(wall, 'end')];
    return length(minus(end, start)) < 1 ? wall : { ...wall, start, end };
  });
}

export interface BuildingImport {
  command: Command;
  /** Die neuen Geschosse, in der Reihenfolge der Eingabe. */
  levelIds: string[];
  /** Räume, um die keine geschlossene Wand liegt. Sie kommen nur als Eintrag ins Projekt. */
  openRooms: string[];
  /** Zu kurze Wände und Öffnungen ohne Platz. */
  skipped: number;
}

/** Ein einziger Schritt, der das ganze Gebäude anlegt. Ob er passt, zeigt schon die Probe hier. */
export function buildingCommand(
  document: ProjectDocument,
  levels: readonly BuildingLevel[],
  newId: () => string,
): BuildingImport {
  const at = new Date(0).toISOString();
  const commands: Command[] = [];
  const result: BuildingImport = {
    command: { type: 'together', commands },
    levelIds: [],
    openRooms: [],
    skipped: 0,
  };
  let history = startHistory(document);
  const run = (command: Command): boolean => {
    try {
      history = execute(history, command, at);
    } catch {
      return false;
    }
    commands.push(command);
    return true;
  };
  for (const level of levels) {
    const levelId = newId();
    const { name, elevation, height } = level;
    if (!run({ type: 'addLevel', id: levelId, name, elevation, height })) continue;
    result.levelIds.push(levelId);
    const walls = joinWalls(level.walls).map((wall) => ({ wall, id: newId() }));
    const fits = walls.filter(
      ({ wall: { start, end, thickness } }) =>
        length(minus(end, start)) >= 1 && thickness >= 10 && thickness <= 2000,
    );
    result.skipped += walls.length - fits.length;
    if (fits.length > 0)
      run({
        type: 'addWalls',
        levelId,
        walls: fits.map(({ id, wall: { start, end, thickness, height: top } }) => ({
          id,
          start,
          end,
          thickness,
          ...(Math.abs(top - height) > 1 && { height: top }),
        })),
      });
    for (const { wall, id } of fits) {
      const original = level.walls[walls.findIndex((entry) => entry.id === id)]!;
      // Die Achse kann jetzt früher beginnen. Öffnungen bleiben trotzdem an ihrem Ort.
      const direction = unit(minus(wall.end, wall.start));
      const shift = dot(minus(original.start, wall.start), direction);
      for (const opening of wall.openings) {
        const offset = Math.round((opening.offset + shift) * 1000) / 1000;
        const fits =
          offset >= -1 && offset + opening.width <= length(minus(wall.end, wall.start)) + 1;
        const added =
          fits &&
          run({
            type: 'addOpening',
            id: newId(),
            opening: { ...opening, offset, wallId: id },
          });
        if (!added) result.skipped += 1;
      }
    }
    for (const { name: room, number, at: point } of level.rooms) {
      const regions = planOfLevel(history.document, levelId)?.regions ?? [];
      const entry = { type: 'addRoom', levelId, name: room, ...(number && { number }) } as const;
      if (regionAt(regions, point) && run({ ...entry, id: newId(), at: point })) continue;
      if (run({ ...entry, id: newId() })) result.openRooms.push(room);
    }
  }
  return result;
}

/** Kleinstes Rechteck um Punkte, in beliebiger Drehung. Die erste Achse ist die längere. */
export function tightRectangle(
  points: readonly Vec2[],
): { start: Vec2; end: Vec2; thickness: number; filled: number } | undefined {
  const hull = convexHull(points);
  if (hull.length < 3) return undefined;
  let area = 0;
  for (let i = 1; i + 1 < hull.length; i += 1) {
    const [a, b] = [minus(hull[i]!, hull[0]!), minus(hull[i + 1]!, hull[0]!)];
    area += (a[0] * b[1] - a[1] * b[0]) / 2;
  }
  let best: { start: Vec2; end: Vec2; thickness: number; filled: number } | undefined;
  let smallest = Infinity;
  hull.forEach((from, i) => {
    const along = unit(minus(hull[(i + 1) % hull.length]!, from));
    const across: Vec2 = [-along[1], along[0]];
    const range = (axis: Vec2): [number, number] => {
      const values = hull.map((point) => dot(minus(point, from), axis));
      return [Math.min(...values), Math.max(...values)];
    };
    const [[x1, x2], [y1, y2]] = [range(along), range(across)];
    const size = (x2 - x1) * (y2 - y1);
    if (size >= smallest - 1e-6 || size <= 0) return;
    smallest = size;
    const at = (x: number, y: number) => plus(from, plus(times(along, x), times(across, y)));
    const long = x2 - x1 >= y2 - y1;
    const [xm, ym] = [(x1 + x2) / 2, (y1 + y2) / 2];
    best = {
      start: long ? at(x1, ym) : at(xm, y1),
      end: long ? at(x2, ym) : at(xm, y2),
      thickness: long ? y2 - y1 : x2 - x1,
      filled: area / size,
    };
  });
  return best;
}

/** Gegen den Uhrzeigersinn, ohne Punkte auf den Kanten. */
function convexHull(points: readonly Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly Vec2[]) => {
    const result: Vec2[] = [];
    for (const point of list) {
      while (result.length > 1) {
        const [a, b] = [result.at(-2)!, result.at(-1)!];
        const turn = (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
        if (turn > 1e-6) break;
        result.pop();
      }
      result.push(point);
    }
    return result.slice(0, -1);
  };
  return sorted.length < 3 ? [] : [...half(sorted), ...half(sorted.reverse())];
}
