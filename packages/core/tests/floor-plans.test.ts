import { describe, expect, it } from 'vitest';
import { analyzeWalls, vec, type Vec2, type Wall } from '../src/index';
import { AT, LEVEL, uid } from './helpers';
import { generator } from './random';

/**
 * Prototyp P3: 200 Testgrundrisse. Die erwarteten Flächen stammen nie aus dem geprüften Code,
 * sondern aus der Bauweise des Grundrisses oder aus einem zweiten, einfacheren Rechenweg.
 */
interface Case {
  name: string;
  walls: [Vec2, Vec2, number][];
  areas: number[];
}
const { clip, cross, distance, leftOf, minus, plus, signedArea, times, unit } = vec;

const toWalls = (list: Case['walls']): Wall[] =>
  list.map(([start, end, thickness], index) => ({
    id: uid(1000 + index),
    type: 'wall',
    levelId: LEVEL,
    start,
    end,
    thickness,
    createdAt: AT,
    updatedAt: AT,
  }));

function turned({ name, walls, areas }: Case, angle: number, by: Vec2): Case {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const move = ([x, y]: Vec2): Vec2 => [x * c - y * s + by[0], x * s + y * c + by[1]];
  return { name, areas, walls: walls.map(([a, b, t]) => [move(a), move(b), t]) };
}
const closed = (corners: Vec2[], thickness: number): Case['walls'] =>
  corners.map((corner, i) => [corner, corners[(i + 1) % corners.length]!, thickness]);

/** Rechteck, das immer weiter durch gerade Wände geteilt wird. Jeder Raum bleibt ein Rechteck. */
function divided(random: () => number): Case {
  const between = (a: number, b: number) => a + random() * (b - a);
  const walls: Case['walls'] = [];
  const cells: { min: Vec2; max: Vec2; t: [number, number, number, number] }[] = [];
  const split = (min: Vec2, max: Vec2, t: [number, number, number, number], depth: number) => {
    const axis = max[0] - min[0] > max[1] - min[1] ? 0 : 1;
    const size = max[axis] - min[axis];
    if (depth === 0 || size < 2600) {
      cells.push({ min, max, t });
      return;
    }
    const at = min[axis] + between(1200, size - 1200);
    const thickness = between(60, 300);
    const [a, b]: [Vec2, Vec2] = axis
      ? [
          [min[0], at],
          [max[0], at],
        ]
      : [
          [at, min[1]],
          [at, max[1]],
        ];
    walls.push(random() < 0.5 ? [a, b, thickness] : [b, a, thickness]);
    const first: typeof t = axis ? [t[0], t[1], t[2], thickness] : [t[0], thickness, t[2], t[3]];
    const second: typeof t = axis ? [t[0], t[1], thickness, t[3]] : [thickness, t[1], t[2], t[3]];
    split(min, b.map((v, i) => (i === axis ? at : max[i]!)) as Vec2, first, depth - 1);
    split(a.map((_, i) => (i === axis ? at : min[i]!)) as Vec2, max, second, depth - 1);
  };
  const [w, h] = [between(3000, 15_000), between(3000, 12_000)];
  const outer = Array.from({ length: 4 }, () => between(100, 450)) as [
    number,
    number,
    number,
    number,
  ];
  const [left, right, bottom, top] = outer;
  walls.push([[0, 0], [w, 0], bottom], [[w, 0], [w, h], right], [[w, h], [0, h], top]);
  walls.push([[0, h], [0, 0], left]);
  split([0, 0], [w, h], outer, 3);
  return {
    name: 'geteiltes Rechteck',
    walls,
    areas: cells.map(
      ({ min, max, t }) =>
        (max[0] - min[0] - (t[0] + t[1]) / 2) * (max[1] - min[1] - (t[2] + t[3]) / 2),
    ),
  };
}

/** Schiefwinkliges Vieleck mit schrägen Trennwänden. Gegenrechnung: Halbebenen schneiden. */
function oblique(random: () => number): Case {
  for (;;) {
    const count = 3 + Math.floor(random() * 5);
    const angles = Array.from({ length: count }, () => random() * 2 * Math.PI).sort(
      (a, b) => a - b,
    );
    const outline = angles.map((angle): Vec2 => [7000 * Math.cos(angle), 5000 * Math.sin(angle)]);
    type Side = { from: Vec2; to: Vec2; t: number };
    const walls: Case['walls'] = [];
    let cells: Side[][] = [
      outline.map((from, i) => {
        const to = outline[(i + 1) % count]!;
        const t = 80 + random() * 320;
        walls.push([from, to, t]);
        return { from, to, t };
      }),
    ];
    for (let cut = 0; cut < 2; cut++) {
      cells = cells.flatMap((cell) => {
        const i = Math.floor(random() * cell.length);
        const j = (i + 1 + Math.floor(random() * (cell.length - 1))) % cell.length;
        const [first, second] = [cell[Math.min(i, j)]!, cell[Math.max(i, j)]!];
        const point = ({ from, to }: Side) => vec.between(from, to, 0.3 + random() * 0.4);
        const [a, b] = [point(first), point(second)];
        const t = 60 + random() * 240;
        walls.push([a, b, t]);
        const [low, high] = [Math.min(i, j), Math.max(i, j)];
        return [
          [
            ...cell.slice(0, low),
            { ...first, to: a },
            { from: a, to: b, t },
            { ...second, from: b },
            ...cell.slice(high + 1),
          ],
          [
            { ...first, from: a },
            ...cell.slice(low + 1, high),
            { ...second, to: b },
            { from: b, to: a, t },
          ],
        ];
      });
    }
    // Zu schmale Zwickel gehören in den Test für Problemfälle, nicht hierher.
    const clear = cells.map((cell) => {
      let polygon = cell.map(({ from }) => from);
      for (const { from, to, t } of cell) {
        const normal = leftOf(unit(minus(to, from)));
        polygon = clip(polygon, plus(from, times(normal, t / 2)), normal);
      }
      const roomy = cell.every(({ from, to, t }, i) => {
        const before = cell.at(i - 1)!;
        const sharp = cross(unit(minus(before.to, before.from)), unit(minus(to, from)));
        const kept = polygon.filter((point, k) => {
          const following = polygon[(k + 1) % polygon.length]!;
          const normal = leftOf(unit(minus(to, from)));
          const away = (p: Vec2) => Math.abs(vec.dot(minus(p, from), normal) - t / 2);
          return away(point) < 0.01 && away(following) < 0.01 && distance(point, following) > 10;
        });
        return distance(from, to) > 900 && sharp > 0.35 && kept.length === 1;
      });
      return { area: signedArea(polygon), roomy };
    });
    if (clear.every(({ roomy }) => roomy))
      return { name: 'schiefwinklig', walls, areas: clear.map(({ area }) => area) };
  }
}

/** Rechteckiger Raum mit Wandstummeln und freistehenden Pfeilern. */
function furnished(random: () => number): Case {
  const t = 100 + random() * 200;
  const [w, h] = [6000 + random() * 4000, 5000 + random() * 3000];
  const walls = closed(
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    t,
  );
  let area = (w - t) * (h - t);
  const stub = 800 + random() * 800;
  const thin = 60 + random() * 200;
  walls.push([[2000, 0], [2000, stub], thin]);
  area -= (stub - t / 2) * thin;
  const pillar = 200 + random() * 300;
  const long = 300 + random() * 1000;
  walls.push([[4000, 2500], [4000 + long, 2500], pillar]);
  area -= long * pillar;
  return { name: 'mit Stummel und Pfeiler', walls, areas: [area] };
}

/** L- und U-Form sowie ein Kreuz aus zwei durchgehenden Wänden. */
function angular(random: () => number, kind: number): Case {
  const t = 100 + random() * 250;
  const u = () => 1500 + random() * 2500;
  const [a, b, c, d, e] = [u(), u(), u(), u(), u()];
  if (kind === 2) {
    const [w, h] = [a + b, c + d];
    return {
      name: 'Kreuz',
      walls: [
        ...closed(
          [
            [0, 0],
            [w, 0],
            [w, h],
            [0, h],
          ],
          t,
        ),
        [[a, 0], [a, h], 100],
        [[w, c], [0, c], 120],
      ],
      areas: [a, b].flatMap((x) => [c, d].map((y) => (x - t / 2 - 50) * (y - t / 2 - 60))),
    };
  }
  const corners: Vec2[] =
    kind === 0
      ? [
          [0, 0],
          [a + b, 0],
          [a + b, c],
          [a, c],
          [a, c + d],
          [0, c + d],
        ]
      : [
          [0, 0],
          [a + b + e, 0],
          [a + b + e, c + d],
          [a + b, c + d],
          [a + b, c],
          [a, c],
          [a, c + d],
          [0, c + d],
        ];
  const around = corners.reduce(
    (sum, corner, i) => sum + distance(corner, corners[(i + 1) % corners.length]!),
    0,
  );
  // Rechtwinkliges Vieleck nach innen versetzt: vier Ecken mehr nach außen als nach innen.
  const area = signedArea(corners) - (around * t) / 2 + 4 * (t / 2) ** 2;
  return { name: kind === 0 ? 'L-Form' : 'U-Form', walls: closed(corners, t), areas: [area] };
}

function allCases(): Case[] {
  const random = generator(2027);
  return Array.from({ length: 200 }, (_, index) => {
    const plan =
      index < 80
        ? divided(random)
        : index < 140
          ? oblique(random)
          : index < 170
            ? furnished(random)
            : angular(random, index % 3);
    return turned(plan, random() * 2 * Math.PI, [random() * 50_000, random() * 50_000]);
  });
}

function verdict({ walls, areas }: Case): string | undefined {
  const { regions, outlines, walls: shapes, joints, problems } = analyzeWalls(toWalls(walls), []);
  if (problems.length > 0) return `Problem gemeldet: ${problems[0]!.code}`;
  if (regions.length !== areas.length) return `${regions.length} statt ${areas.length} Räume`;
  const sort = (list: number[]) => [...list].sort((a, b) => a - b);
  const actual = sort(regions.map(({ area }) => area));
  const off = sort(areas).findIndex((area, i) => Math.abs(area - actual[i]!) > 1);
  if (off >= 0) return `Fläche ${actual[off]} statt ${sort(areas)[off]} mm²`;
  // Räume und Wände müssen das Haus lückenlos füllen.
  const size = (polygon: Vec2[]) => Math.abs(signedArea(polygon));
  const pieces = [...shapes.values()].flatMap((shape) => shape.pieces);
  const solid = [...pieces, ...joints].reduce((sum, polygon) => sum + size(polygon), 0);
  const inside = regions.reduce((sum, { area }) => sum + area, 0);
  const house = Math.max(...outlines.map((edges) => size(edges.map(({ from }) => from))));
  return Math.abs(house - solid - inside) > 10
    ? `Lücke von ${house - solid - inside} mm²`
    : undefined;
}

describe('P3: Testgrundrisse', () => {
  it('mindestens 195 von 200 sind gültig', () => {
    const failures = allCases().flatMap((plan, index) => {
      const problem = verdict(plan);
      return problem ? [`${index} ${plan.name}: ${problem}`] : [];
    });
    expect(failures).toEqual([]);
  });

  it('die Reihenfolge und Laufrichtung der Wände ändert nichts', () => {
    const random = generator(7);
    for (const plan of allCases().filter((_, index) => index % 5 === 0)) {
      const walls = plan.walls
        .map((wall) => ({ wall, key: random() }))
        .sort((a, b) => a.key - b.key)
        .map(({ wall: [a, b, t] }): Case['walls'][number] =>
          random() < 0.5 ? [a, b, t] : [b, a, t],
        );
      expect(verdict({ ...plan, walls }), plan.name).toBeUndefined();
    }
  });

  it('ein Raum mit 12 Wänden und 6 Öffnungen ist weit unter 200 ms berechnet', () => {
    const corners = Array.from({ length: 12 }, (_, i): Vec2 => {
      const angle = (i / 12) * 2 * Math.PI;
      return [5000 * Math.cos(angle), 5000 * Math.sin(angle)];
    });
    const walls = toWalls(closed(corners, 200));
    const openings = walls.slice(0, 6).map((wall, i) => ({
      id: uid(3000 + i),
      type: 'opening' as const,
      wallId: wall.id,
      kind: 'window' as const,
      offset: 500,
      width: 1000,
      height: 1200,
      sill: 900,
      createdAt: AT,
      updatedAt: AT,
    }));
    const begin = performance.now();
    for (let i = 0; i < 20; i++) analyzeWalls(walls, openings);
    expect((performance.now() - begin) / 20).toBeLessThan(50);
  });
});

describe('Problemfälle', () => {
  const analyze = (walls: Case['walls']) => analyzeWalls(toWalls(walls), []);
  const codes = (walls: Case['walls']) => analyze(walls).problems.map(({ code }) => code);

  it('aufeinanderliegende Wände werden gemeldet, der Raum bleibt', () => {
    const room = closed(
      [
        [0, 0],
        [4000, 0],
        [4000, 3000],
        [0, 3000],
      ],
      200,
    );
    const doubled = [...room, [[1000, 0], [3000, 0], 100]] as Case['walls'];
    expect(codes(doubled)).toEqual(['wall-overlap']);
    expect(analyze(doubled).regions[0]?.area).toBeCloseTo(3800 * 2800, 3);
  });

  it('eine Wand, die kürzer ist als ihre Anschlüsse, wird gemeldet', () => {
    expect(
      codes([
        [[0, 0], [3000, 0], 400],
        [[3000, 0], [3000, 100], 400],
        [[3000, 100], [0, 100], 400],
      ]),
    ).toContain('wall-too-short');
  });

  it('spitze Ecken werden außen gekappt und stehen nicht meterweit vor', () => {
    const { outlines } = analyze([
      [[0, 0], [5000, 0], 200],
      [[0, 0], [5000, 300], 200],
    ]);
    for (const { from } of outlines.flat()) expect(from[0]).toBeGreaterThan(-500);
  });

  it('wo für einen Raum kein Platz ist, entsteht keiner', () => {
    const narrow = closed(
      [
        [0, 0],
        [4000, 0],
        [4000, 150],
        [0, 150],
      ],
      200,
    );
    expect(analyze(narrow).regions).toEqual([]);
  });

  it('ohne Wände und mit einer einzelnen Wand geht alles auf', () => {
    expect(analyze([])).toMatchObject({ regions: [], outlines: [], problems: [] });
    const { regions, outlines, walls } = analyze([[[0, 0], [1000, 0], 100]]);
    expect(regions).toEqual([]);
    expect(outlines[0]).toHaveLength(4);
    expect([...walls.values()][0]?.corners).toEqual({
      start: { left: [0, 50], right: [0, -50] },
      end: { left: [1000, 50], right: [1000, -50] },
    });
  });
});
