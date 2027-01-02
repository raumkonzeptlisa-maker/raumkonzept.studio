import type { Order, Quote, StoredRecord } from '@interior-studio/core';
import type { Cell } from '@interior-studio/io';
import { orderStatus, QUOTE_STATUS_LABELS } from '@/modules/costs/cost-labels';

export interface Period {
  /** JJJJ-MM-TT, beide Tage zählen mit. */
  from: string;
  to: string;
}
const within = ({ from, to }: Period, date: string) => date >= from && date <= to;
const euros = (cents: number) => cents / 100;
/** Die Anschrift steht mit Zeilenumbrüchen im Angebot. In der Tabelle genügt eine Zeile. */
const oneLine = (text: string) => text.split('\n').filter(Boolean).join(', ');

/** Angebote eines Zeitraums. Entwürfe sind noch keine Vorgänge und fehlen. */
export const quoteRows = (quotes: readonly StoredRecord<'quote'>[], period: Period): Cell[][] => [
  [
    'Nummer',
    'Datum',
    'Status',
    'Empfänger',
    'Projekt',
    'Netto EUR',
    'Umsatzsteuer %',
    'Umsatzsteuer EUR',
    'Brutto EUR',
  ],
  ...select<Quote>(quotes, period).map((quote) => [
    quote.number,
    quote.date,
    QUOTE_STATUS_LABELS[quote.status],
    oneLine(quote.recipient),
    quote.project,
    euros(quote.net),
    quote.tax,
    euros(quote.taxAmount),
    euros(quote.gross),
  ]),
];

/** Bestellungen eines Zeitraums, netto: Die Steuer steht erst auf der Rechnung des Lieferanten. */
export const orderRows = (orders: readonly StoredRecord<'order'>[], period: Period): Cell[][] => [
  ['Nummer', 'Datum', 'Status', 'Lieferant', 'Projekt', 'Netto EUR'],
  ...select<Order>(orders, period).map((order) => [
    order.number,
    order.date,
    orderStatus(order),
    order.supplier,
    order.project,
    euros(order.net),
  ]),
];

const select = <T extends { date: string; status: string; number: string }>(
  records: readonly { fields: T }[],
  period: Period,
): T[] =>
  records
    .map(({ fields }) => fields)
    .filter(({ status, date }) => status !== 'draft' && within(period, date))
    .sort((a, b) =>
      a.date === b.date
        ? a.number.localeCompare(b.number, 'de', { numeric: true })
        : a.date < b.date
          ? -1
          : 1,
    );

/** Der vorige Monat, denn den braucht die Buchhaltung. */
export function lastMonth(today: string): Period {
  const [year, month] = today.split('-').map(Number) as [number, number];
  const day = (date: Date) => date.toISOString().slice(0, 10);
  return {
    from: day(new Date(Date.UTC(year, month - 2, 1))),
    to: day(new Date(Date.UTC(year, month - 1, 0))),
  };
}
