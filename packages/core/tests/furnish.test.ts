import { describe, expect, it } from 'vitest';
import {
  collisionsOf,
  furnish,
  newId,
  openingsOf,
  planOfLevel,
  wallsAroundRoom,
  type Command,
  type FurnishWish,
  type History,
  type Spot,
} from '../src/index';
import { addLevel, LEVEL, run, start, uid } from './helpers';

const walls = wallsAroundRoom(undefined, [0, 0], [5000, 4000], 200).map((wall, i) => ({
  ...wall,
  id: uid(10 + i),
}));
const room = (...more: Command[]) =>
  run(
    start(),
    addLevel,
    {
      type: 'addWalls',
      levelId: LEVEL,
      walls,
      room: { id: uid(20), name: 'Wohnen', at: [1000, 1000] },
    },
    ...more,
  );
const body = ({ size }: FurnishWish, { position, rotation }: Spot): Command => ({
  type: 'addBody',
  id: newId(),
  definitionId: newId(),
  definition: { kind: 'box', name: 'Möbel', size, color: '#aaaaaa' },
  levelId: LEVEL,
  position,
  rotation,
});
function place(history: History, wishes: FurnishWish[]) {
  const plan = planOfLevel(history.document, LEVEL)!;
  const spots = furnish(plan, plan.regions[0]!, wishes);
  const bodies = spots.flatMap((spot, i) => (spot ? [body(wishes[i]!, spot)] : []));
  const after = planOfLevel(run(history, ...bodies).document, LEVEL)!;
  return { spots, collisions: collisionsOf(after) };
}

const sofa: FurnishWish = { size: [2200, 950, 800], at: 'wall' };
const table: FurnishWish = { size: [1000, 600, 400], at: 'middle' };
const shelf: FurnishWish = { size: [800, 400, 2000], at: 'wall' };

describe('Möbel in einen Raum stellen', () => {
  it('stellt an die Wand und in die Mitte, ohne dass etwas ineinander steht', () => {
    const { spots, collisions } = place(room(), [sofa, table, shelf, shelf]);
    expect(spots.every(Boolean)).toBe(true);
    expect(collisions).toEqual([]);
    // Der Rücken berührt die lange Wand.
    const [, y] = spots[0]!.position;
    expect(Math.min(y, 4000 - y)).toBeCloseTo(475, 6);
  });

  it('weicht einem vorhandenen Möbel aus', () => {
    const first = place(room(), [sofa]).spots[0]!;
    const { spots, collisions } = place(room(body(sofa, first)), [sofa]);
    expect(spots[0]).toBeDefined();
    expect(spots[0]).not.toEqual(first);
    expect(collisions).toEqual([]);
  });

  it('hält Türen ganz frei und Fenster nur über der Brüstung', () => {
    // Beide langen und eine kurze Wand sind voller Türen, in der letzten ist ein Fenster.
    const long = (wall: (typeof walls)[number]) =>
      Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
    const openings = walls.map((wall, i): Command => {
      const width = long(wall) - 600;
      const base = { wallId: wall.id, offset: 300, width, height: 1400 };
      return {
        type: 'addOpening',
        id: uid(40 + i),
        opening:
          i === 3
            ? { ...base, kind: 'window', sill: 900 }
            : { ...base, kind: 'passage', height: 2000, sill: 0 },
      };
    });
    // Durchgänge halten vor sich ihre eigene Breite frei, hier also fast den ganzen Raum.
    const tight = room(...openings.slice(3));
    const low: FurnishWish = { size: [3400, 400, 850], at: 'wall' };
    const high: FurnishWish = { size: [3400, 400, 1200], at: 'wall' };
    const window = walls[3]!;
    const on = ({ position: [x] }: Spot) => Math.abs(x - window.start[0]) < 400;
    const all = (wish: FurnishWish) =>
      place(tight, [wish, wish, wish, wish]).spots.filter((spot) => spot !== undefined);
    expect(all(low).some(on)).toBe(true);
    expect(all(high).some(on)).toBe(false);
    expect(place(room(...openings), [sofa, table]).spots).toEqual([undefined, undefined]);
  });

  it('zählt die Öffnungen eines Raums, auch wenn eine Wand an zwei Räumen entlangläuft', () => {
    const [long] = walls;
    const window = (n: number, offset: number): Command => ({
      type: 'addOpening',
      id: uid(40 + n),
      opening: { wallId: long!.id, kind: 'window', offset, width: 600, height: 1000, sill: 900 },
    });
    const split: Command = {
      type: 'addWalls',
      levelId: LEVEL,
      walls: [{ id: uid(60), start: [2500, -100], end: [2500, 4100], thickness: 100 }],
    };
    const plan = planOfLevel(
      room(window(0, 300), window(1, 1100), window(2, 3800), split).document,
      LEVEL,
    )!;
    expect(plan.regions.map((region) => openingsOf(plan, region).length).sort()).toEqual([1, 2]);
  });

  it('lässt weg, was zu breit, zu hoch oder zu viel ist', () => {
    expect(place(room(), [{ ...sofa, size: [5100, 500, 500] }]).spots).toEqual([undefined]);
    expect(place(room(), [{ ...shelf, size: [500, 500, 2600] }]).spots).toEqual([undefined]);
    const { spots, collisions } = place(room(), Array<FurnishWish>(12).fill(sofa));
    expect(spots.filter(Boolean).length).toBeLessThan(12);
    expect(collisions).toEqual([]);
  });
});
