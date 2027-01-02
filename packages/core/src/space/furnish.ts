import type { Opening, Point3 } from '../document/schema';
import type { Region } from './analyze';
import { footprintOf, type LevelPlan } from './plan';
import { footprintsOverlap } from './solids';
import { contains, distance, dot, minus, plus, times, unit, type Vec2 } from './vec';

/** Ein Möbel, für das ein Platz gesucht wird: mit dem Rücken an der Wand oder frei im Raum. */
export interface FurnishWish {
  size: Point3;
  at: 'wall' | 'middle';
}
export interface Spot {
  position: Point3;
  rotation: number;
}

/** Zwischen zwei Möbeln an der Wand. */
const GAP = 50;
/** Um ein freistehendes Möbel, damit man daran vorbeikommt. */
const WALKWAY = 600;
const STEP = 50;
/** So weit ragt ein Möbel höchstens vor ein Fenster, wenn es höher ist als die Brüstung. */
const WINDOW_DEPTH = 300;

/**
 * Sucht für jedes Möbel der Reihe nach einen freien Platz in einer Raumfläche. Türen und Durchgänge
 * bleiben frei, ebenso Fenster über niedriger Brüstung. Ohne Platz steht `undefined` da: Lieber kein
 * Vorschlag als einer, der nicht passt.
 */
export function furnish(
  plan: LevelPlan,
  region: Region,
  wishes: readonly FurnishWish[],
): (Spot | undefined)[] {
  const near = nearTo(region);
  const taken = plan.bodies.map(({ footprint }) => footprint).filter(near);
  const walls = [...plan.walls.values()].flatMap(({ pieces }) => pieces).filter(near);
  const zones = openingZones(plan).filter(({ polygon }) => near(polygon));
  return wishes.map(({ size, at }) => {
    const fits = (spot: Spot, clearance: number) => {
      const own = footprintOf(spot, size);
      const wide = footprintOf(spot, [size[0] + 2 * clearance, size[1] + 2 * clearance, size[2]]);
      return (
        size[2] <= plan.level.height &&
        contains(region.polygon, [spot.position[0], spot.position[1]]) &&
        !region.holes.some((hole) => contains(hole, [spot.position[0], spot.position[1]])) &&
        !walls.some((piece) => footprintsOverlap(own, piece)) &&
        !zones.some(({ polygon, above }) => size[2] > above && footprintsOverlap(own, polygon)) &&
        !taken.some((other) => footprintsOverlap(wide, other))
      );
    };
    const spot =
      at === 'wall'
        ? wallSpots(region, size).find((candidate) => fits(candidate, GAP))
        : middleSpots(region).find((candidate) => fits(candidate, WALKWAY));
    if (spot) taken.push(footprintOf(spot, size));
    return spot;
  });
}

/** Was weiter weg liegt, kann nicht stören. Ohne diese Auswahl dauert die Suche in großen Häusern lange. */
function nearTo({ polygon }: Region): (other: readonly Vec2[]) => boolean {
  const rangeOf = (points: readonly Vec2[], axis: 0 | 1) => {
    const values = points.map((point) => point[axis]);
    return [Math.min(...values), Math.max(...values)] as const;
  };
  const room = [rangeOf(polygon, 0), rangeOf(polygon, 1)] as const;
  return (other) =>
    ([0, 1] as const).every((axis) => {
      const [low, high] = rangeOf(other, axis);
      return low <= room[axis][1] + WALKWAY && high >= room[axis][0] - WALKWAY;
    });
}

/** Öffnungen in den Wandseiten einer Raumfläche, ohne die hinter einer anstoßenden Wand. */
export const openingsOf = (plan: LevelPlan, { edges }: Region): Opening[] =>
  plan.openings.filter(({ wallId, offset, width }) => {
    const wall = plan.walls.get(wallId)?.wall;
    if (!wall) return false;
    const along = unit(minus(wall.end, wall.start));
    const middle = offset + width / 2;
    return edges.some(({ on, from, to }) => {
      if (on?.wallId !== wallId) return false;
      const ends = [from, to].map((point) => dot(minus(point, wall.start), along));
      return Math.min(...ends) < middle && middle < Math.max(...ends);
    });
  });

/** Was vor und hinter einer Öffnung frei bleibt. `above`: Niedrigeres darf dort stehen. */
function openingZones(plan: LevelPlan): { polygon: Vec2[]; above: number }[] {
  return plan.openings.flatMap(({ wallId, kind, offset, width, sill }) => {
    const wall = plan.walls.get(wallId)?.wall;
    if (!wall) return [];
    const along = unit(minus(wall.end, wall.start));
    const out: Vec2 = [-along[1], along[0]];
    const depth = wall.thickness / 2 + (kind === 'window' ? WINDOW_DEPTH : width);
    const corner = (x: number, y: number): Vec2 =>
      plus(wall.start, plus(times(along, x), times(out, y)));
    const polygon = [
      corner(offset, -depth),
      corner(offset + width, -depth),
      corner(offset + width, depth),
      corner(offset, depth),
    ];
    return [{ polygon, above: kind === 'window' ? sill : 0 }];
  });
}

/** Plätze an allen Wandseiten, lange zuerst, jeweils von der Mitte nach außen. */
function wallSpots({ edges }: Region, [width, depth]: Point3): Spot[] {
  return edges
    .filter(({ on, from, to }) => on && distance(from, to) >= width)
    .sort((a, b) => distance(b.from, b.to) - distance(a.from, a.to))
    .flatMap(({ from, to }) => {
      const along = unit(minus(to, from));
      // Räume laufen gegen den Uhrzeigersinn, innen ist links.
      const inwards: Vec2 = [-along[1], along[0]];
      const angle = (Math.atan2(-along[1], -along[0]) * 180) / Math.PI;
      const rotation = Math.round((((angle % 360) + 360) % 360) * 1e6) / 1e6;
      const reach = (distance(from, to) - width) / 2;
      const middle = plus(from, times(along, distance(from, to) / 2));
      return fromMiddle(reach).map((shift): Spot => {
        const [x, y] = plus(plus(middle, times(along, shift)), times(inwards, depth / 2));
        return { position: [x, y, 0], rotation };
      });
    });
}

/** Ein Raster über den Raum, die Mitte zuerst. */
function middleSpots({ polygon }: Region): Spot[] {
  const [xs, ys] = [polygon.map(([x]) => x), polygon.map(([, y]) => y)];
  const center: Vec2 = [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
  // Große Räume bekommen ein gröberes Raster, damit die Suche kurz bleibt.
  const reach = [Math.max(...xs) - center[0], Math.max(...ys) - center[1]] as const;
  const step = Math.max(2 * STEP, Math.max(...reach) / 40);
  const spots: Vec2[] = [];
  for (let x = -reach[0]; x <= reach[0]; x += step)
    for (let y = -reach[1]; y <= reach[1]; y += step) spots.push([center[0] + x, center[1] + y]);
  return [center, ...spots]
    .sort((a, b) => distance(a, center) - distance(b, center))
    .map(([x, y]) => ({ position: [Math.round(x), Math.round(y), 0], rotation: 0 }));
}

function fromMiddle(reach: number): number[] {
  const shifts = [0];
  for (let shift = STEP; shift < reach; shift += STEP) shifts.push(shift, -shift);
  if (reach > 0) shifts.push(reach, -reach);
  return shifts;
}
