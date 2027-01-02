import { describe, expect, it } from 'vitest';
import {
  againstWall,
  besideBody,
  collisionsOf,
  costFurniture,
  cuttingOf,
  drawPlan,
  exampleCosts,
  formOf,
  FURNITURE_GROUPS,
  FURNITURE_TEMPLATES,
  isBoard,
  isMadeToMeasure,
  meshProblem,
  mountingHeight,
  newCalculation,
  newId,
  offerOf,
  openDocument,
  partsOf,
  planOfLevel,
  quantitiesOf,
  solidsOf,
  undo,
  type Command,
  type DefinitionData,
  type Furniture,
  type History,
  type Part,
  type Point3,
  type ProductData,
  type TemplateId,
} from '../src/index';
import { addLevel, LATER, LEVEL, run, start, uid } from './helpers';

const IDS = Object.keys(FURNITURE_TEMPLATES) as TemplateId[];
const definitionOf = (id: TemplateId, changes: object = {}) =>
  ({
    ...structuredClone(FURNITURE_TEMPLATES[id]),
    kind: 'furniture',
    ...changes,
  }) as Extract<DefinitionData, { kind: 'furniture' }>;
const furniture = (id: TemplateId, changes: object = {}) =>
  ({
    ...definitionOf(id, changes),
    type: 'definition',
    id: uid(200),
    createdAt: LATER,
    updatedAt: LATER,
  }) as Furniture;
const place = (
  number: number,
  definition: DefinitionData,
  position: Point3,
  more: Partial<Extract<Command, { type: 'addBody' }>> = {},
): Command => ({
  type: 'addBody',
  id: uid(100 + number),
  definitionId: uid(200 + number),
  definition,
  levelId: LEVEL,
  position,
  rotation: 0,
  ...more,
});
const set = (number: number, id: TemplateId, [x, y]: [number, number], changes = {}) =>
  place(number, definitionOf(id, changes), [x, y, mountingHeight(id, 2500)]);
const plan = (history: History) => planOfLevel(history.document, LEVEL)!;
const base = () => run(start(), addLevel);
const product: ProductData = {
  sourceId: uid(900),
  rev: 1,
  name: 'Artikel',
  manufacturer: 'Muster',
  articleNumber: 'A-1',
  category: '',
  variant: 'Blau',
  unit: 'piece',
  link: '',
  salesPrice: 100,
};
const SHA = 'a'.repeat(64);
const MODEL: DefinitionData = { kind: 'model', name: 'Sessel', size: [800, 800, 900], sha256: SHA };
const cloth = (id: string): Command => ({
  type: 'addMaterial',
  id,
  material: { name: 'Leinen', color: '#223344', roughness: 0.9, metalness: 0 },
});

/** Gemeinsamer Rauminhalt zweier Quader. Runde Teile füllen ihren nicht aus. */
const shared = (a: Part, b: Part) =>
  a.shape === 'cylinder' || b.shape === 'cylinder'
    ? 0
    : [0, 1, 2].reduce((volume, axis) => {
        const from = Math.max(a.origin[axis]!, b.origin[axis]!);
        const to = Math.min(a.origin[axis]! + a.size[axis]!, b.origin[axis]! + b.size[axis]!);
        return volume * Math.max(0, to - from);
      }, 1);

describe('Vorlagen zum Einrichten', () => {
  it('stehen alle genau einmal im Menü', () => {
    expect(FURNITURE_GROUPS.flatMap(({ ids }) => ids).sort()).toEqual([...IDS].sort());
  });

  it('bleiben in 40 Größen je Vorlage in ihren Maßen und überschneiden sich nicht', () => {
    let seed = 7;
    const factor = () => {
      seed = (seed * 48_271) % 2_147_483_647;
      return 0.85 + (0.5 * seed) / 2_147_483_647;
    };
    for (const id of IDS)
      for (let i = 0; i < 40; i += 1) {
        const own = FURNITURE_TEMPLATES[id].size;
        const size = own.map((value) => Math.round(value * factor())) as Point3;
        const parts = partsOf(furniture(id, { size }));
        const label = `${id} ${size.join()}`;
        parts.forEach((part, index) => {
          for (const axis of [0, 1, 2]) {
            expect(part.origin[axis], `${label} ${part.key}`).toBeGreaterThanOrEqual(-0.002);
            expect(
              part.origin[axis]! + part.size[axis]!,
              `${label} ${part.key}`,
            ).toBeLessThanOrEqual(size[axis]! + 0.003);
          }
          for (const other of parts.slice(index + 1))
            expect(shared(part, other), `${label}: ${part.key}/${other.key}`).toBeLessThan(6000);
        });
      }
  }, 20_000);

  it('runde Teile sind geschlossene Körper in ihrem Quader', () => {
    let count = 0;
    for (const id of IDS)
      for (const solid of solidsOf(plan(run(base(), set(1, id, [0, 0]))))) {
        const mesh = formOf(solid);
        if (!mesh) continue;
        count += 1;
        expect(meshProblem(mesh), `${id} ${solid.slot}`).toBeUndefined();
        for (const axis of [0, 1] as const) {
          const [own, box] = [mesh.points, solid.polygon].map((points) =>
            points.map((point) => point[axis]!),
          ) as [number[], number[]];
          expect(Math.min(...own)).toBeCloseTo(Math.min(...box), 3);
          expect(Math.max(...own)).toBeCloseTo(Math.max(...box), 3);
        }
        const heights = mesh.points.map(([, , z]) => z);
        expect(Math.min(...heights)).toBeCloseTo(solid.bottom, 3);
        expect(Math.max(...heights)).toBeCloseTo(solid.top, 3);
      }
    expect(count).toBeGreaterThan(40);
  });

  it('der Plan zeigt ein Bett mit Kissen und hängende Schränke gestrichelt', () => {
    const lines = (id: TemplateId) =>
      drawPlan(run(base(), set(1, id, [0, 0])).document, LEVEL, 50).filter(
        (shape) => shape.kind === 'line' && shape.layer === 'furniture',
      );
    expect(lines('bed').length).toBeGreaterThan(16);
    expect(lines('cabinet')).toHaveLength(4);
    expect(lines('wallCabinet').every((shape) => 'dashed' in shape && shape.dashed)).toBe(true);
    expect(lines('baseCabinet').some((shape) => 'dashed' in shape && shape.dashed)).toBe(false);
  });

  it('liegen Namen im Plan übereinander, steht dort nur der vom kleineren Möbel am Boden', () => {
    const names = (...commands: Command[]) =>
      drawPlan(run(base(), ...commands).document, LEVEL, 50).flatMap((shape) =>
        shape.kind === 'text' && shape.layer === 'furniture' ? [shape.text] : [],
      );
    const rug = set(1, 'rug', [0, 0]);
    expect(names(rug)).toEqual(['Teppich']);
    expect(names(rug, set(2, 'coffeeTable', [0, 0]))).toEqual(['Couchtisch']);
    expect(names(rug, set(2, 'coffeeTable', [0, 400]))).toEqual(['Teppich', 'Couchtisch']);
    expect(names(set(1, 'wallCabinet', [0, 50]), set(2, 'baseCabinet', [0, 0]))).toEqual([
      'Unterschrank',
    ]);
    expect(names(set(1, 'floorLamp', [0, 0]))).toEqual([]);
    expect(names(set(1, 'table', [0, 0]), set(2, 'pendant', [0, 0]))).toEqual([]);
    expect(names(set(1, 'table', [0, 0]), set(2, 'pendant', [600, 0]))).toEqual(['Tisch']);
  });
});

describe('Küche', () => {
  const row = ['baseCabinet', 'sinkCabinet', 'baseCabinet', 'baseCabinet', 'tallCabinet'] as const;
  const kitchen = (...more: Command[]) =>
    run(base(), ...row.map((id, i) => set(i, id, [300 + i * 600, 0])), ...more);

  it('fünf Schränke, Platte und Oberschränke stehen ohne Lücke und ohne Überschneidung', () => {
    const history = kitchen(
      set(10, 'worktop', [1200, -10]),
      ...[0, 1, 2, 3].map((i) => set(20 + i, 'wallCabinet', [300 + i * 600, 120])),
    );
    expect(collisionsOf(plan(history))).toEqual([]);
    const bodies = plan(history).bodies;
    bodies.slice(0, 4).forEach(({ footprint }, i) => {
      expect(footprint[1]![0]).toBeCloseTo(bodies[i + 1]!.footprint[0]![0], 6);
    });
    const top = cuttingOf(history.document).find(({ slot }) => slot === 'arbeitsplatte')!;
    expect(top.parts).toMatchObject([{ finished: [2400, 620], count: 1 }]);
    const moved = run(history, {
      type: 'updatePlacement',
      id: uid(101),
      changes: { position: [880, 0, 0] },
    });
    expect(collisionsOf(plan(moved)).length).toBeGreaterThan(0);
  });

  it('Spüle und Kochfeld passen in den Ausschnitt, daneben nicht', () => {
    for (const id of ['sink', 'hob'] as const) {
      const cabinet = id === 'sink' ? 'sinkCabinet' : 'baseCabinet';
      const at = (x: number) =>
        collisionsOf(
          plan(
            run(
              base(),
              set(0, cabinet, [0, 0]),
              set(1, 'worktopCutout', [0, -10]),
              set(2, id, [x, -10]),
            ),
          ),
        );
      expect(at(0), id).toEqual([]);
      expect(at(60), id).not.toEqual([]);
    }
  });

  it('ein Schrank rastet neben dem anderen ein, eine Spüle im Ausschnitt', () => {
    const history = run(
      base(),
      set(0, 'baseCabinet', [0, 0]),
      set(1, 'baseCabinet', [2000, 0]),
      set(2, 'worktopCutout', [5000, 0]),
      set(3, 'sink', [3000, 3000]),
    );
    const beside = (number: number, x: number, y: number, rotation = 0) =>
      besideBody(plan(history), uid(100 + number), [x, y], rotation, 120);
    expect(beside(1, 640, 30)).toEqual([600, 0]);
    expect(beside(1, -560, -20)).toEqual([-600, 0]);
    expect(beside(1, 900, 0)).toBeUndefined();
    expect(beside(1, 640, 30, 90)).toBeUndefined();
    expect(beside(3, 5050, 40)).toEqual([5000, 0]);
  });

  it('Stuhl unter dem Tisch und Sofa auf dem Teppich sind erlaubt, Stuhl im Tischbein nicht', () => {
    const hits = (...commands: Command[]) => collisionsOf(plan(run(base(), ...commands))).length;
    expect(hits(set(1, 'table', [0, 0]), set(2, 'chair', [0, 560]))).toBe(0);
    expect(hits(set(1, 'table', [0, 0]), set(2, 'chair', [-820, 380]))).toBe(1);
    expect(hits(set(1, 'rug', [0, 0]), set(2, 'sofa', [0, 0]))).toBe(0);
  });
});

describe('Kalkulation', () => {
  const calculation = newCalculation(uid(1));
  const rules = exampleCosts(newId);

  it('Polster und Keramik kommen nie in Zuschnitt, Platten oder Schreinerkalkulation', () => {
    for (const id of IDS) {
      const { document } = run(base(), set(1, id, [0, 0]));
      const boards = partsOf(furniture(id)).filter(isBoard).length;
      const cut = cuttingOf(document).flatMap(({ parts }) => parts);
      expect(
        cut.reduce((sum, { count }) => sum + count, 0),
        id,
      ).toBe(boards);
      expect(quantitiesOf(document).some(({ kind }) => kind === 'board')).toBe(boards > 0);
      const [line] = offerOf(document, calculation, rules).lines;
      expect(line, id).toMatchObject(
        isMadeToMeasure(furniture(id))
          ? { source: 'furniture', problem: 'example' }
          : { source: 'body', problem: 'no-price' },
      );
      if (boards > 0) expect(costFurniture(furniture(id), 1, rules).net).toBeGreaterThan(0);
    }
  });

  it('mit Artikel hat das Sofa einen Preis, der Stoff steht dabei', () => {
    const priced = run(base(), set(1, 'sofa', [0, 0]), cloth(uid(300)), {
      type: 'updateDefinition',
      id: uid(201),
      changes: { productId: uid(400), materials: { bezug: uid(300) } },
      product: { id: uid(400), data: product },
    });
    expect(offerOf(priced.document, calculation, undefined)).toMatchObject({
      complete: true,
      lines: [{ source: 'product', price: 100, detail: expect.stringContaining('Bezug: Leinen') }],
    });
    const loose = run(priced, {
      type: 'updateDefinition',
      id: uid(201),
      changes: { productId: null },
    });
    expect(loose.document.entities.products).toEqual({});
    expect(undo(loose).document.entities).toEqual(priced.document.entities);
  });
});

describe('Stoffe an Modellen', () => {
  const placed = () =>
    run(
      base(),
      place(1, MODEL, [0, 0, 0]),
      { type: 'repeatBody', id: uid(102), placementId: uid(101), position: [2000, 0, 0] },
      cloth(uid(300)),
    );
  const change = (changes: Extract<Command, { type: 'updateDefinition' }>['changes']): Command => ({
    type: 'updateDefinition',
    id: uid(201),
    changes,
  });

  it('jedes Teil hat sein eigenes Material, zurücknehmen stellt die Datei wieder her', () => {
    const before = placed();
    expect(before.document.requiredFeatures).not.toContain('furnishing');
    const dressed = run(
      before,
      change({ materials: { Stoff: uid(300) }, colors: { Holz: '#aa0000' } }),
    );
    expect(dressed.document.entities.definitions[uid(201)]).toMatchObject({
      sha256: SHA,
      materials: { Stoff: uid(300) },
      colors: { Holz: '#aa0000' },
    });
    expect(dressed.document.requiredFeatures).toContain('furnishing');
    expect(openDocument(structuredClone(dressed.document))).toMatchObject({
      status: 'ok',
      unknownFeatures: [],
    });
    const back = run(dressed, change({ materials: { Stoff: null }, colors: { Holz: null } }));
    expect(back.document.entities.definitions[uid(201)]).toEqual({
      ...before.document.entities.definitions[uid(201)],
      updatedAt: LATER,
    });
    expect(undo(dressed).document).toEqual(before.document);
    expect(() => run(before, change({ materials: { Stoff: uid(999) } }))).toThrow(
      'missing-reference',
    );
    const gone = run(dressed, { type: 'removeMaterial', id: uid(300) });
    expect(gone.document.entities.definitions[uid(201)]).not.toHaveProperty('materials');
  });

  it('„Nur dieses ändern“ trennt ein Exemplar ab, das andere bleibt', () => {
    const dressed = run(
      placed(),
      { type: 'separateBody', placementId: uid(102), definitionId: uid(250) },
      { ...change({ materials: { Stoff: uid(300) } }), id: uid(250) } as Command,
    );
    expect(dressed.document.entities.definitions[uid(201)]).not.toHaveProperty('materials');
    expect(dressed.document.entities.definitions[uid(250)]).toMatchObject({
      materials: { Stoff: uid(300) },
    });
    expect(dressed.document.entities.placements[uid(102)]!.ref).toEqual({ definitionId: uid(250) });
  });
});

describe('Leuchten', () => {
  const light = { kind: 'lamp', lumens: 800, kelvin: 2700, beam: 120, height: 1400 } as const;
  const LAMP: DefinitionData = {
    kind: 'box',
    name: 'Stehleuchte',
    size: [300, 300, 1600],
    color: '#ffffff',
    productId: uid(400),
    light,
  };
  const lit = () =>
    run(
      base(),
      place(1, LAMP, [0, 0, 0], { product: { id: uid(400), data: product } }),
      { type: 'repeatBody', id: uid(102), placementId: uid(101), position: [1000, 0, 0] },
      { type: 'repeatBody', id: uid(103), placementId: uid(101), position: [2000, 0, 0] },
    );

  it('verschieben, drehen, vergrößern und löschen nehmen das Licht mit', () => {
    const history = lit();
    expect(plan(history).lights).toEqual([]);
    expect(plan(history).lamps.map(({ position }) => position)).toEqual([
      [0, 0, 1400],
      [1000, 0, 1400],
      [2000, 0, 1400],
    ]);
    const moved = run(
      history,
      { type: 'updatePlacement', id: uid(101), changes: { position: [500, 700, 100] } },
      { type: 'updateDefinition', id: uid(201), changes: { size: [300, 300, 800] } },
      { type: 'removePlacement', id: uid(103) },
    );
    expect(plan(moved).lamps.map(({ position }) => position)).toEqual([
      [500, 700, 800],
      [1000, 0, 700],
    ]);
    expect(moved.document.requiredFeatures).toContain('furnishing');
  });

  it('drei Leuchten sind drei Stück im Angebot, einzelne Lichtpunkte zählen mit Artikel', () => {
    const calculation = newCalculation(uid(1));
    const offer = (history: History) => offerOf(history.document, calculation, undefined).lines;
    expect(offer(lit())).toMatchObject([{ quantity: 3, net: 30000 }]);
    const source = { kind: 'lamp', lumens: 800, kelvin: 2700, beam: 120 } as const;
    const point = run(base(), {
      type: 'addLight',
      id: uid(500),
      light: { ...source, name: 'Punkt', levelId: LEVEL, position: [0, 0, 2000] },
    });
    expect(offer(point)).toEqual([]);
    const linked = run(point, {
      type: 'updateLight',
      id: uid(500),
      changes: { productId: uid(400) },
      product: { id: uid(400), data: product },
    });
    expect(offer(linked)).toMatchObject([{ quantity: 1, text: 'Artikel', net: 10000 }]);
    const gone = run(linked, { type: 'removeLight', id: uid(500) });
    expect(gone.document.entities.products).toEqual({});
  });
});

it('die Rückwand bleibt beim Einrasten an der Wand', () => {
  const walls = (
    [
      [0, 0],
      [4000, 0],
      [4000, 3000],
      [0, 3000],
    ] as [number, number][]
  ).map((from, i, all) => ({
    id: uid(50 + i),
    start: from,
    end: all[(i + 1) % 4]!,
    thickness: 100,
  }));
  const history = run(
    base(),
    { type: 'addWalls', levelId: LEVEL, walls },
    set(0, 'baseCabinet', [1000, 2650]),
    set(1, 'fridge', [2000, 1000]),
  );
  const wall = againstWall(plan(history), [1640, 2600], [600, 650, 1850], 120)!;
  const spot = besideBody(plan(history), uid(101), wall.point, wall.rotation, 120, true)!;
  expect(spot[0]).toBeCloseTo(1600, 6);
  expect(spot[1]).toBeCloseTo(2950 - 325, 6);
});
