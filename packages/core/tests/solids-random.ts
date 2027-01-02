import type { Point3 } from '../src/index';

type Body = [position: Point3, size: Point3, rotation: number];

/** Prüft Punkte im gedrehten Rechteck. Unabhängig vom Kern, in dessen eigenen Achsen gerechnet. */
function inside([position, size, rotation]: Body): (x: number, y: number) => boolean {
  const angle = (-rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return (x, y) => {
    const [dx, dy] = [x - position[0], y - position[1]];
    return (
      Math.abs(dx * cos - dy * sin) < size[0] / 2 - 1 &&
      Math.abs(dx * sin + dy * cos) < size[1] / 2 - 1
    );
  };
}

/** Zufällige Paare und ob ein Punktraster eine gemeinsame Stelle findet. Immer dieselbe Folge. */
export function randomPlans(count: number): { first: Body; second: Body; hit: boolean }[] {
  let seed = 7;
  const next = (from: number, to: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return Math.round(from + ((to - from) * seed) / 2_147_483_647);
  };
  const body = (): Body => [
    [next(1200, 3000), next(1200, 2400), 0],
    [next(50, 1000), next(50, 1000), 800],
    next(0, 359),
  ];
  return Array.from({ length: count }, () => {
    const [first, second] = [body(), body()];
    const [inFirst, inSecond] = [inside(first), inside(second)];
    let hit = false;
    for (let x = 200; x <= 4000 && !hit; x += 12)
      for (let y = 200; y <= 3400 && !hit; y += 12) hit = inFirst(x, y) && inSecond(x, y);
    return { first, second, hit };
  });
}
