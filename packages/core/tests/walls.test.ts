import { describe, expect, it } from 'vitest';
import {
  CommandError,
  copyDocument,
  locate,
  newId,
  openDocument,
  planOfLevel,
  redo,
  undo,
  validateDocument,
  vec,
  type Command,
  type History,
  type OpeningData,
  type Vec2,
} from '../src/index';
import { addLevel, AT, LEVEL, ROOM, run, start, uid } from './helpers';
import { generator } from './random';

const [SOUTH, EAST, NORTH, WEST, DIVIDER] = [uid(11), uid(12), uid(13), uid(14), uid(15)];
const DOOR = uid(21);
const T = 200;
/** Lichtes Maß 4200 × 3600 mm, Wände 200 mm außen herum. */
const corners: Vec2[] = [
  [-100, -100],
  [4300, -100],
  [4300, 3700],
  [-100, 3700],
];
const addReference: Command = {
  type: 'addWalls',
  levelId: LEVEL,
  walls: [SOUTH, EAST, NORTH, WEST].map((id, i) => ({
    id,
    start: corners[i]!,
    end: corners[(i + 1) % 4]!,
    thickness: T,
  })),
  room: { id: ROOM, name: 'Wohnen', at: [2000, 2000] },
};
const divide: Command = {
  type: 'addWalls',
  levelId: LEVEL,
  walls: [{ id: DIVIDER, start: [1500, -100], end: [1500, 3700], thickness: 100 }],
};
const door: OpeningData = {
  wallId: SOUTH,
  kind: 'door',
  offset: 1000,
  width: 885,
  height: 2010,
  sill: 0,
  hinge: 'start',
  opensTo: 'left',
};
const reference = () => run(start(), addLevel, addReference);
const plan = ({ document }: History) => planOfLevel(document, LEVEL)!;
const room = (history: History) => plan(history).rooms[0]!;
const codeOf = (action: () => unknown) => {
  try {
    action();
  } catch (error) {
    if (error instanceof CommandError) return error.code;
    throw error;
  }
  return undefined;
};

describe('Referenzraum', () => {
  it('4200 × 3600 mm ergeben genau 15,12 m²', () => {
    const { state, region } = room(reference());
    expect(state).toBe('closed');
    expect(region?.area).toBe(15_120_000);
    expect(region?.perimeter).toBe(15_600);
  });

  it('entsteht samt Wänden in einem Schritt und verschwindet in einem', () => {
    const done = reference();
    const undone = undo(done);
    expect(undone.document.entities).toMatchObject({ walls: {}, rooms: {} });
    expect(undone.document.requiredFeatures).toEqual([]);
    expect(redo(undone).document).toEqual(done.document);
  });

  it('ältere Programmversionen öffnen das Projekt nur zum Lesen', () => {
    expect(reference().document.requiredFeatures).toEqual(['floor-plan']);
    expect(openDocument(reference().document)).toMatchObject({ status: 'ok', unknownFeatures: [] });
  });

  it('eine Kopie behält Räume, Wände und Öffnungen in neuem Bezug', () => {
    const { document } = run(reference(), { type: 'addOpening', id: DOOR, opening: door });
    const copy = copyDocument(document, { number: '2027-002', title: 'Kopie', at: AT }, newId);
    expect(validateDocument(copy)).toEqual([]);
    const level = Object.keys(copy.entities.levels)[0]!;
    const copied = planOfLevel(copy, level)!;
    expect(copied.rooms[0]?.region?.area).toBe(15_120_000);
    expect(copied.openings).toHaveLength(1);
    expect(copied.problems).toEqual([]);
  });
});

describe('Ändern', () => {
  it('eine verschobene Wand nimmt ihre Nachbarn mit', () => {
    // Nach links in Laufrichtung: Die Südwand läuft nach rechts, links ist oben im Plan.
    const moved = run(reference(), { type: 'moveWall', id: SOUTH, distance: 600 });
    expect(room(moved).region?.area).toBe(4200 * 3000);
    expect(moved.document.entities.walls[EAST]?.start).toEqual([4300, 500]);
    expect(moved.document.entities.walls[WEST]?.end).toEqual([-100, 500]);
  });

  it('neben einer schrägen Wand gleitet die Ecke auf deren Flucht', () => {
    const slanted = run(reference(), {
      type: 'moveCorner',
      levelId: LEVEL,
      from: [4300, 3700],
      to: [5300, 3700],
    });
    const moved = run(slanted, { type: 'moveWall', id: NORTH, distance: 1900 });
    expect(moved.document.entities.walls[EAST]?.end).toEqual([4800, 1800]);
  });

  it('eine anstoßende Wand bleibt an der verschobenen', () => {
    const moved = run(reference(), divide, { type: 'moveWall', id: SOUTH, distance: -500 });
    expect(moved.document.entities.walls[DIVIDER]?.start).toEqual([1500, -600]);
    expect(plan(moved).regions).toHaveLength(2);
    expect(plan(moved).problems).toEqual([]);
  });

  it('die Wanddicke ändert die Fläche auf beiden Seiten der Achse', () => {
    const thicker = run(reference(), {
      type: 'updateWalls',
      ids: [EAST, WEST],
      changes: { thickness: 300 },
    });
    expect(room(thicker).region?.area).toBe(4100 * 3600);
  });

  it('weist unmögliche Maße ab', () => {
    const history = reference();
    const wall = (end: Vec2, thickness = 100): Command => ({
      type: 'addWalls',
      levelId: LEVEL,
      walls: [{ id: uid(50), start: [0, 0], end, thickness }],
    });
    expect(codeOf(() => run(history, wall([0, 0])))).toBe('invalid');
    expect(codeOf(() => run(history, wall([1000, 0], 0)))).toBe('invalid');
    expect(codeOf(() => run(history, wall([Number.NaN, 0])))).toBe('invalid');
    expect(codeOf(() => run(history, wall([2e6, 0])))).toBe('invalid');
    expect(codeOf(() => run(history, { type: 'removeLevel', id: LEVEL }))).toBe('in-use');
    // Die Ecke auf die Nachbarecke geschoben ließe eine Wand ohne Länge zurück.
    expect(
      codeOf(() =>
        run(history, { type: 'moveCorner', levelId: LEVEL, from: corners[0]!, to: corners[1]! }),
      ),
    ).toBe('invalid');
  });
});

describe('Räume', () => {
  it('teilt eine neue Wand den Raum, behält der größere Teil Name und Notiz', () => {
    const divided = run(reference(), divide);
    expect(room(divided).region?.area).toBe(2650 * 3600);
    expect(plan(divided).unassigned.map(({ area }) => area)).toEqual([1450 * 3600]);
  });

  it('fehlt eine Wand, ist der Raum offen und bekommt keinen fremden Umriss', () => {
    const second: Command = {
      type: 'addRoom',
      id: uid(31),
      levelId: LEVEL,
      name: 'Flur',
      at: [500, 500],
    };
    const removed = run(reference(), divide, second, { type: 'removeWalls', ids: [DIVIDER] });
    expect(plan(removed).regions).toHaveLength(1);
    expect(plan(removed).rooms.map(({ state }) => state)).toEqual(['open', 'open']);
    // Wer den Raum neu zuordnet, entscheidet selbst.
    const again = run(removed, { type: 'updateRoom', id: ROOM, changes: { at: [500, 500] } });
    expect(room(again).region?.area).toBe(15_120_000);
    // Und mit der alten Wand ist auch der alte Zustand wieder da.
    const healed = run(removed, divide);
    expect(plan(healed).rooms.map(({ state }) => state)).toEqual(['closed', 'closed']);
  });

  it('nimmt nur umschlossene Flächen, und jede nur einmal', () => {
    const history = reference();
    const add = (at: Vec2): Command => ({
      type: 'addRoom',
      id: uid(32),
      levelId: LEVEL,
      name: 'X',
      at,
    });
    expect(codeOf(() => run(history, add([9000, 0])))).toBe('no-region');
    expect(codeOf(() => run(history, add([-100, 1000])))).toBe('no-region');
    expect(codeOf(() => run(history, add([100, 100])))).toBe('region-taken');
  });

  it('auf einem anderen Geschoss verliert ein Raum seine Wände', () => {
    const other: Command = { ...addLevel, id: uid(40), name: 'Obergeschoss' } as Command;
    const moved = run(reference(), other, {
      type: 'updateRoom',
      id: ROOM,
      changes: { levelId: uid(40) },
    });
    expect(moved.document.entities.rooms[ROOM]).not.toHaveProperty('sides');
    expect(planOfLevel(moved.document, uid(40))?.rooms[0]?.state).toBe('undrawn');
  });
});

describe('Öffnungen', () => {
  const problems = (changes: Partial<OpeningData>, ...more: Command[]) =>
    plan(
      run(reference(), { type: 'addOpening', id: DOOR, opening: { ...door, ...changes } }, ...more),
    ).problems.map(({ code }) => code);

  it('meldet, was nicht in die Wand passt', () => {
    expect(problems({})).toEqual([]);
    expect(problems({ offset: 4000 })).toEqual(['opening-outside']);
    expect(problems({ offset: -10 })).toEqual(['opening-outside']);
    expect(problems({ offset: 50 })).toEqual(['opening-blocked']);
    expect(problems({ height: 2600 })).toEqual(['opening-too-high']);
    expect(problems({ offset: 1200 }, divide)).toEqual(['opening-blocked']);
    const second: Command = { type: 'addOpening', id: uid(22), opening: { ...door, offset: 1500 } };
    expect(problems({}, second)).toEqual(['opening-overlap', 'opening-overlap']);
  });

  it('verschwindet mit ihrer Wand und kommt mit ihr zurück', () => {
    const before = run(reference(), { type: 'addOpening', id: DOOR, opening: door });
    const removed = run(before, { type: 'removeWalls', ids: [SOUTH] });
    expect(removed.document.entities.openings).toEqual({});
    expect(undo(removed).document).toEqual(before.document);
  });

  it('braucht eine vorhandene Wand', () => {
    expect(
      codeOf(() =>
        run(reference(), { type: 'addOpening', id: DOOR, opening: { ...door, wallId: uid(99) } }),
      ),
    ).toBe('missing-reference');
  });
});

describe('Maße und Ebenen', () => {
  it('ein Maß an Wandecken folgt der Wand', () => {
    const add: Command = {
      type: 'addDimension',
      id: uid(60),
      dimension: {
        levelId: LEVEL,
        points: [
          { point: [0, 0], anchor: { wallId: WEST, end: 'end', side: 'left' } },
          { point: [4200, 0], anchor: { wallId: EAST, end: 'start', side: 'left' } },
        ],
        angle: 0,
        through: [0, -800],
      },
    };
    const width = (history: History) => {
      const current = plan(history);
      const [a, b] = current.dimensions[0]!.points.map((point) => locate(current, point));
      return vec.distance(a!, b!);
    };
    const history = run(reference(), add);
    expect(width(history)).toBe(4200);
    // Die Ostwand läuft nach oben, rechts davon liegt außen.
    expect(width(run(history, { type: 'moveWall', id: EAST, distance: -300 }))).toBe(4500);
    // Ohne Wand gilt der zuletzt gespeicherte Ort.
    expect(width(run(history, { type: 'removeWalls', ids: [EAST] }))).toBe(4200);
  });

  it('Ebenen lassen sich ausblenden und sperren, auch rückgängig', () => {
    const hidden = run(reference(), {
      type: 'setLayer',
      layer: 'walls',
      changes: { hidden: true },
    });
    expect(hidden.document.settings.layers).toEqual({ walls: { hidden: true, locked: false } });
    expect(validateDocument(hidden.document)).toEqual([]);
    expect(undo(hidden).document.settings).not.toHaveProperty('layers');
  });
});

it('dasselbe Dokument liefert dasselbe Ergebnis ohne neue Rechnung', () => {
  const history = reference();
  expect(plan(history)).toBe(plan(history));
  const renamed = run(history, { type: 'updateProject', changes: { title: 'Neu' } });
  expect(plan(renamed)).toBe(plan(history));
});

it('3000 zufällige Änderungen bleiben gültig und lassen sich zurücknehmen', () => {
  const random = generator(99);
  const int = (max: number) => Math.floor(random() * max);
  const pick = <V>(list: V[]): V | undefined => list[int(list.length)];
  let history = reference();
  const initial = history.document;
  let next = 5000;
  let [done, rejected, steps] = [0, 0, 0];
  while (done + rejected < 3000) {
    const { entities } = history.document;
    const walls = Object.values(entities.walls);
    const wall = pick(walls);
    const somewhere = (): Vec2 => [int(90) * 100, int(70) * 100];
    const command: Command | undefined =
      (
        [
          () => {
            const [a, b] = [pick(walls), pick(walls)];
            const at = ({ start, end }: { start: Vec2; end: Vec2 }) =>
              vec.between(start, end, pick([0, 0.25, 0.5, 1])!);
            return {
              type: 'addWalls',
              levelId: LEVEL,
              walls: [
                {
                  id: uid(next++),
                  start: a && int(3) ? at(a) : somewhere(),
                  end: b && int(3) ? at(b) : somewhere(),
                  thickness: 60 + int(300),
                },
              ],
            };
          },
          () => wall && { type: 'moveWall', id: wall.id, distance: int(2000) - 1000 },
          () => wall && { type: 'moveCorner', levelId: LEVEL, from: wall.start, to: somewhere() },
          () => wall && walls.length > 12 && { type: 'removeWalls', ids: [wall.id] },
          () =>
            wall && {
              type: 'addOpening',
              id: uid(next++),
              opening: { ...door, wallId: wall.id, offset: int(4000) },
            },
          () => {
            const opening = pick(Object.keys(entities.openings));
            return opening && { type: 'removeOpening', id: opening };
          },
          () => ({ type: 'addRoom', id: uid(next++), levelId: LEVEL, name: 'R', at: somewhere() }),
          () => {
            const id = pick(Object.keys(entities.rooms));
            return id && { type: 'removeRoom', id };
          },
        ] as (() => Command | undefined | false | '')[]
      )[int(8)]!() || undefined;
    if (!command) continue;
    try {
      const after = run(history, command);
      if (after !== history) steps++;
      history = after;
      done++;
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
      rejected++;
    }
    const current = plan(history);
    for (const { area, polygon } of current.regions) {
      if (!(area > 0) || polygon.flat().some((value) => !Number.isFinite(value)))
        throw new Error(`Ungültige Fläche nach ${JSON.stringify(command)}`);
    }
    const taken = current.rooms.flatMap(({ region }) => region ?? []);
    expect(new Set(taken).size).toBe(taken.length);
  }
  expect(steps).toBeGreaterThan(1500);
  expect(validateDocument(history.document)).toEqual([]);
  while (history.undoable && steps-- > 0) history = undo(history);
  expect(history.document).toEqual(initial);
}, 60_000);
