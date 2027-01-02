import type { Underlay } from '../document/schema';
import { distance, minus, plus, type Vec2 } from './vec';

export type UnderlayPlace = Pick<Underlay, 'position' | 'rotation' | 'scale' | 'origin'>;

const turn = ([x, y]: Vec2, degrees: number): Vec2 => {
  const angle = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [x * cos - y * sin, x * sin + y * cos];
};
const exact = (point: Vec2): Vec2 => point.map((value) => Math.round(value * 1000) / 1000) as Vec2;

/** Von der Vorlage in den Plan. */
export function underlayToPlan(place: UnderlayPlace, point: Vec2): Vec2 {
  const [x, y] = minus(point, place.origin ?? [0, 0]);
  return plus(place.position, turn([x * place.scale, y * place.scale], place.rotation));
}

/** So weit vom Nullpunkt entfernt gilt eine Zeichnung noch als absichtlich dort gezeichnet. */
const NEAR = 200_000;

/** Erste Lage einer Zeichnung: am eigenen Nullpunkt oder, wenn der weit weg ist, am Nullpunkt des Plans. */
export function placeUnderlay(bounds: { min: Vec2; max: Vec2 }, scale: number): UnderlayPlace {
  const far = [...bounds.min, ...bounds.max].some((value) => Math.abs(value) * scale > NEAR);
  return {
    position: [0, 0],
    rotation: 0,
    scale,
    ...(far && { origin: [...bounds.min] as Vec2 }),
  };
}

/** Zwei Punkte im Plan sagen, was gemeint ist. */
export type UnderlayAdjustment =
  /** Der erste Punkt rückt auf den zweiten. */
  | { kind: 'move' }
  /** Die Strecke liegt danach genau waagerecht oder senkrecht, je nachdem, was näher ist. */
  | { kind: 'straighten' }
  /** Die Strecke ist danach so lang wie angegeben. */
  | { kind: 'scale'; length: number };

/** Der erste Punkt bleibt beim Drehen und Skalieren liegen. */
export function adjustUnderlay(
  place: UnderlayPlace,
  adjustment: UnderlayAdjustment,
  from: Vec2,
  to: Vec2,
): Partial<UnderlayPlace> | undefined {
  const span = distance(from, to);
  if (span < 1e-6) return undefined;
  if (adjustment.kind === 'move') return { position: exact(plus(place.position, minus(to, from))) };
  const [x, y] = minus(place.position, from);
  if (adjustment.kind === 'scale') {
    const factor = adjustment.length / span;
    return {
      scale: place.scale * factor,
      position: exact(plus(from, [x * factor, y * factor])),
    };
  }
  const angle = (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
  const missing = Math.round(angle / 90) * 90 - angle;
  return {
    rotation: (((place.rotation + missing) % 360) + 360) % 360,
    position: exact(plus(from, turn([x, y], missing))),
  };
}
