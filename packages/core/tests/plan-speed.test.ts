import { expect, it } from 'vitest';
import { drawPlan, type History, type Vec2 } from '../src/index';
import { addLevel, LEVEL, run, start, uid } from './helpers';

/** Vier mal drei Räume in einer Reihe aus durchgehenden Wänden, mit einem Fenster je Raum. */
function house(columns: number, rows: number): History {
  let next = 1000;
  const walls: { id: string; start: Vec2; end: Vec2; thickness: number }[] = [];
  const add = (start: Vec2, end: Vec2) =>
    walls.push({ id: uid(next++), start, end, thickness: 115 });
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column < columns; column++)
      add([column * 4000, row * 3000], [(column + 1) * 4000, row * 3000]);
  for (let column = 0; column <= columns; column++)
    for (let row = 0; row < rows; row++)
      add([column * 4000, row * 3000], [column * 4000, (row + 1) * 3000]);
  const history = run(start(), addLevel, { type: 'addWalls', levelId: LEVEL, walls });
  return run(
    history,
    ...walls.slice(0, columns * rows).map(({ id }) => ({
      type: 'addOpening' as const,
      id: uid(next++),
      opening: {
        wallId: id,
        kind: 'window' as const,
        offset: 1000,
        width: 1200,
        height: 1300,
        sill: 900,
      },
    })),
  );
}
/** Mittlere Zeit für eine verschobene Wand samt neuer Zeichnung. Der Median verträgt Ausreißer. */
function measure(history: History): number {
  const id = Object.keys(history.document.entities.walls)[1]!;
  const times = Array.from({ length: 21 }, (_, i) => {
    const begin = performance.now();
    drawPlan(run(history, { type: 'moveWall', id, distance: i + 1 }).document, LEVEL, 50);
    return performance.now() - begin;
  });
  return times.sort((a, b) => a - b)[10]!;
}

it('ein Plan mit 17 Wänden und 6 Öffnungen ist in weit unter 200 ms neu berechnet', () => {
  const history = house(3, 2);
  expect(Object.keys(history.document.entities.walls)).toHaveLength(17);
  expect(measure(history)).toBeLessThan(200);
});

it('auch eine ganze Etage mit 100 Räumen', () => {
  expect(measure(house(10, 10))).toBeLessThan(1000);
});
