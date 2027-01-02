import { describe, expect, it } from 'vitest';
import {
  adjustUnderlay,
  placeUnderlay,
  underlayToPlan,
  vec,
  type UnderlayPlace,
  buildingCommand,
  execute,
  joinWalls,
  openDocument,
  planOfLevel,
  snap,
  tightRectangle,
  undo,
  type BuildingLevel,
  type Command,
  type Vec2,
} from '../src/index';
import { addLevel, LATER, LEVEL, run, start, uid } from './helpers';

const ids = () => {
  let next = 1000;
  return () => uid((next += 1));
};
const wall = (
  start: Vec2,
  end: Vec2,
  openings: BuildingLevel['walls'][number]['openings'] = [],
) => ({
  start,
  end,
  thickness: 200,
  height: 2500,
  openings,
});

/** Außen 5,20 x 4,20 m. Die kurzen Wände enden an der Innenkante der langen. */
const LEVELS: BuildingLevel[] = [
  {
    name: 'EG',
    elevation: 0,
    height: 2500,
    walls: [
      wall([0, 100], [5200, 100]),
      wall(
        [5100, 200],
        [5100, 4000],
        [{ kind: 'window', offset: 800, width: 1000, height: 1200, sill: 900 }],
      ),
      wall([5200, 4100], [0, 4100]),
      wall([100, 4000], [100, 200]),
    ],
    rooms: [
      { name: 'Wohnen', number: '0.1', at: [2000, 2000] },
      { name: 'Garten', at: [9000, 9000] },
    ],
  },
];

describe('Gebäude aus einem anderen Programm', () => {
  it('verbindet Wände, die an der Kante der nächsten enden', () => {
    const joined = joinWalls(LEVELS[0]!.walls);
    expect(joined[1]).toMatchObject({ start: [5100, 100], end: [5100, 4100] });
    expect(joined[0]).toMatchObject({ start: [100, 100], end: [5100, 100] });
  });

  it('lässt freie Enden stehen', () => {
    const free = [wall([0, 0], [1000, 0]), wall([3000, 500], [3000, 2000])];
    expect(joinWalls(free)).toEqual(free);
  });

  it('legt alles in einem Schritt an und nimmt es in einem zurück', () => {
    const before = start();
    const { command, levelIds, openRooms, skipped } = buildingCommand(
      before.document,
      LEVELS,
      ids(),
    );
    const after = execute(before, command, LATER);
    const plan = planOfLevel(after.document, levelIds[0]!)!;
    expect(plan.regions).toHaveLength(1);
    expect(openRooms).toEqual(['Garten']);
    expect(skipped).toBe(0);
    const rooms = Object.values(after.document.entities.rooms);
    expect(rooms.map(({ name }) => name).sort()).toEqual(['Garten', 'Wohnen']);
    // Die Achse beginnt jetzt 100 mm früher, das Fenster bleibt an seinem Ort.
    expect(Object.values(after.document.entities.openings)).toMatchObject([
      { kind: 'window', offset: 900, width: 1000, sill: 900 },
    ]);
    expect(undo(after).document).toEqual(before.document);
  });

  it('meldet Öffnungen, die nicht in die Wand passen', () => {
    const levels = [
      {
        ...LEVELS[0]!,
        walls: [
          wall(
            [0, 0],
            [1000, 0],
            [{ kind: 'door', offset: 900, width: 5000, height: 2000, sill: 0 }],
          ),
        ],
        rooms: [],
      },
    ];
    expect(buildingCommand(start().document, levels, ids()).skipped).toBe(1);
  });

  it('führt mehrere Befehle ganz oder gar nicht aus', () => {
    const before = start();
    const bad: Command = { type: 'removeView', id: uid(77) };
    expect(() => execute(before, { type: 'together', commands: [addLevel, bad] }, LATER)).toThrow();
    expect(before.document.entities.levels).toEqual({});
  });

  it('findet das engste Rechteck in jeder Drehung', () => {
    for (const degrees of [0, 17, 90, 133]) {
      const angle = (degrees * Math.PI) / 180;
      const turn = ([x, y]: Vec2): Vec2 => [
        x * Math.cos(angle) - y * Math.sin(angle) + 300,
        x * Math.sin(angle) + y * Math.cos(angle) - 50,
      ];
      const corners: Vec2[] = [
        [0, 0],
        [4000, 0],
        [4000, 240],
        [0, 240],
        [2000, 240],
        [1000, 100],
      ];
      const found = tightRectangle(corners.map(turn))!;
      expect(found.thickness).toBeCloseTo(240, 6);
      expect(Math.hypot(found.end[0] - found.start[0], found.end[1] - found.start[1])).toBeCloseTo(
        4000,
        6,
      );
      expect(found.filled).toBeCloseTo(1, 9);
    }
    expect(
      tightRectangle([
        [0, 0],
        [1, 1],
        [2, 2],
      ]),
    ).toBeUndefined();
  });
});

describe('Vorlagen zum Nachzeichnen', () => {
  const addUnderlay: Extract<Command, { type: 'addUnderlay' }> = {
    type: 'addUnderlay',
    id: uid(50),
    underlay: {
      levelId: LEVEL,
      name: 'Bestand',
      kind: 'dxf',
      sha256: 'b'.repeat(64),
      position: [0, 0],
      rotation: 0,
      scale: 1,
      opacity: 0.5,
      hidden: false,
      hiddenLayers: [],
    },
  };

  it('kommen ins Projekt, lassen sich ändern und entfernen', () => {
    const added = run(start(), addLevel, addUnderlay);
    expect(added.document.requiredFeatures).toContain('underlays');
    expect(openDocument(added.document)).toMatchObject({ status: 'ok', unknownFeatures: [] });
    const moved = run(added, {
      type: 'updateUnderlay',
      id: uid(50),
      changes: { scale: 10, hiddenLayers: ['Möbel'] },
    });
    expect(moved.document.entities.underlays[uid(50)]).toMatchObject({ scale: 10 });
    const gone = run(moved, { type: 'removeUnderlay', id: uid(50) });
    expect(gone.document.entities.underlays).toEqual({});
  });

  it('dürfen aus einem Lageplan mit Landeskoordinaten stammen', () => {
    const far: Command = {
      ...addUnderlay,
      underlay: { ...addUnderlay.underlay, origin: [3_450_000_000, 5_800_000_000] },
    };
    expect(run(start(), addLevel, far).document.entities.underlays[uid(50)]!.origin).toEqual([
      3_450_000_000, 5_800_000_000,
    ]);
  });

  it('brauchen ein Geschoss und einen gültigen Maßstab', () => {
    expect(() => run(start(), addUnderlay)).toThrow();
    expect(() =>
      run(start(), addLevel, addUnderlay, {
        type: 'updateUnderlay',
        id: uid(50),
        changes: { scale: 0 },
      }),
    ).toThrow();
  });

  it('halten ihr Geschoss fest', () => {
    expect(() => run(start(), addLevel, addUnderlay, { type: 'removeLevel', id: LEVEL })).toThrow();
  });
});

describe('Fang auf Vorlagen', () => {
  const plan = () => planOfLevel(run(start(), addLevel).document, LEVEL)!;
  const line: [Vec2, Vec2] = [
    [0, 0],
    [1000, 0],
  ];
  it('trifft Endpunkte und Linien', () => {
    expect(
      snap(plan(), [5, 8], { target: 'axes', reach: 20, grid: 0, underlay: [line] }),
    ).toMatchObject({
      point: [0, 0],
      kind: 'underlay',
    });
    const onLine = snap(plan(), [433, 8], { target: 'axes', reach: 20, grid: 0, underlay: [line] });
    expect(onLine?.kind).toBe('underlay');
    expect(onLine?.point[1]).toBeCloseTo(0, 9);
  });
});

describe('Lage einer Vorlage', () => {
  it('bleibt am eigenen Nullpunkt, außer bei weit entfernten Lageplänen', () => {
    expect(placeUnderlay({ min: [-500, 0], max: [9000, 7000] }, 1).origin).toBeUndefined();
    const far = placeUnderlay({ min: [3_450_000, 5_800_000], max: [3_450_020, 5_800_015] }, 1000);
    expect(underlayToPlan(far, [3_450_001, 5_800_002])).toEqual([1000, 2000]);
  });

  it('richtet sich nach zwei Punkten, der erste bleibt liegen', () => {
    let place: UnderlayPlace = { position: [100, 50], rotation: 30, scale: 2 };
    const [a, b]: [Vec2, Vec2] = [
      [10, 20],
      [400, 250],
    ];
    const shown = () => [underlayToPlan(place, a), underlayToPlan(place, b)] as const;
    const first = underlayToPlan(place, a);

    place = { ...place, ...adjustUnderlay(place, { kind: 'scale', length: 3600 }, ...shown()) };
    expect(vec.distance(...shown())).toBeCloseTo(3600, 2);
    place = { ...place, ...adjustUnderlay(place, { kind: 'straighten' }, ...shown()) };
    const [start, end] = shown();
    expect(Math.min(Math.abs(end[0] - start[0]), Math.abs(end[1] - start[1]))).toBeCloseTo(0, 2);
    expect(start[0]).toBeCloseTo(first[0], 2);
    expect(start[1]).toBeCloseTo(first[1], 2);

    place = { ...place, ...adjustUnderlay(place, { kind: 'move' }, start, [0, 0]) };
    expect(underlayToPlan(place, a)[0]).toBeCloseTo(0, 2);
    expect(adjustUnderlay(place, { kind: 'move' }, [1, 1], [1, 1])).toBeUndefined();
  });
});
