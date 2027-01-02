import {
  deliveryOf,
  type CostKind,
  type Delivery,
  type LineProblem,
  type OfferLine,
  type Order,
  type QuoteStatus,
} from '@interior-studio/core';

const PROBLEMS: Record<LineProblem, string> = {
  'no-price': 'Es fehlt ein Preis',
  'no-rules': 'Kosten für Möbel nach Maß sind noch nicht festgelegt',
  example: 'Beruht auf Beispielwerten, die noch niemand geprüft hat',
  formula: 'Die Formel geht nicht auf',
  unit: 'Der Artikel wird nicht in m² verkauft. Bitte einen Preis je m² eintragen',
};
export const describeProblem = ({ problem, problemDetail }: OfferLine): string | undefined =>
  problem && `${PROBLEMS[problem]}${problemDetail ? `: ${problemDetail}` : ''}.`;

export const day = (date: string) => date.split('-').reverse().join('.');

const DELIVERY_LABELS: Record<Delivery, string> = {
  none: 'Bestellt',
  partly: 'Teilweise geliefert',
  all: 'Geliefert',
};
export const orderStatus = (order: Order): string =>
  order.status === 'draft'
    ? 'Entwurf'
    : order.status === 'cancelled'
      ? 'Storniert'
      : DELIVERY_LABELS[deliveryOf(order)];

export const COST_KIND_LABELS: Record<CostKind, string> = {
  goods: 'Einkauf',
  workshop: 'Werkstatt',
  site: 'Montage vor Ort',
  planning: 'Planung',
  other: 'Sonstiges',
};

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  draft: 'Entwurf',
  sent: 'Verschickt',
  accepted: 'Angenommen',
  rejected: 'Abgelehnt',
  replaced: 'Ersetzt',
};
