import {
  collisionsOf,
  createDocument,
  EMPTY_PRODUCT,
  execute,
  newId,
  planOfLevel,
  startHistory,
  undo,
  wallsAroundRoom,
  type Command,
} from '@interior-studio/core';
import { expect, it } from 'vitest';
import {
  boardOf,
  piecesOf,
  placePieces,
  roomChoices,
  roomFacts,
} from '@/modules/assistant/concept';
import type { ProductRecord } from '@/modules/library/project-library';

const AT = '2027-01-02T09:00:00.000Z';
const levelId = newId();
const walls = wallsAroundRoom(undefined, [0, 0], [5000, 4000], 200).map((wall) => ({
  ...wall,
  id: newId(),
}));
const setup: Command[] = [
  { type: 'addLevel', id: levelId, name: 'EG', elevation: 0, height: 2500 },
  {
    type: 'addWalls',
    levelId,
    walls,
    room: { id: newId(), name: 'Schlafzimmer Kim Beispiel', at: [1000, 1000] },
  },
  {
    type: 'addOpening',
    id: newId(),
    opening: { wallId: walls[0]!.id, kind: 'door', offset: 500, width: 900, height: 2000, sill: 0 },
  },
];
const history = setup.reduce(
  (state, command) => execute(state, command, AT),
  startHistory(createDocument({ id: newId(), number: '1', title: 'Haus Beispiel', at: AT })),
);
const [room] = roomChoices(history.document);
const article = (name: string, size: [number, number, number] | null): ProductRecord => ({
  kind: 'product',
  id: newId(),
  version: 1,
  archived: false,
  createdAt: AT,
  updatedAt: AT,
  fields: { ...EMPTY_PRODUCT, name, size, salesPrice: 100 },
});

it('vom Raum gehen nur Maße hinaus, nicht sein Name', () => {
  expect(roomFacts(room!)).toEqual({
    width: 5000,
    depth: 4000,
    height: 2500,
    area: 20,
    doors: 1,
    windows: 0,
  });
});

it('ein Konzept kommt als ein Schritt ins Projekt und steht ohne Überschneidung', () => {
  const sofa = article('Sofa', [2000, 900, 800]);
  const chair = article('Stuhl', [500, 500, 900]);
  const giant = article('Halle', [9000, 900, 800]);
  const rug = article('Ohne Maße', null);
  const line = { reason: 'passt', quantity: 1, at: 'wall' as const };
  const items = [
    { ...line, id: sofa.id },
    { ...line, id: chair.id, quantity: 2 },
    { ...line, id: giant.id },
    { ...line, id: rug.id },
  ];
  const records = [sofa, chair, giant, rug];
  const pieces = piecesOf({ items }, records, room!, new Set([`${chair.id} 1`]));
  expect(pieces.map(({ record, spot }) => [record.fields.name, spot !== undefined])).toEqual([
    ['Sofa', true],
    ['Stuhl', true],
    ['Stuhl', false],
    ['Halle', false],
  ]);

  const all = piecesOf({ items }, records, room!, new Set());
  const { command, ids } = placePieces(history.document, levelId, all, undefined);
  const placed = execute(history, command, AT);
  const plan = planOfLevel(placed.document, levelId)!;
  expect(Object.keys(placed.document.entities.placements).sort()).toEqual([...ids].sort());
  expect(ids).toHaveLength(3);
  expect(collisionsOf(plan)).toEqual([]);
  // Zwei gleiche Stühle teilen sich eine Kopie des Artikels.
  expect(Object.keys(placed.document.entities.products)).toHaveLength(2);
  expect(planOfLevel(undo(placed).document, levelId)!.bodies).toHaveLength(0);
});

it('Farben und Materialien werden ein gültiges Moodboard', () => {
  const colors = Array.from({ length: 8 }, (_, i) => ({ name: `Ton ${i}`, color: '#aabbcc' }));
  const command = boardOf('', colors, ['Eiche', 'Leinen'], 'a'.repeat(64));
  const { boards } = execute(history, command, AT).document.entities;
  expect(Object.values(boards)[0]).toMatchObject({ title: 'Neues Moodboard' });
});
