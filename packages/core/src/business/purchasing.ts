import type { ProjectDocument } from '../document/schema';
import type { Offer } from './costing';
import { amountOf, type Cents } from './money';
import type { Order, Purchase, Sender, StoredRecord, Unit } from './records';

/** Was für ein Projekt zu kaufen ist und was davon schon bestellt wurde. */
export interface Need {
  /** Bleibt über neue Fassungen des Artikels hinweg gleich und steht auch in der Bestellung. */
  key: string;
  source: 'product' | 'material';
  text: string;
  detail: string;
  articleNumber: string;
  supplier: string;
  unit: Unit;
  needed: number;
  /** In Bestellungen und in noch nicht verschickten Entwürfen. */
  ordered: number;
  drafted: number;
  received: number;
  /** Fehlt noch. */
  open: number;
  /** Mehr bestellt als im Projekt vorgesehen. Aufgerundete Meter und Platten zählen nicht. */
  surplus: number;
  /** Einkaufspreis netto. Fehlt, wenn keiner hinterlegt ist. */
  price?: number;
  /** Geplante Kosten. Fehlen ohne Preis. */
  cost?: Cents;
}

const tidy = (value: number) => Math.round(value * 1e6) / 1e6;

/**
 * Bedarf aus der Kalkulation: Artikel im Projekt und das Material für Möbel nach Maß. Nicht
 * angebotene Zeilen gehören nicht dazu. Ist etwas bestellt, das im Projekt fehlt, steht es mit
 * Bedarf 0 in der Liste, denn eine Bestellung verschwindet nicht von selbst.
 */
export function needsOf(
  document: ProjectDocument,
  offer: Offer,
  purchases: ReadonlyMap<string, Purchase>,
  orders: readonly Order[],
): Need[] {
  const needs = new Map<string, Need>();
  const add = (need: Pick<Need, 'key' | 'source' | 'text' | 'unit' | 'needed'> & Partial<Need>) => {
    const known = needs.get(need.key);
    if (known) {
      known.needed += need.needed;
      if (need.cost !== undefined) known.cost = (known.cost ?? 0) + need.cost;
    } else
      needs.set(need.key, {
        detail: '',
        articleNumber: '',
        supplier: '',
        ordered: 0,
        drafted: 0,
        received: 0,
        open: 0,
        surplus: 0,
        ...need,
      });
  };
  for (const line of offer.lines) {
    if (line.omitted) continue;
    const product = line.productId && document.entities.products[line.productId];
    if (product) {
      const { sourceId, variantId, manufacturer, variant, articleNumber } = product;
      const purchase = purchases.get(sourceId);
      const price = (variantId && purchase?.variants[variantId]) ?? purchase?.price;
      add({
        key: `product:${sourceId}${variantId ? `:${variantId}` : ''}`,
        source: 'product',
        text: product.name,
        detail: [manufacturer, variant].filter(Boolean).join(', '),
        articleNumber,
        supplier: purchase?.supplier ?? '',
        unit: line.unit,
        needed: line.quantity,
        ...(typeof price === 'number' && { price, cost: amountOf(line.quantity, price) }),
      });
    }
    for (const { label, amount, unit, price, cost } of line.cost?.materials ?? [])
      add({
        key: `material:${label}`.slice(0, 200),
        source: 'material',
        text: label,
        detail: 'Für Möbel nach Maß',
        unit,
        needed: amount,
        price,
        cost,
      });
  }
  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    for (const line of order.lines) {
      if (line.need === '') continue;
      if (!needs.has(line.need)) {
        const { need, text, detail, articleNumber, unit, price } = line;
        const source = need.startsWith('product:') ? 'product' : 'material';
        const { supplier } = order;
        add({ key: need, source, text, detail, articleNumber, unit, price, supplier, needed: 0 });
      }
      const need = needs.get(line.need)!;
      need[order.status === 'ordered' ? 'ordered' : 'drafted'] += line.quantity;
      if (order.status === 'ordered') need.received += line.received;
    }
  }
  return [...needs.values()].map((need) => {
    // Stücke gibt es nur ganz.
    const needed = need.unit === 'piece' ? Math.ceil(tidy(need.needed)) : tidy(need.needed);
    return {
      ...need,
      needed,
      open: tidy(Math.max(0, needed - need.ordered - need.drafted)),
      surplus: surplusOf(need, needed),
    };
  });
}

interface OrderDetails {
  projectId: string;
  /** JJJJ-MM-TT. */
  date: string;
  project: string;
  sender: Sender | null;
}

/**
 * Stücke gibt es einzeln, da ist jedes zu viel. Meter und Flächen rundet man auf Packungen und
 * ganze Platten auf. Sie zählen erst, wenn das Projekt sie gar nicht mehr braucht, bei Artikeln
 * auch ab einem Viertel zu viel.
 */
function surplusOf({ source, unit, ordered }: Need, needed: number): number {
  const spare = unit === 'piece' ? 0 : source === 'product' ? needed / 4 : Infinity;
  const more = Math.max(0, ordered - needed);
  return tidy(needed === 0 || more > spare ? more : 0);
}

/** Je Lieferant ein Entwurf über das, was noch fehlt. Ohne Preis steht die Zeile mit 0 darin. */
export function ordersFrom(
  needs: readonly Need[],
  details: OrderDetails,
  numberOf: (index: number) => string,
): Order[] {
  const groups = new Map<string, Need[]>();
  for (const need of needs)
    if (need.open > 0) groups.set(need.supplier, [...(groups.get(need.supplier) ?? []), need]);
  return [...groups].map(([supplier, rows], index) => {
    const lines = rows.map(({ key, text, detail, articleNumber, unit, open, price = 0 }) => ({
      need: key,
      articleNumber,
      text,
      detail,
      quantity: open,
      unit,
      price,
      net: amountOf(open, price),
      received: 0,
    }));
    const { sender } = details;
    return {
      ...details,
      number: numberOf(index),
      status: 'draft',
      expectedOn: null,
      supplier: supplier || 'Lieferant noch offen',
      recipient: supplier,
      deliverTo: [sender?.name, sender?.street, `${sender?.zip ?? ''} ${sender?.city ?? ''}`.trim()]
        .filter(Boolean)
        .join('\n'),
      terms: '',
      notes: '',
      lines,
      net: lines.reduce((sum, line) => sum + line.net, 0),
    };
  });
}

export type Delivery = 'none' | 'partly' | 'all';
export function deliveryOf({ lines }: Order): Delivery {
  if (lines.every(({ received, quantity }) => received >= quantity)) return 'all';
  return lines.some(({ received }) => received > 0) ? 'partly' : 'none';
}

/** Welche Artikel der Bibliothek ein Projekt verwendet. */
export const sourcesOf = (document: ProjectDocument): string[] => [
  ...new Set(Object.values(document.entities.products).map(({ sourceId }) => sourceId)),
];

export const ordersOf = (records: readonly StoredRecord<'order'>[]): Order[] =>
  records.map(({ fields }) => fields);
