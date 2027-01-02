import { describe, expect, it } from 'vitest';
import {
  createDocument,
  cuttingOf,
  DEFAULT_BOARD,
  DEFAULT_CUTTING,
  execute,
  FURNITURE_TEMPLATES,
  nestParts,
  newId,
  openDocument,
  startHistory,
  type BoardPlan,
  type BoardSettings,
  type Command,
} from '../src/index';

type Placed = BoardPlan['parts'][number];
const KERF = 4;
const TRIM = 10;

/** Geht die Platte durch gerade Schnitte von Kante zu Kante ganz in ihre Teile auf? */
function sawable(parts: readonly Placed[]): boolean {
  if (parts.length <= 1) return true;
  for (const [at, size] of [
    ['x', 'length'],
    ['y', 'width'],
  ] as const)
    for (const { [at]: start, [size]: extent } of parts) {
      const cut = start + extent;
      const before = parts.filter((part) => part[at] + part[size] <= cut);
      const after = parts.filter((part) => part[at] >= cut + KERF - 1e-6);
      if (after.length > 0 && before.length + after.length === parts.length)
        return sawable(before) && sawable(after);
    }
  return false;
}

function check(
  parts: { position: number; cut: [number, number]; count: number }[],
  board: BoardSettings,
) {
  const { plans, tooLarge } = nestParts(parts, board, { kerf: KERF, trim: TRIM });
  const placed = plans.flatMap((plan) => plan.parts);
  for (const { position, cut, count } of parts) {
    const own = placed.filter((part) => part.position === position);
    expect(own).toHaveLength(tooLarge.includes(position) ? 0 : count);
    for (const { length, width, turned } of own)
      expect(turned ? [width, length] : [length, width]).toEqual(cut);
  }
  if (board.grain) expect(placed.some(({ turned }) => turned)).toBe(false);
  for (const plan of plans) {
    for (const { x, y, length, width } of plan.parts) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(TRIM);
      expect(x + length).toBeLessThanOrEqual(board.length - TRIM + 1e-6);
      expect(y + width).toBeLessThanOrEqual(board.width - TRIM + 1e-6);
    }
    expect(sawable(plan.parts)).toBe(true);
  }
  return { plans, tooLarge };
}

describe('Plattenaufteilung', () => {
  it('teilt zufällige Aufträge immer sägbar auf', () => {
    let seed = 7;
    const random = (low: number, high: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return low + Math.floor((seed / 2_147_483_648) * (high - low));
    };
    for (let round = 0; round < 60; round += 1) {
      const parts = Array.from({ length: random(1, 14) }, (_, index) => ({
        position: index + 1,
        cut: [random(80, 2700), random(60, 1200)] as [number, number],
        count: random(1, 6),
      }));
      const board = { ...DEFAULT_BOARD, grain: round % 2 === 0 };
      const { plans } = check(parts, board);
      const area = parts.reduce((sum, { cut, count }) => sum + cut[0] * cut[1] * count, 0);
      const least = Math.ceil(area / (board.length * board.width));
      expect(plans.length).toBeGreaterThanOrEqual(least);
      // Kein Beweis des Besten, aber eine Grenze, unter der es nicht schlechter werden darf.
      expect(plans.length).toBeLessThanOrEqual(Math.ceil(least * 1.7) + 1);
    }
  });

  it('nutzt eine Platte voll aus und rechnet den Sägeschnitt mit', () => {
    const board = { length: 1024, width: 524, grain: false };
    // Zwei mal 500 und ein Schnitt passen genau in die 1004 mm zwischen den Rändern.
    const exact = [{ position: 1, cut: [500, 250] as [number, number], count: 4 }];
    expect(check(exact, board).plans).toHaveLength(1);
    const wide = [{ position: 1, cut: [500.1, 250] as [number, number], count: 4 }];
    expect(check(wide, board).plans).toHaveLength(2);
  });

  it('dreht mit Maserung nichts und nennt, was nicht passt', () => {
    const parts = [
      { position: 1, cut: [600, 2500] as [number, number], count: 1 },
      { position: 2, cut: [3000, 100] as [number, number], count: 2 },
      { position: 3, cut: [500, 500] as [number, number], count: 1 },
    ];
    expect(check(parts, { ...DEFAULT_BOARD, grain: true }).tooLarge).toEqual([1, 2]);
    expect(check(parts, DEFAULT_BOARD).tooLarge).toEqual([2]);
    expect(nestParts([], DEFAULT_BOARD, DEFAULT_CUTTING)).toEqual({ plans: [], tooLarge: [] });
  });

  it('bleibt auch mit 2000 Teilen schnell', () => {
    const parts = Array.from({ length: 40 }, (_, index) => ({
      position: index + 1,
      cut: [300 + index * 20, 100 + index * 9] as [number, number],
      count: 50,
    }));
    const started = performance.now();
    check(parts, DEFAULT_BOARD);
    expect(performance.now() - started).toBeLessThan(20_000);
  });
});

it('liest Zuschnitt aus den Möbeln eines Projekts', () => {
  const at = '2027-01-02T09:00:00.000Z';
  const [project, level, definition] = [newId(), newId(), newId()];
  const { name, size, parameters, rules } = structuredClone(FURNITURE_TEMPLATES.cabinet);
  const run = (history: ReturnType<typeof startHistory>, ...commands: Command[]) =>
    commands.reduce((all, command) => execute(all, command, at), history);
  const placed = newId();
  const history = run(
    startHistory(createDocument({ id: project, number: '1', title: 'Haus', at })),
    { type: 'addLevel', id: level, name: 'EG', elevation: 0, height: 2500 },
    {
      type: 'addBody',
      id: placed,
      definitionId: definition,
      definition: { kind: 'furniture', name, size: size as never, parameters, rules },
      levelId: level,
      position: [0, 0, 0],
      rotation: 0,
    },
    { type: 'repeatBody', id: newId(), placementId: placed, position: [3000, 0, 0] },
  );
  const groups = cuttingOf(history.document);
  // Korpus, Rückwand und Front. Zwei Schränke brauchen alles doppelt.
  expect(groups.reduce((sum, { parts }) => sum + parts.reduce((n, p) => n + p.count, 0), 0)).toBe(
    88,
  );
  expect(groups.reduce((sum, { edging }) => sum + edging, 0)).toBeCloseTo(62.892, 1);
  for (const { used, plans } of groups) {
    expect(plans.length).toBeGreaterThan(0);
    expect(used).toBeGreaterThan(0.3);
    expect(used).toBeLessThanOrEqual(1);
  }
  const key = groups[0]!.key;
  const cutting = {
    ...DEFAULT_CUTTING,
    edge: 2,
    boards: { [key]: { length: 2500, width: 1250, grain: true } },
  };
  const changed = run(history, { type: 'setCutting', cutting }).document;
  expect(openDocument(JSON.parse(JSON.stringify(changed)))).toMatchObject({ status: 'ok' });
  const [first] = cuttingOf(changed, changed.settings.cutting);
  expect(first!.board.grain).toBe(true);
  const edged = first!.parts.find(({ edges }) => edges && edges.long > 0)!;
  expect(edged.finished[1] - edged.cut[1]).toBeCloseTo(2 * edged.edges!.long, 6);
  expect(() => run(history, { type: 'setCutting', cutting: { ...cutting, kerf: -1 } })).toThrow(
    'cutting',
  );
});

it('Präsentationen verlieren mit dem Moodboard auch dessen Seite', () => {
  const at = '2027-01-02T09:00:00.000Z';
  const [project, board, show, page] = [newId(), newId(), newId(), newId()];
  const item = { title: '', text: '', approval: true };
  let history = startHistory(createDocument({ id: project, number: '1', title: 'Haus', at }));
  const commands: Command[] = [
    { type: 'addBoard', id: board, board: { title: 'Holz', background: '#ffffff', items: [] } },
    {
      type: 'addPresentation',
      id: show,
      presentation: {
        title: 'Entwurf',
        intro: '',
        items: [
          { id: newId(), kind: 'board', boardId: board, ...item },
          { id: page, kind: 'text', ...item },
        ],
      },
    },
  ];
  for (const command of commands) history = execute(history, command, at);
  expect(history.document.requiredFeatures).toContain('presentations');
  history = execute(history, { type: 'removeBoard', id: board }, at);
  expect(history.document.entities.presentations[show]!.items.map(({ id }) => id)).toEqual([page]);
  const wrong: Command = {
    type: 'updatePresentation',
    id: show,
    changes: { items: [{ id: newId(), kind: 'board', boardId: newId(), ...item }] },
  };
  expect(() => execute(history, wrong, at)).toThrow();
});
