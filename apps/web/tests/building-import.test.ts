import {
  createDocument,
  execute,
  newId,
  planOfLevel,
  startHistory,
  undo,
} from '@interior-studio/core';
import type { IfcBuilding } from '@interior-studio/io';
import { describe, expect, it } from 'vitest';
import { importCommand } from '@/modules/model/building-import';

const AT = '2027-01-02T09:00:00.000Z';
const wall = (start: [number, number], end: [number, number]) => ({
  start,
  end,
  thickness: 200,
  height: 2500,
  openings: [],
});

describe('Gebäude übernehmen', () => {
  it('stellt das übrige Modell an seinen Ort und lässt sich mit einem Schritt entfernen', () => {
    const building: IfcBuilding = {
      oddWalls: 0,
      oddOpenings: 0,
      ignored: 0,
      shift: [0, 0],
      levels: [
        {
          name: 'EG',
          elevation: 0,
          height: 2500,
          walls: [
            wall([0, 0], [4000, 0]),
            wall([4000, 0], [4000, 3000]),
            wall([4000, 3000], [0, 3000]),
            wall([0, 3000], [0, 0]),
          ],
          rooms: [{ name: 'Küche', at: [2000, 1500] }],
          rest: { meshes: [], origin: [500, 700, 100], size: [1000, 600, 800], count: 2 },
        },
      ],
    };
    const start = startHistory(createDocument({ id: newId(), number: '1', title: 'Haus', at: AT }));
    const { command, levelIds } = importCommand(start.document, building, [
      { name: 'Haus EG', sha256: 'a'.repeat(64), size: [1000, 600, 800], origin: [500, 700, 100] },
    ]);
    const done = execute(start, command, AT);
    const plan = planOfLevel(done.document, levelIds[0]!)!;
    expect(plan.rooms).toMatchObject([{ state: 'closed' }]);
    expect(plan.bodies[0]!.footprint.map((point) => point.map(Math.round))).toEqual(
      expect.arrayContaining([
        [500, 700],
        [1500, 1300],
      ]),
    );
    expect(plan.bodies[0]!.placement.transform.position[2]).toBe(100);
    expect(undo(done).document.entities).toEqual(start.document.entities);
  });
});
