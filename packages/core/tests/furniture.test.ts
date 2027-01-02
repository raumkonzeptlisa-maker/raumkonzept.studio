import { describe, expect, it } from 'vitest';
import reference from './fixtures/referenzschrank.json';
import {
  CommandError,
  evaluate,
  FormulaError,
  FURNITURE_TEMPLATES,
  groupParts,
  partsOf,
  planOfLevel,
  resolve,
  solidsOf,
  undo,
  volumeOf,
  type Command,
  type DefinitionData,
  type Furniture,
  type Part,
  type Point3,
  type TemplateId,
} from '../src/index';
import { addLevel, LATER, LEVEL, run, start, uid } from './helpers';

const IDS = Object.keys(FURNITURE_TEMPLATES) as TemplateId[];
/** Aus Platten, darum in fast jeder Größe möglich. Alles andere prüft `furnishing.test.ts`. */
const JOINERY: TemplateId[] = ['cabinet', 'shelf', 'drawers', 'table'];
const furniture = (id: TemplateId, changes: Partial<Furniture> = {}) =>
  ({
    ...structuredClone(FURNITURE_TEMPLATES[id]),
    kind: 'furniture',
    type: 'definition',
    id: uid(200),
    createdAt: LATER,
    updatedAt: LATER,
    ...changes,
  }) as Furniture;
const place = (id: TemplateId): Command => ({
  type: 'addBody',
  id: uid(100),
  definitionId: uid(200),
  definition: { ...structuredClone(FURNITURE_TEMPLATES[id]), kind: 'furniture' } as DefinitionData,
  levelId: LEVEL,
  position: [1000, 2000, 0],
  rotation: 90,
});
const calculate = (text: string, values = {}) => evaluate(text, resolve(values));

/** Gemeinsamer Rauminhalt zweier Quader. */
const shared = (a: Part, b: Part) =>
  [0, 1, 2].reduce((volume, axis) => {
    const from = Math.max(a.origin[axis]!, b.origin[axis]!);
    const to = Math.min(a.origin[axis]! + a.size[axis]!, b.origin[axis]! + b.size[axis]!);
    return volume * Math.max(0, to - from);
  }, 1);
function expectSound(parts: Part[], size: Point3, label: string) {
  parts.forEach((part, i) => {
    for (const axis of [0, 1, 2]) {
      expect(part.origin[axis], `${label} ${part.key}`).toBeGreaterThanOrEqual(-0.001);
      expect(part.origin[axis]! + part.size[axis]!, `${label} ${part.key}`).toBeLessThanOrEqual(
        size[axis]! + 0.002,
      );
    }
    for (const other of parts.slice(i + 1))
      // Gerundet wird auf Tausendstel. Mehr als eine solche Schicht darf sich nichts teilen.
      expect(shared(part, other), `${label}: ${part.key}/${other.key}`).toBeLessThan(0.002 * 3e6);
  });
}

describe('Formeln', () => {
  it('rechnet mit Vorrang, Klammern, Komma und Funktionen', () => {
    for (const [text, result] of [
      ['1 + 2 * 3', 7],
      ['(1 + 2) * 3', 9],
      ['10 - 3 - 2', 5],
      ['-2 * -3', 6],
      ['2,5 * 2', 5],
      ['7 % 4', 3],
      ['abrunden(7 / 2) + aufrunden(7 / 2) + runden(2,4)', 9],
      ['min(3; 1; 2) + max(3; 1; 2)', 4],
      ['wenn(2 > 1; 10; 1 / 0)', 10],
      ['wenn(2 = 1; 10; 20)', 20],
      ['abrunden(0,3 / 0,1)', 3],
    ] as const)
      expect(calculate(text), text).toBe(result);
    expect(calculate('BREITE - 2 * platte', { breite: 1000, platte: 'dicke + 1', dicke: 18 })).toBe(
      962,
    );
  });

  it('nennt Fehler beim Namen, statt etwas zu erfinden', () => {
    const failure = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        if (error instanceof FormulaError) return `${error.code}: ${error.detail}`;
        throw error;
      }
      return undefined;
    };
    for (const text of [
      '',
      '1 +',
      '2 3',
      '(1',
      'min()',
      'wenn(1; 2)',
      'a.b',
      '1; 2',
      '"x"',
      '1e5x',
    ])
      expect(
        failure(() => calculate(text)),
        text,
      ).toMatch(/^(syntax|unknown)/);
    expect(failure(() => calculate('unbekannt + 1'))).toBe('unknown: unbekannt');
    expect(failure(() => calculate('constructor'))).toBe('unknown: constructor');
    expect(failure(() => calculate('constructor(1)'))).toBe('unknown: constructor');
    expect(failure(() => calculate('1 / 0'))).toBe('number: 1 / 0');
    expect(failure(() => calculate('a', { a: 'b * 2', b: 'c', c: 'a + 1' }))).toBe(
      'cycle: a → b → c → a',
    );
    expect(failure(() => calculate('('.repeat(200) + '1' + ')'.repeat(200)))).toMatch(/^syntax/);
    expect(failure(() => calculate('1+'.repeat(400) + '1'))).toMatch(/^syntax/);
  });
});

describe('Referenzschrank', () => {
  it('ergibt genau die 44 Teile aus der Vorlage, ohne Überlappung', () => {
    const parts = partsOf(furniture('cabinet'));
    expect(parts).toHaveLength(44);
    expect(parts).toHaveLength(reference.teile.length);
    const sorted = (items: { origin: number[]; size: number[] }[]) =>
      items
        .map(({ origin, size }) => [...origin, ...size].map((value) => value.toFixed(2)).join())
        .sort();
    expect(sorted(parts)).toEqual(sorted(reference.teile));
    expectSound(parts, [2895, 580, 2400], 'Schrank');
  });

  it('rechnet sich in unter 100 ms neu', () => {
    partsOf(furniture('cabinet'));
    const from = performance.now();
    for (let width = 1; width <= 20; width += 1)
      partsOf(furniture('cabinet', { size: [2000 + width, 580, 2400] }));
    expect((performance.now() - from) / 20).toBeLessThan(100);
  });

  it('die Stückliste zählt jedes Teil genau einmal', () => {
    const groups = groupParts(partsOf(furniture('cabinet')));
    expect(groups.reduce((sum, { count }) => sum + count, 0)).toBe(44);
    expect(groups).toContainEqual({
      label: 'Einlegeboden',
      slot: 'korpus',
      count: 20,
      size: [698, 520, 19],
      edges: { long: 1, short: 0 },
    });
    expect(groups).toHaveLength(8);
  });
});

describe('Alle Vorlagen', () => {
  it('bleiben in jeder sinnvollen Größe ohne Überlappung und in ihren Maßen', () => {
    let seed = 11;
    const next = (from: number, to: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return Math.round(from + ((to - from) * seed) / 2_147_483_647);
    };
    for (const id of JOINERY)
      for (let i = 0; i < 40; i += 1) {
        const size: Point3 = [next(600, 4000), next(300, 900), next(700, 2600)];
        const base = furniture(id, { size });
        for (const [name, from, to] of [
          ['felder', 1, 6],
          ['böden', 0, 7],
          ['schubladen', 1, 5],
          ['platte', 16, 30],
          ['rückwandteile', 1, 4],
        ] as const)
          if (base.parameters[name]) base.parameters[name].value = next(from, to);
        if (base.parameters.untenhöhe) base.parameters.untenhöhe.value = Math.round(size[2] / 2);
        expectSound(partsOf(base), size, `${id} ${JSON.stringify(size)}`);
      }
  }, 20_000);

  it('stehen im Modell mit allen Teilen und dem richtigen Rauminhalt', () => {
    for (const id of IDS) {
      const { document } = run(start(), addLevel, place(id));
      const solids = solidsOf(planOfLevel(document, LEVEL)!);
      const parts = partsOf(furniture(id));
      expect(solids).toHaveLength(parts.length);
      const volume = parts.reduce(
        (sum, { size, hole }) =>
          sum + (size[0] * size[1] - (hole ? hole.size[0] * hole.size[1] : 0)) * size[2],
        0,
      );
      expect(solids.reduce((sum, solid) => sum + volumeOf(solid), 0) / volume).toBeCloseTo(1, 9);
      // Um 90 Grad gedreht: Die Breite läuft jetzt entlang y, die Vorderseite zeigt nach rechts.
      const xs = solids.flatMap(({ polygon }) => polygon.map(([x]) => x));
      const depth = FURNITURE_TEMPLATES[id].size[1];
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(
        Math.max(...parts.map(({ origin, size }) => origin[1] + size[1])) -
          Math.min(...parts.map(({ origin }) => origin[1])),
        2,
      );
      expect(Math.max(...xs)).toBeLessThanOrEqual(1000 + depth / 2 + 0.01);
    }
  });
});

describe('Möbel und Materialien ändern', () => {
  const change = (changes: Extract<Command, { type: 'updateDefinition' }>['changes']): Command => ({
    type: 'updateDefinition',
    id: uid(200),
    changes,
  });
  const base = () => run(start(), addLevel, place('cabinet'));
  const parts = (history: ReturnType<typeof base>) =>
    partsOf(history.document.entities.definitions[uid(200)] as Furniture);

  it('Parameter dürfen Formeln sein, Unmögliches wird abgelehnt und ändert nichts', () => {
    const history = base();
    expect(parts(run(history, change({ parameters: { felder: 3 } })))).toHaveLength(34);
    const clever = run(
      history,
      change({ parameters: { felder: 'aufrunden(breite / 600)' } }),
      change({ size: [1700, 580, 2400] }),
    );
    expect(parts(clever).filter(({ key }) => key === 'front-oben')).toHaveLength(3);
    const impossible: Record<string, number | string>[] = [
      { felder: 0 },
      { felder: 2.5 },
      { platte: 'platte + 1' },
      { platte: 'quatsch' },
      { untenhöhe: 2400 },
      { böden: 5000 },
    ];
    for (const parameters of impossible) {
      let error: unknown;
      try {
        run(history, change({ parameters }));
      } catch (reason) {
        error = reason;
      }
      expect(error, JSON.stringify(parameters)).toBeInstanceOf(CommandError);
      expect((error as CommandError).code).toBe('formula');
      expect((error as CommandError).cause).toBeInstanceOf(FormulaError);
    }
    expect(() => run(history, change({ parameters: { fremd: 1 } }))).toThrow('not-found');
  });

  it('ein gelöschtes Material verschwindet überall und kommt mit Rückgängig zurück', () => {
    const material = uid(400);
    const assigned = run(
      base(),
      {
        type: 'addMaterial',
        id: material,
        material: { name: 'Eiche', color: '#b08050', roughness: 0.6, metalness: 0 },
      },
      change({ materials: { korpus: material, front: material } }),
    );
    const used = (history: typeof assigned) =>
      solidsOf(planOfLevel(history.document, LEVEL)!).filter(
        ({ materialId }) => materialId === material,
      ).length;
    expect(used(assigned)).toBe(41);
    expect(used(run(assigned, change({ materials: { front: null } })))).toBe(33);
    const removed = run(assigned, { type: 'removeMaterial', id: material });
    expect(used(removed)).toBe(0);
    expect(undo(removed).document.entities).toEqual(assigned.document.entities);
    expect(() => run(base(), change({ materials: { korpus: uid(999) } }))).toThrow(
      'missing-reference',
    );
  });
});
