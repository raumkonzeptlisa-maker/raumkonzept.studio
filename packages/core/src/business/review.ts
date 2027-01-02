import type { Offer, OfferLine } from './costing';
import type { Cents } from './money';
import { amountOf } from './money';
import type { Need } from './purchasing';
import {
  COST_KINDS,
  type Actuals,
  type CostKind,
  type Order,
  type Quote,
  type WorkGroup,
} from './records';

export const newActuals = (projectId: string): Actuals => ({
  projectId,
  budget: null,
  entries: [],
});

export interface ReviewRow {
  kind: CostKind;
  planned: Cents;
  actual: Cents;
  /** Nur bei Arbeitszeit. */
  plannedMinutes?: number;
  actualMinutes?: number;
}
export interface Review {
  /** Netto: angenommene Angebote, sonst der Stand der Kalkulation. */
  revenue: Cents;
  revenueFrom: 'quotes' | 'calculation';
  rows: ReviewRow[];
  planned: Cents;
  actual: Cents;
  /** Erlös weniger Einzelkosten. Gemeinkosten und Gewinn müssen daraus bezahlt werden. */
  plannedMargin: Cents;
  actualMargin: Cents;
  /** Was geplant ist, aber keinen Einkaufspreis hat. Solange etwas darin steht, fehlen Kosten. */
  unpriced: string[];
  budget: Cents | null;
}

interface ReviewInput {
  offer: Offer;
  needs: readonly Need[];
  orders: readonly Order[];
  quotes: readonly Quote[];
  actuals: Actuals;
}

/**
 * Nachkalkulation: geplante gegen wirkliche Einzelkosten. Einkauf ist, was bestellt wurde, dazu
 * frei eingetragene Belege. Arbeit ist, was an Zeit eingetragen wurde.
 */
export function reviewOf({ offer, needs, orders, quotes, actuals }: ReviewInput): Review {
  const entries = (kind: CostKind) => actuals.entries.filter((entry) => entry.kind === kind);
  const total = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);
  const costs = offer.lines.flatMap(({ cost, omitted }) => (cost && !omitted ? [cost] : []));
  const minutes = (group: WorkGroup) =>
    total(
      costs
        .flatMap(({ work }) => work.filter((step) => step.group === group))
        .map((s) => s.minutes),
    );
  const rows = COST_KINDS.map((kind): ReviewRow => {
    const spent = total(entries(kind).map(({ amount }) => amount));
    if (kind === 'goods')
      return {
        kind,
        planned: total(needs.map(({ cost = 0 }) => cost)),
        actual:
          spent + total(orders.filter(({ status }) => status === 'ordered').map(({ net }) => net)),
      };
    if (kind === 'other') return { kind, planned: 0, actual: spent };
    return {
      kind,
      planned: total(costs.map(({ wages }) => wages[kind])),
      actual: spent,
      plannedMinutes: minutes(kind),
      actualMinutes: total(entries(kind).map((entry) => entry.minutes ?? 0)),
    };
  });
  const accepted = quotes.filter(({ status }) => status === 'accepted');
  const revenue = accepted.length > 0 ? total(accepted.map(({ net }) => net)) : offer.net;
  const [planned, actual] = [
    total(rows.map((row) => row.planned)),
    total(rows.map((row) => row.actual)),
  ];
  return {
    revenue,
    revenueFrom: accepted.length > 0 ? 'quotes' : 'calculation',
    rows,
    planned,
    actual,
    plannedMargin: revenue - planned,
    actualMargin: revenue - actual,
    unpriced: needs
      .filter(({ needed, price }) => needed > 0 && price === undefined)
      .map(({ text }) => text),
    budget: actuals.budget,
  };
}

/** Einzelkosten einer Zeile. Fehlt ein Einkaufspreis, gibt es keine Angabe statt einer falschen. */
export function lineCost(
  line: OfferLine,
  priceOf: (productId: string) => number | undefined,
): Cents | undefined {
  if (line.cost) return line.cost.material + line.cost.labour;
  const price = line.productId === undefined ? undefined : priceOf(line.productId);
  return price === undefined ? undefined : amountOf(line.quantity, price);
}
/** Anteil am Erlös in Prozent, auf eine Stelle. */
export const marginOf = (net: Cents, cost: Cents): number | undefined =>
  net <= 0 ? undefined : Math.round(((net - cost) / net) * 1000) / 10;
