import { describe, expect, it } from 'vitest';
import {
  FURNITURE_TEMPLATES,
  newId,
  partListOf,
  quantitiesOf,
  wallsAroundRoom,
  type Command,
  type DefinitionData,
} from '../src/index';
import { addLevel, LEVEL, run, start, uid } from './helpers';

const M2 = 1e6;
const walls = wallsAroundRoom(undefined, [0, 0], [4200, 3600], 115).map((wall) => ({
  ...wall,
  id: newId(),
}));
const room = uid(50);
const oak = uid(60);
const base = () =>
  run(
    start(),
    addLevel,
    {
      type: 'addWalls',
      levelId: LEVEL,
      walls,
      room: { id: room, name: 'Wohnen', at: [2000, 2000] },
    },
    {
      type: 'addMaterial',
      id: oak,
      material: { name: 'Eiche', color: '#b08050', roughness: 0.6, metalness: 0 },
    },
  );
const amounts = (history: ReturnType<typeof base>, kind: string) =>
  quantitiesOf(history.document).filter((row) => row.kind === kind);
const height = () => Object.values(base().document.entities.levels)[0]!.height;
const cabinet = (id: string): Command => ({
  type: 'addBody',
  id,
  definitionId: uid(70),
  definition: {
    ...structuredClone(FURNITURE_TEMPLATES.cabinet),
    kind: 'furniture',
  } as DefinitionData,
  levelId: LEVEL,
  position: [2000, 2000, 0],
  rotation: 0,
});

describe('Mengenliste', () => {
  it('misst Boden und Innenwände, ohne Öffnungen', () => {
    expect(amounts(base(), 'floor')[0]!.amount / M2).toBeCloseTo(4.2 * 3.6, 9);
    const whole = (2 * (4200 + 3600) * height()) / M2;
    expect(amounts(base(), 'wall')[0]!.amount / M2).toBeCloseTo(whole, 9);
    const door: Command = {
      type: 'addOpening',
      id: uid(51),
      opening: {
        kind: 'door',
        wallId: walls[0]!.id,
        offset: 1000,
        width: 885,
        height: 2010,
        sill: 0,
      },
    };
    expect(amounts(run(base(), door), 'wall')[0]!.amount / M2).toBeCloseTo(whole - 0.885 * 2.01, 9);
  });

  it('ein Materialwechsel verschiebt die Fläche, die Summe bleibt', () => {
    const before = amounts(base(), 'wall');
    const after = amounts(
      run(
        base(),
        { type: 'updateWalls', ids: [walls[0]!.id], changes: { materialId: oak } },
        { type: 'updateRoom', id: room, changes: { floorMaterialId: oak } },
      ),
      'wall',
    );
    expect(after).toHaveLength(2);
    const painted = after.find(({ materialId }) => materialId === oak)!;
    expect([4200, 3600].map((side) => (side * height()) / M2)).toContainEqual(
      expect.closeTo(painted.amount / M2, 6),
    );
    expect(after.reduce((sum, { amount }) => sum + amount, 0)).toBeCloseTo(before[0]!.amount, 3);
  });

  it('zählt Möbel als Stück und ihre Platten nach Platz und Dicke', () => {
    const one = run(base(), cabinet(uid(80)));
    const two = run(one, {
      type: 'repeatBody',
      id: uid(81),
      placementId: uid(80),
      position: [0, 0, 0],
    });
    expect(amounts(two, 'piece')).toMatchObject([{ label: 'Schrank', amount: 2 }]);
    const front = (history: typeof one) =>
      amounts(history, 'board').filter(({ slot }) => slot === 'front');
    // Vier Felder zu 720 mm, unten 1400 und oben 991 mm hoch.
    expect(front(one)[0]!.amount / M2).toBeCloseTo(4 * 0.72 * (1.4 + 0.991), 9);
    expect(front(two)[0]!.amount).toBeCloseTo(2 * front(one)[0]!.amount, 3);
    expect(partListOf(two.document).reduce((sum, { count }) => sum + count, 0)).toBe(88);
  });
});
