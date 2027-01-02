import { describe, expect, it } from 'vitest';
import {
  againstWall,
  collisionsOf,
  drawPlan,
  execute,
  openDocument,
  pick,
  planOfLevel,
  solidsOf,
  undo,
  volumeOf,
  wallsAroundRoom,
  type Command,
  type History,
  type Point3,
  type SectionCut,
  type Solid,
} from '../src/index';
import { addLevel, LATER, LEVEL, run, start, uid } from './helpers';
import { randomPlans } from './solids-random';

const HEIGHT = 2500;
const walls = wallsAroundRoom(undefined, [0, 0], [4200, 3600], 200).map((wall, i) => ({
  ...wall,
  id: uid(10 + i),
}));
const room = () =>
  run(start(), { ...addLevel, height: HEIGHT } as Command, {
    type: 'addWalls',
    levelId: LEVEL,
    walls,
    room: { id: uid(20), name: 'Küche', at: [1000, 1000] },
  });
const withOpenings = () => {
  const base = { wallId: walls[0]!.id, width: 1000 };
  return run(
    room(),
    {
      type: 'addOpening',
      id: uid(30),
      opening: {
        ...base,
        kind: 'door',
        offset: 500,
        height: 2000,
        sill: 0,
        hinge: 'start',
        opensTo: 'left',
      },
    },
    {
      type: 'addOpening',
      id: uid(31),
      opening: { ...base, kind: 'window', offset: 2500, height: 1200, sill: 900 },
    },
  );
};
const box = (
  n: number,
  position: Point3,
  size: Point3 = [600, 600, 800],
  rotation = 0,
): Command => ({
  type: 'addBody',
  id: uid(100 + n),
  definitionId: uid(200 + n),
  definition: { kind: 'box', name: `Körper ${n}`, size, color: '#c0a080' },
  levelId: LEVEL,
  position,
  rotation,
});
const plan = ({ document }: History) => planOfLevel(document, LEVEL)!;
const sum = (solids: Solid[], kind?: Solid['kind']) =>
  solids.filter((solid) => !kind || solid.kind === kind).reduce((all, s) => all + volumeOf(s), 0);

describe('Körper des Geschosses', () => {
  const footprint = 4600 * 4000 - 4200 * 3600;

  it('der Rauminhalt der Wände stimmt genau, mit und ohne Öffnungen', () => {
    expect(sum(solidsOf(plan(room())), 'wall')).toBeCloseTo(footprint * HEIGHT, 0);
    const holes = 200 * 1000 * 2000 + 200 * 1000 * 1200;
    const solids = solidsOf(plan(withOpenings()));
    expect(sum(solids, 'wall')).toBeCloseTo(footprint * HEIGHT - holes, 0);
    expect(solids.filter(({ kind }) => kind === 'glass')).toMatchObject([
      { id: uid(31), bottom: 900, top: 2100 },
    ]);
    expect(solids.filter(({ kind }) => kind === 'door')).toMatchObject([
      { id: uid(30), top: 2000 },
    ]);
  });

  it('der Boden füllt den Raum und die Türschwelle', () => {
    expect(sum(solidsOf(plan(withOpenings())), 'floor')).toBeCloseTo(
      (4200 * 3600 + 200 * 1000) * 10,
      0,
    );
  });

  it('beide Hälften eines Schnitts ergeben zusammen das Ganze', () => {
    const history = run(withOpenings(), box(1, [1500, 1500, 0], [900, 500, 1900], 33));
    const whole = sum(solidsOf(plan(history)));
    for (const [axis, at] of [
      ['x', 1234],
      ['y', 1500],
      ['y', -50],
      ['z', 1000],
      ['z', -4],
    ] as const) {
      const half = (keep: SectionCut['keep']) => sum(solidsOf(plan(history), { axis, at, keep }));
      expect((half('low') + half('high')) / whole, `${axis} ${at}`).toBeCloseTo(1, 9);
      expect(half('low')).toBeGreaterThan(0);
      expect(half('high')).toBeGreaterThan(0);
    }
  });
});

describe('Platzierte Körper', () => {
  const placed = (...commands: Command[]) => collisionsOf(plan(run(withOpenings(), ...commands)));

  it('berühren ist erlaubt, überschneiden wird gemeldet', () => {
    expect(placed(box(1, [300, 300, 0]))).toEqual([]);
    expect(placed(box(1, [298, 1500, 0]))).toEqual([{ id: uid(101), other: walls[3]!.id }]);
    expect(placed(box(1, [1000, 1000, 0]), box(2, [1600, 1000, 0]))).toEqual([]);
    expect(placed(box(1, [1000, 1000, 0]), box(2, [1590, 1000, 0]))).toEqual([
      { id: uid(101), other: uid(102) },
    ]);
  });

  it('Höhe und Drehung zählen mit', () => {
    // Übereinander, mit genau passender Höhe.
    expect(placed(box(1, [1000, 1000, 0]), box(2, [1000, 1000, 800]))).toEqual([]);
    expect(placed(box(1, [1000, 1000, 0]), box(2, [1000, 1000, 790]))).toHaveLength(1);
    // Um 45 Grad gedreht ragt die Ecke weiter vor: 424 statt 300.
    expect(placed(box(1, [400, 1500, 0]))).toEqual([]);
    expect(placed(box(1, [400, 1500, 0], [600, 600, 800], 45))).toHaveLength(1);
    // Die umschließenden Rechtecke überlappen, die Körper nicht.
    expect(
      placed(
        box(1, [1500, 1500, 0], [1400, 100, 800], 45),
        box(2, [1900, 1100, 0], [600, 100, 800], 45),
      ),
    ).toEqual([]);
  });

  it('steht etwas in der Türöffnung, nennt der Hinweis die Tür', () => {
    expect(placed(box(1, [900, -100, 0], [200, 50, 500]))).toEqual([
      { id: uid(101), other: uid(30) },
    ]);
  });

  it('stimmt mit einer Stichprobe aus Punkten überein', () => {
    let onlyKernel = 0;
    for (const { first, second, hit } of randomPlans(300)) {
      const history = run(room(), box(1, ...first), box(2, ...second));
      const found = collisionsOf(plan(history)).some(({ other }) => other === uid(102));
      if (hit) expect(found, JSON.stringify([first, second])).toBe(true);
      else if (found) onlyKernel += 1;
    }
    // Das Raster mit 12 mm übersieht nur sehr schmale Überschneidungen.
    expect(onlyKernel).toBeLessThan(10);
  });

  it('rückt mit dem Rücken an die Wand', () => {
    const at = (x: number, y: number) => againstWall(plan(room()), [x, y], [600, 400, 800], 150);
    expect(at(2000, 3450)).toEqual({ point: [2000, 3400], rotation: 0 });
    expect(at(2000, 100)).toEqual({ point: [2000, 200], rotation: 180 });
    expect(at(150, 1800)).toEqual({ point: [200, 1800], rotation: 90 });
    expect(at(2000, 1800)).toBeUndefined();
    const { point, rotation } = at(4100, 1000)!;
    const history = run(room(), box(1, [...point, 0], [600, 400, 800], rotation));
    expect(collisionsOf(plan(history))).toEqual([]);
  });

  it('Kopien teilen sich den Körper, der letzte nimmt ihn mit', () => {
    const history = run(
      room(),
      box(1, [1000, 1000, 0]),
      { type: 'repeatBody', id: uid(150), placementId: uid(101), position: [3000, 1000, 0] },
      { type: 'updateDefinition', id: uid(201), changes: { size: [500, 500, 500] } },
    );
    expect(plan(history).bodies.map(({ definition }) => definition.size[0])).toEqual([500, 500]);
    const one = run(history, { type: 'removePlacement', id: uid(101) });
    expect(Object.keys(one.document.entities.definitions)).toEqual([uid(201)]);
    const none = run(one, { type: 'removePlacement', id: uid(150) });
    expect(none.document.entities.definitions).toEqual({});
    expect(undo(undo(none)).document.entities).toEqual(history.document.entities);
  });

  it('erscheint im Plan und lässt sich dort anfassen', () => {
    const history = run(room(), box(1, [1000, 1000, 0]));
    const shapes = drawPlan(history.document, LEVEL, 50);
    expect(shapes.filter(({ id }) => id === uid(101))).toHaveLength(5);
    expect(pick(history.document, LEVEL, shapes, [1010, 1000], 10)).toEqual({
      layer: 'furniture',
      id: uid(101),
    });
  });

  it('ein Geschoss mit Körpern oder Ansichten lässt sich nicht löschen', () => {
    const base = run(start(), addLevel);
    const view: Command = {
      type: 'addView',
      id: uid(300),
      view: {
        name: 'Blick zur Tür',
        levelId: LEVEL,
        camera: { position: [0, -5000, 1600], target: [0, 0, 1000], fov: 50 },
        cut: { axis: 'z', at: 1200, keep: 'low' },
      },
    };
    for (const command of [box(1, [0, 0, 0]), view]) {
      const history = run(base, command);
      expect(() => execute(history, { type: 'removeLevel', id: LEVEL }, LATER)).toThrow('in-use');
      // Ein gespeichertes Projekt mit beidem öffnet sich ohne unbekannte Funktionen.
      expect(openDocument(structuredClone(history.document))).toMatchObject({
        status: 'ok',
        unknownFeatures: [],
      });
      expect(history.document.requiredFeatures).toEqual(['bodies']);
    }
  });
});
