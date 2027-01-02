import type { Product, ProjectDocument } from '../document/schema';
import { evaluate, FormulaError, resolve } from '../furniture/formula';
import { isBoard, isMadeToMeasure, partsOf, valuesOf, type Furniture } from '../furniture/parts';
import { quantitiesOf } from '../quantities';
import { planOfLevel, regionAt } from '../space/plan';
import { amountOf, percentOf, wageOf, withWaste, type Cents } from './money';
import {
  WORK_GROUPS,
  type Calculation,
  type CostRules,
  type Unit,
  type WorkGroup,
} from './records';

export interface FurnitureCost {
  materials: { label: string; amount: number; unit: Unit; price: number; cost: Cents }[];
  work: { label: string; group: WorkGroup; minutes: number }[];
  material: Cents;
  labour: Cents;
  /** Der Lohn nach Arbeitsbereich. */
  wages: Record<WorkGroup, Cents>;
  materialOverhead: Cents;
  labourOverhead: Cents;
  /** Selbstkosten. */
  cost: Cents;
  profit: Cents;
  net: Cents;
}

/** Warum sich ein Möbel nicht kalkulieren lässt. */
export class CostError extends Error {
  override name = 'CostError';
  constructor(
    readonly code: 'no-price' | 'formula',
    /** Die betroffene Zeile. */
    readonly label: string,
    options?: { cause: unknown },
  ) {
    super(`${code}: ${label}`, options);
  }
}

/**
 * Was eine Kostenformel kennt: die Werte des Möbels und dazu Mengen für alle Stücke zusammen,
 * nämlich `möbel`, `teile`, `kanten` in Metern, `fläche_korpus` in Quadratmetern je Materialplatz
 * und `anzahl_seite` je Teil.
 */
export function costValues(furniture: Furniture, count: number): Record<string, number | string> {
  const sums: Record<string, number> = { möbel: count, teile: 0, kanten: 0 };
  const add = (name: string, value: number) => (sums[name] = (sums[name] ?? 0) + value * count);
  for (const { key, slot, size, edges } of partsOf(furniture).filter(isBoard)) {
    const [length, width] = [...size].sort((a, b) => b - a) as [number, number, number];
    add('teile', 1);
    add('kanten', (length * (edges?.long ?? 0) + width * (edges?.short ?? 0)) / 1000);
    add(`fläche_${slot}`, (length * width) / 1e6);
    add(`anzahl_${key.replaceAll('-', '_')}`, 1);
  }
  // Der letzte Rest der Gleitkommarechnung darf keine Minute zusätzlich kosten.
  const tidy = Object.entries(sums).map(([name, value]) => [name, Math.round(value * 1e6) / 1e6]);
  return { ...valuesOf(furniture), ...(Object.fromEntries(tidy) as Record<string, number>) };
}

/** Zuschlagskalkulation. Jede Zeile wird auf Cent gerundet, Zuschläge gelten auf gerundete Summen. */
export function costFurniture(
  furniture: Furniture,
  count: number,
  rules: CostRules,
): FurnitureCost {
  const known = resolve(costValues(furniture, count));
  // Ein Regal hat keine Fronten. Dieselbe Regel ergibt dort null statt eines Fehlers.
  const lookup = (name: string): number => {
    try {
      return known(name);
    } catch (error) {
      if (error instanceof FormulaError && /^(anzahl|fläche)_/.test(name)) return 0;
      throw error;
    }
  };
  const value = (label: string, formula: string): number => {
    try {
      const result = evaluate(formula, lookup);
      if (result < 0) throw new FormulaError('number', formula);
      return Math.round(result * 1e6) / 1e6;
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error;
      throw new CostError('formula', label, { cause: error });
    }
  };
  const materials = rules.materials.flatMap(({ label, amount, unit, price, waste }) => {
    const needed = value(label, amount);
    if (needed === 0) return [];
    if (price === null) throw new CostError('no-price', label);
    const full = withWaste(needed, waste);
    return [{ label, amount: full, unit, price, cost: amountOf(full, price) }];
  });
  const work = rules.work.flatMap(({ label, group, minutes }) => {
    const needed = Math.ceil(value(label, minutes) - 1e-6);
    return needed > 0 ? [{ label, group, minutes: needed }] : [];
  });
  const material = sum(materials.map(({ cost }) => cost));
  const wages = Object.fromEntries(
    WORK_GROUPS.map((group) => [
      group,
      wageOf(
        sum(work.filter((step) => step.group === group).map(({ minutes }) => minutes)),
        rules.rates[group],
      ),
    ]),
  ) as Record<WorkGroup, Cents>;
  const labour = sum(Object.values(wages));
  const materialOverhead = percentOf(material, rules.materialOverhead);
  const labourOverhead = percentOf(labour, rules.labourOverhead);
  const cost = material + materialOverhead + labour + labourOverhead;
  const profit = percentOf(cost, rules.profit);
  return {
    materials,
    work,
    material,
    labour,
    wages,
    materialOverhead,
    labourOverhead,
    cost,
    profit,
    net: cost + profit,
  };
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

export type LineProblem = 'no-price' | 'no-rules' | 'example' | 'formula' | 'unit';
export interface OfferLine {
  /** Bleibt gleich, solange es dieselbe Sache ist. */
  key: string;
  source: 'product' | 'furniture' | 'body' | 'extra';
  text: string;
  detail: string;
  /** Kennung des Artikels im Projekt oder des Möbels. */
  productId?: string;
  definitionId?: string;
  quantity: number;
  unit: Unit;
  price?: number;
  net: Cents;
  omitted: boolean;
  /** Nur bei Flächen. */
  waste?: number;
  problem?: LineProblem;
  /** Genauer, etwa welche Zeile der Regeln keinen Preis hat. */
  problemDetail?: string;
  cost?: FurnitureCost;
}
export interface Offer {
  lines: OfferLine[];
  net: Cents;
  tax: Cents;
  gross: Cents;
  /** Keine angebotene Zeile hat ein Problem, und es gibt mindestens eine. */
  complete: boolean;
}

export const newCalculation = (projectId: string): Calculation => ({
  projectId,
  tax: 19,
  rules: {},
  lines: {},
  extra: [],
});

/**
 * Alle Zeilen eines Angebots, jedes Mal neu aus dem Projekt. `rules` fehlt, wenn es keine gibt
 * oder die angemeldete Person sie nicht sehen darf.
 */
export function offerOf(
  document: ProjectDocument,
  calculation: Calculation,
  rules: CostRules | undefined,
): Offer {
  const { products, materials, definitions, rooms, levels } = document.entities;
  const lines = new Map<string, OfferLine>();
  const places = new Map<string, Set<string>>();
  const counts = new Map<string, number>();
  const finishes = new Map<string, Set<string>>();
  const gather = (line: OfferLine, place: string | undefined, finish: readonly string[] = []) => {
    const known = lines.get(line.key);
    if (known) known.quantity += line.quantity;
    else lines.set(line.key, line);
    const all = places.get(line.key) ?? new Set();
    if (place) all.add(place);
    places.set(line.key, all);
    finishes.set(line.key, new Set([...(finishes.get(line.key) ?? []), ...finish]));
  };
  const named = (used: Record<string, string> | undefined) =>
    Object.entries(used ?? {}).map(([part, id]) => `${capital(part)}: ${materials[id]!.name}`);
  const empty = { net: 0, omitted: false };

  for (const level of Object.values(levels)) {
    const plan = planOfLevel(document, level.id)!;
    const regions = plan.rooms.flatMap(({ room, region }) => (region ? [{ room, region }] : []));
    for (const { placement, definition } of plan.bodies) {
      const [x, y] = placement.transform.position;
      const place =
        regions.find(({ region }) => regionAt([region], [x, y]))?.room.name ?? level.name;
      // Bei Möbeln nach Maß steckt das Material in der Kalkulation, hier nennt es die Zeile.
      const finish =
        definition.kind === 'model' ||
        (definition.kind === 'furniture' && !isMadeToMeasure(definition))
          ? named(definition.materials)
          : [];
      const product =
        'productId' in definition && definition.productId
          ? products[definition.productId]
          : undefined;
      if (product) {
        const { id, unit, name, salesPrice } = product;
        gather(
          {
            ...empty,
            key: `product:${id}`,
            source: 'product',
            productId: id,
            text: name,
            detail: detailOf(product),
            quantity: 1,
            unit,
            ...(salesPrice !== undefined && { price: salesPrice }),
          },
          place,
          finish,
        );
        continue;
      }
      const furniture = definition.kind === 'furniture' && isMadeToMeasure(definition);
      if (furniture) counts.set(definition.id, (counts.get(definition.id) ?? 0) + 1);
      gather(
        {
          ...empty,
          key: `${furniture ? 'furniture' : 'body'}:${definition.id}`,
          source: furniture ? 'furniture' : 'body',
          definitionId: definition.id,
          text: definition.name,
          detail: definition.size.map((value) => Math.round(value)).join(' × ') + ' mm',
          quantity: 1,
          unit: 'piece',
        },
        place,
        finish,
      );
    }
    for (const { productId, position } of plan.lights) {
      const product = productId ? products[productId] : undefined;
      if (!product) continue;
      const [x, y] = position;
      gather(
        {
          ...empty,
          key: `product:${product.id}`,
          source: 'product',
          productId: product.id,
          text: product.name,
          detail: detailOf(product),
          quantity: 1,
          unit: product.unit,
          ...(product.salesPrice !== undefined && { price: product.salesPrice }),
        },
        regions.find(({ region }) => regionAt([region], [x, y]))?.room.name ?? level.name,
      );
    }
  }

  for (const row of quantitiesOf(document)) {
    // Platten eines Möbels stecken schon in dessen Kalkulation.
    if (row.kind !== 'floor' && row.kind !== 'wall') continue;
    const productId = row.materialId && materials[row.materialId]?.productId;
    const product = productId ? products[productId] : undefined;
    if (!product) continue;
    gather(
      {
        ...empty,
        key: `product:${product.id}`,
        source: 'product',
        productId: product.id,
        text: product.name,
        detail: detailOf(product),
        quantity: row.amount / 1e6,
        unit: 'm2',
        waste: 0,
        ...(product.salesPrice !== undefined && { price: product.salesPrice }),
        // Eine Fläche lässt sich nicht in Stück oder Meter umrechnen.
        ...(product.unit !== 'm2' && { problem: 'unit' as const }),
      },
      row.roomId && rooms[row.roomId]?.name,
    );
  }

  for (const line of lines.values()) {
    const change = calculation.lines[line.key];
    line.omitted = change?.omitted ?? false;
    line.detail = [
      line.detail,
      [...finishes.get(line.key)!].join(', '),
      [...places.get(line.key)!].join(', '),
    ]
      .filter(Boolean)
      .join(' · ');
    if (line.waste !== undefined) {
      line.waste = change?.waste ?? 0;
      line.quantity = withWaste(line.quantity, line.waste);
      line.quantity = Math.round(line.quantity * 100) / 100;
    }
    if (line.source === 'furniture') costLine(line);
    if (change?.price !== undefined) {
      line.price = change.price;
      delete line.problem;
      delete line.problemDetail;
    }
    if (line.price !== undefined) line.net = amountOf(line.quantity, line.price);
    else line.problem ??= 'no-price';
  }

  function costLine(line: OfferLine) {
    const own = calculation.rules[line.definitionId!] ?? rules;
    const definition = definitions[line.definitionId!];
    if (!own || definition?.kind !== 'furniture') {
      line.problem = 'no-rules';
      return;
    }
    if (own.example) line.problem = 'example';
    try {
      const count = counts.get(definition.id)!;
      line.cost = costFurniture(definition, count, own);
      // Der Preis je Stück ist gerundet. Das Angebot rechnet mit ihm, damit es nachrechenbar ist.
      line.price = Math.round(line.cost.net / count) / 100;
    } catch (error) {
      if (!(error instanceof CostError)) throw error;
      line.problem = error.code;
      line.problemDetail = error.label;
    }
  }

  const all: OfferLine[] = [
    ...lines.values(),
    ...calculation.extra.map((extra) => ({
      key: `extra:${extra.id}`,
      source: 'extra' as const,
      text: extra.text,
      detail: '',
      quantity: extra.quantity,
      unit: extra.unit,
      price: extra.price,
      net: amountOf(extra.quantity, extra.price),
      omitted: false,
    })),
  ];
  const offered = all.filter(({ omitted }) => !omitted);
  const net = sum(offered.map((line) => line.net));
  const tax = percentOf(net, calculation.tax);
  return {
    lines: all,
    net,
    tax,
    gross: net + tax,
    complete: offered.length > 0 && offered.every(({ problem }) => !problem),
  };
}

const detailOf = ({ manufacturer, articleNumber, variant }: Product) =>
  [manufacturer, articleNumber, variant].filter(Boolean).join(', ');
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const nextNumber = (prefix: string) => (numbers: readonly string[], year: number) => {
  const taken = numbers.flatMap((number) => {
    const match = new RegExp(`^${prefix}-${year}-(\\d+)`).exec(number);
    return match ? [Number(match[1])] : [];
  });
  const next = taken.reduce((high, value) => Math.max(high, value), 0) + 1;
  return `${prefix}-${year}-${String(next).padStart(3, '0')}`;
};
/** Nächste freie Angebotsnummer, zum Beispiel AN-2027-004. */
export const nextQuoteNumber = nextNumber('AN');
/** Nächste freie Bestellnummer, zum Beispiel BE-2027-004. */
export const nextOrderNumber = nextNumber('BE');
/** Neue Fassung eines verschickten Angebots: AN-2027-004-2. */
export function nextQuoteVersion(number: string, numbers: readonly string[]): string {
  const base = /^(AN-\d+-\d+)/.exec(number)?.[1] ?? number;
  for (let version = 2; ; version += 1) {
    const next = `${base}-${version}`;
    if (!numbers.includes(next)) return next;
  }
}
