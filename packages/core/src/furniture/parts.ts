import type { Definition, Point3 } from '../document/schema';
import { evaluate, FormulaError, resolve, type Value } from './formula';

export type Furniture = Extract<Definition, { kind: 'furniture' }>;
/** Ein Teil aus Plattenmaterial. Ursprung ist die Ecke links vorn unten am Möbel. */
export interface Part {
  key: string;
  label: string;
  /** Laufende Nummer innerhalb der Regel. */
  index: number;
  /** Platz für ein Material, zum Beispiel „korpus“. */
  slot: string;
  origin: Point3;
  size: Point3;
  /** Wie viele lange und kurze Kanten einen Anleimer bekommen. */
  edges?: { long: number; short: number };
  /** Ohne Angabe ein Quader. */
  shape?: 'rounded' | 'cylinder';
  radius?: number;
  /** Ausschnitt ab der Ecke links vorn am Teil. */
  hole?: { origin: [number, number]; size: [number, number] };
  /** `false`: Polster, Keramik, Metall und Ähnliches, also nichts für den Zuschnitt. */
  board?: false;
  drawn?: true;
}

/** Ob ein Teil aus einer Platte entsteht. */
export const isBoard = ({ board }: Pick<Part, 'board'>): boolean => board !== false;
/** Ob das Möbel nach Maß gebaut wird. Ein Sofa oder Waschtisch wird dagegen gekauft. */
export const isMadeToMeasure = ({ rules }: Pick<Furniture, 'rules'>): boolean =>
  rules.some(isBoard);

const MAX_PARTS = 2000;
const cache = new WeakMap<Furniture, Part[]>();

/** Werte, die jede Formel eines Möbels kennt: seine Maße und die eigenen Parameter. */
export function valuesOf({ size, parameters }: Furniture): Record<string, Value> {
  const own = Object.entries(parameters).map(([name, { value }]) => [name, value]);
  return {
    ...(Object.fromEntries(own) as Record<string, Value>),
    breite: size[0],
    tiefe: size[1],
    höhe: size[2],
  };
}

/**
 * Alle Teile eines Möbels. Die Teile sind die Wahrheit: Modell, Plan und Stückliste lesen dieselbe
 * Liste. Wirft einen `FormulaError`, wenn eine Regel nicht aufgeht.
 */
export function partsOf(furniture: Furniture): Part[] {
  const known = cache.get(furniture);
  if (known) return known;
  const lookup = resolve(valuesOf(furniture));
  const parts: Part[] = [];
  for (const rule of furniture.rules) {
    const count = evaluate(rule.count, lookup);
    if (!Number.isInteger(count) || count < 0 || parts.length + count > MAX_PARTS)
      throw new FormulaError('number', rule.label);
    for (let index = 0; index < count; index += 1) {
      const inner = (name: string) => (name === 'i' ? index : lookup(name));
      const all = (values: readonly Value[]) =>
        values.map((value) => round(evaluate(value, inner))) as Point3;
      const size = all(rule.size);
      if (size.some((value) => value <= 0)) throw new FormulaError('number', rule.label);
      const { key, label, slot, edges, shape, board, drawn } = rule;
      const origin = all(rule.origin);
      const radius = rule.radius === undefined ? 0 : evaluate(rule.radius, inner);
      const hole = rule.hole && holeOf(rule.hole.map((value) => evaluate(value, inner)));
      // Ein Ausschnitt braucht ringsum Material, sonst wären es mehrere Teile.
      if (
        radius < 0 ||
        (hole &&
          [0, 1].some(
            (axis) =>
              hole.origin[axis]! < 1 || hole.origin[axis]! + hole.size[axis]! > size[axis]! - 1,
          ))
      )
        throw new FormulaError('number', rule.label);
      parts.push({
        key,
        label,
        index,
        slot,
        origin,
        size,
        ...(edges && { edges }),
        ...(shape && { shape }),
        ...(shape === 'rounded' && { radius: round(radius) }),
        ...(hole && { hole }),
        ...(board === false && { board }),
        ...(drawn && { drawn }),
      });
    }
  }
  cache.set(furniture, parts);
  return parts;
}

/** Breite oder Tiefe null heißt: kein Ausschnitt. */
function holeOf(values: number[]): Part['hole'] {
  const [x, y, width, depth] = values.map(round) as [number, number, number, number];
  return width > 0 && depth > 0 ? { origin: [x, y], size: [width, depth] } : undefined;
}

/** Ein Tausendstel Millimeter. Gröber gerundet blieben zwischen Teilen Lücken. */
const round = (value: number) => Math.round(value * 1000) / 1000;

export interface PartGroup {
  label: string;
  slot: string;
  count: number;
  /** Länge, Breite und Dicke, der Größe nach. */
  size: Point3;
  edges?: Part['edges'];
}

/** Gleiche Teile zusammengefasst, in der Reihenfolge der Regeln. */
export function groupParts(parts: readonly Part[]): PartGroup[] {
  const groups = new Map<string, PartGroup>();
  for (const { label, slot, size, edges } of parts) {
    const sorted = size.map((value) => Math.round(value * 10) / 10).sort((a, b) => b - a) as Point3;
    const key = JSON.stringify([label, slot, sorted, edges]);
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { label, slot, count: 1, size: sorted, ...(edges && { edges }) });
  }
  return [...groups.values()];
}
