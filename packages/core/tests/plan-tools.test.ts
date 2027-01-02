import { describe, expect, it } from 'vitest';
import {
  atDistance,
  boundsOf,
  drawPlan,
  fitOpening,
  formatArea,
  formatLength,
  parseLength,
  pick,
  planOfLevel,
  snap,
  vec,
  wallsAroundRoom,
  wallsFromPath,
  type Command,
  type History,
  type Shape,
  type SnapOptions,
  type Vec2,
  type WallDraft,
} from '../src/index';
import { addLevel, LEVEL, run, start, uid } from './helpers';

let next = 100;
const add = (history: History, walls: WallDraft[]): History =>
  run(history, {
    type: 'addWalls',
    levelId: LEVEL,
    walls: walls.map((wall) => ({ ...wall, id: uid(next++) })),
  });
const empty = () => run(start(), addLevel);
const plan = ({ document }: History) => planOfLevel(document, LEVEL)!;
const areas = (history: History) => plan(history).regions.map(({ area }) => Math.round(area));
const reference = () => add(empty(), wallsAroundRoom(undefined, [0, 0], [4200, 3600], 200));
const wallAt = (history: History, x: number, y: number) =>
  [...plan(history).walls.values()].find(
    ({ wall }) => vec.distanceToSegment([x, y], wall.start, wall.end) < 1,
  )!.wall;

describe('Längen', () => {
  it('liest, was man tippt', () => {
    const cases: [string, number | undefined][] = [
      ['4200', 4200],
      ['4,2 m', 4200],
      ['4.2m', 4200],
      ['420 cm', 4200],
      ['88,5 cm', 885],
      ['4.200', 4200],
      ['1.234.567,5', 1_234_567.5],
      [',5 m', 500],
      ['-300', -300],
      ['', undefined],
      ['vier', undefined],
      ['4,2,1', undefined],
      ['1e9', undefined],
    ];
    for (const [text, mm] of cases) expect(parseLength(text, 'mm'), text).toBe(mm);
    expect(parseLength('420', 'cm')).toBe(4200);
    expect(parseLength('4,2', 'm')).toBe(4200);
  });

  it('schreibt sie, wie sie auf Plänen stehen', () => {
    expect([4200, 885, 1234.4].map((mm) => formatLength(mm, 'mm'))).toEqual([
      '4200',
      '885',
      '1234',
    ]);
    expect([4200, 885, 12.34].map((mm) => formatLength(mm, 'cm'))).toEqual(['420', '88,5', '1,2']);
    expect([4200, 885, 4000].map((mm) => formatLength(mm, 'm'))).toEqual(['4,20', '0,885', '4,00']);
    expect(formatLength(-0.1, 'mm')).toBe('0');
    expect(formatArea(15_120_000)).toBe('15,12 m²');
    expect(formatArea(9_999_999)).toBe('10,00 m²');
  });
});

describe('Wände aus einer Eingabe', () => {
  it('ein Raum bekommt genau seine lichten Maße', () => {
    expect(areas(reference())).toEqual([15_120_000]);
    // Gleich, in welche Richtung das Rechteck aufgezogen wird.
    expect(areas(add(empty(), wallsAroundRoom(undefined, [4200, 3600], [0, 0], 115)))).toEqual([
      15_120_000,
    ]);
  });

  it('der Nachbarraum nutzt die vorhandene Wand', () => {
    const first = reference();
    const same = add(first, wallsAroundRoom(plan(first), [4400, 0], [7400, 3600], 115));
    expect(plan(same).walls.size).toBe(7);
    expect(areas(same).sort()).toEqual([10_800_000, 15_120_000]);
    expect(plan(same).problems).toEqual([]);
    // Auch wenn er kürzer oder länger ist als der erste.
    for (const [low, high] of [
      [500, 3000],
      [0, 6000],
      [-2000, 3600],
      [-1000, 5000],
    ] as const) {
      const both = add(first, wallsAroundRoom(plan(first), [4400, low], [7400, high], 115));
      expect(
        areas(both).sort((a, b) => a - b),
        `${low} bis ${high}`,
      ).toEqual([3000 * (high - low), 15_120_000].sort((a, b) => a - b));
      expect(plan(both).problems).toEqual([]);
    }
  });

  it('ein Linienzug auf der Innenseite ergibt das gezeichnete lichte Maß', () => {
    const path: Vec2[] = [
      [0, 0],
      [4200, 0],
      [4200, 3600],
      [0, 3600],
      [0, 0],
    ];
    expect(areas(add(empty(), wallsFromPath(path, 240, 'left')))).toEqual([15_120_000]);
    expect(areas(add(empty(), wallsFromPath([...path].reverse(), 240, 'right')))).toEqual([
      15_120_000,
    ]);
    expect(areas(add(empty(), wallsFromPath(path, 240, 'axis')))).toEqual([3960 * 3360]);
  });

  it('doppelt geklickte Punkte stören nicht', () => {
    const path: Vec2[] = [
      [0, 0],
      [0, 0],
      [1000, 0],
      [1000, 0],
    ];
    expect(wallsFromPath(path, 100, 'axis')).toEqual([
      { start: [0, 0], end: [1000, 0], thickness: 100 },
    ]);
    expect(wallsFromPath([[0, 0]], 100, 'axis')).toEqual([]);
  });

  it('eine Öffnung rutscht in den freien Abschnitt', () => {
    const history = reference();
    const south = wallAt(history, 2000, -100);
    const fit = (center: number, width: number) =>
      fitOpening(plan(history), south.id, center, width);
    // Die Achse beginnt bei −100, die lichte Ecke liegt 200 weiter.
    expect(fit(2000, 1000)).toBe(1500);
    expect(fit(0, 1000)).toBe(200 - 100);
    expect(fit(9000, 1000)).toBe(4400 - 100 - 1000);
    expect(fit(2000, 5000)).toBeUndefined();
  });
});

describe('Fang', () => {
  const options = (more: Partial<SnapOptions> = {}): SnapOptions => ({
    reach: 50,
    target: 'axes',
    grid: 100,
    ...more,
  });
  const at = (pointer: Vec2, more: Partial<SnapOptions> = {}) =>
    snap(plan(reference()), pointer, options(more));

  it('benennt Ende, Mitte, Achse, Lot, Ausrichtung und Raster', () => {
    expect(at([-80, -120])).toMatchObject({ kind: 'end', point: [-100, -100] });
    expect(at([2120, -90])).toMatchObject({ kind: 'middle', point: [2100, -100] });
    expect(at([1234, -70])).toMatchObject({ kind: 'axis', point: [1234, -100] });
    expect(at([1020, -70], { from: [1000, 1500] })).toMatchObject({
      kind: 'perpendicular',
      point: [1000, -100],
    });
    expect(at([2960, 1480], { from: [1000, 1500] })).toMatchObject({
      kind: 'aligned',
      point: [3000, 1500],
      guide: [1000, 1500],
    });
    expect(at([1033, 1322])).toMatchObject({ kind: 'grid', point: [1000, 1300] });
    expect(at([1033, 1322], { grid: 0 })).toMatchObject({ point: [1033, 1322] });
  });

  it('findet für lichte Maße die sichtbaren Ecken, mit Anker', () => {
    const corner = at([20, -10], { target: 'faces' });
    expect(corner).toMatchObject({ kind: 'corner', point: [0, 0] });
    expect(corner.anchor).toHaveProperty('wallId');
    expect(at([1234, 20], { target: 'faces' })).toMatchObject({ kind: 'face', point: [1234, 0] });
  });

  it('arbeitet auch ohne Wände', () => {
    expect(snap(undefined, [12, 88], options())).toEqual({ kind: 'grid', point: [0, 100] });
  });

  it('setzt ein getipptes Maß in Zeigerrichtung ab', () => {
    expect(atDistance([100, 100], [400, 500], 1000)).toEqual([700, 900]);
    expect(atDistance([100, 100], [100, 100], 1000)).toEqual([1100, 100]);
  });
});

describe('Zeichnung', () => {
  const withOpenings = () => {
    const history = reference();
    const [south, east] = [wallAt(history, 2000, -100), wallAt(history, 4300, 1000)];
    const door: Command = {
      type: 'addOpening',
      id: uid(70),
      opening: {
        wallId: south.id,
        kind: 'door',
        offset: 1000,
        width: 1000,
        height: 2010,
        sill: 0,
        hinge: 'start',
        opensTo: 'left',
      },
    };
    const window: Command = {
      type: 'addOpening',
      id: uid(71),
      opening: {
        wallId: east.id,
        kind: 'window',
        offset: 1000,
        width: 1200,
        height: 1300,
        sill: 900,
      },
    };
    return run(history, door, window, {
      type: 'addRoom',
      id: uid(72),
      levelId: LEVEL,
      name: 'Küche',
      number: '0.01',
      at: [1000, 1000],
    });
  };
  const shapes = (history: History, scale = 50) => drawPlan(history.document, LEVEL, scale);
  const texts = (list: Shape[]) =>
    list.flatMap((shape) => (shape.kind === 'text' ? shape.text : []));
  const solid = (list: Shape[]) =>
    list.reduce(
      (sum, shape) => sum + (shape.kind === 'fill' ? Math.abs(vec.signedArea(shape.polygon)) : 0),
      0,
    );

  it('Öffnungen fehlen in der Wandfläche, sonst fehlt nichts', () => {
    const walls = 4600 * 4000 - 4200 * 3600;
    expect(solid(shapes(reference()))).toBeCloseTo(walls, 3);
    expect(solid(shapes(withOpenings()))).toBeCloseTo(walls - 200 * (1000 + 1200), 3);
  });

  it('zeigt Raumstempel, Öffnungsmaße und einen passenden Türbogen', () => {
    const list = shapes(withOpenings());
    expect(texts(list)).toEqual(['1000 / 2010', '1200 / 1300  BRH 900', '0.01  Küche', '15,12 m²']);
    const arc = list.find((shape) => shape.kind === 'arc')!;
    expect(arc).toMatchObject({ center: [900, 0], radius: 1000, from: 0, to: 90 });
  });

  it('kein Strich der Wand läuft durch eine Öffnung', () => {
    for (const shape of shapes(withOpenings())) {
      if (shape.kind !== 'line' || shape.layer !== 'walls') continue;
      const middle = vec.between(shape.from, shape.to, 0.5);
      expect(middle[1] <= 1 && middle[0] > 900 && middle[0] < 1900 && middle[1] >= -201).toBe(
        false,
      );
    }
  });

  it('eine Maßkette nennt jeden Abschnitt', () => {
    const history = run(withOpenings(), {
      type: 'addDimension',
      id: uid(80),
      dimension: {
        levelId: LEVEL,
        points: [
          [4200, 0],
          [0, 0],
          [900, 0],
          [1900, 0],
        ].map((point) => ({ point: point as Vec2 })),
        angle: 0,
        through: [0, -1000],
      },
    });
    expect(texts(shapes(history)).slice(-3)).toEqual(['900', '1000', '2300']);
  });

  it('die Maßlinie behält ihren Abstand, wenn die gemessene Wand wandert', () => {
    const history = reference();
    const north = wallAt(history, 2000, 3700);
    const point = (end: 'start' | 'end') => {
      const at = plan(history).walls.get(north.id)!.corners![end].right;
      return { point: at, anchor: { wallId: north.id, end, side: 'right' as const } };
    };
    const measured = run(history, {
      type: 'addDimension',
      id: uid(81),
      dimension: {
        levelId: LEVEL,
        points: [point('start'), point('end')],
        angle: 0,
        through: [0, 4300],
      },
    });
    const level = (state: History) =>
      shapes(state).flatMap((shape) =>
        shape.layer === 'dimensions' && shape.kind === 'line' && shape.from[1] === shape.to[1]
          ? shape.from[1]
          : [],
      );
    expect(level(measured)).toEqual([4300]);
    const moved = run(measured, { type: 'moveWall', id: north.id, distance: -700 });
    expect(level(moved)).toEqual([5000]);
    expect(texts(shapes(moved)).at(-1)).toBe('4600');
  });

  it('ausgeblendete Ebenen fehlen, gesperrte lassen sich nicht anfassen', () => {
    const history = withOpenings();
    const at = (state: History, point: Vec2) =>
      pick(state.document, LEVEL, shapes(state), point, 30);
    expect(at(history, [1400, -100])).toEqual({ layer: 'openings', id: uid(70) });
    expect(at(history, [3000, -100])?.layer).toBe('walls');
    expect(at(history, [3000, 1000])).toEqual({ layer: 'rooms', id: uid(72) });
    expect(at(history, [9000, 9000])).toBeUndefined();
    const hide = run(history, { type: 'setLayer', layer: 'openings', changes: { hidden: true } });
    expect(shapes(hide).some(({ layer }) => layer === 'openings')).toBe(false);
    const lock = run(history, { type: 'setLayer', layer: 'walls', changes: { locked: true } });
    expect(shapes(lock)).toEqual(shapes(history));
    expect(at(lock, [3000, -100])).toBeUndefined();
  });

  it('die Grenzen umfassen das ganze Haus', () => {
    const { min, max } = boundsOf(shapes(reference()))!;
    expect([min, max]).toEqual([
      [-200, -200],
      [4400, 3800],
    ]);
    expect(boundsOf([])).toBeUndefined();
  });

  it('der Raumstempel liegt auch im L-förmigen Raum innen', () => {
    const path: Vec2[] = [
      [0, 0],
      [8000, 0],
      [8000, 1500],
      [1500, 1500],
      [1500, 8000],
      [0, 8000],
      [0, 0],
    ];
    const history = run(add(empty(), wallsFromPath(path, 100, 'left')), {
      type: 'addRoom',
      id: uid(73),
      levelId: LEVEL,
      name: 'Flur',
      at: [500, 500],
    });
    const stamp = shapes(history).find((shape) => shape.kind === 'text')!;
    const region = plan(history).regions[0]!;
    expect(vec.contains(region.polygon, (stamp as { at: Vec2 }).at)).toBe(true);
  });
});
