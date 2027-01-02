import { newId, type Order, type Quote, type StoredRecord } from '@interior-studio/core';
import { expect, it } from 'vitest';
import { lastMonth, orderRows, quoteRows } from '../src/modules/library/accounting';

const AT = '2027-01-02T09:00:00Z';
const record = (fields: object) =>
  ({ id: newId(), version: 1, archived: false, createdAt: AT, updatedAt: AT, fields }) as never;
const quote = (number: string, date: string, status: Quote['status'] = 'sent') =>
  record({
    number,
    date,
    status,
    recipient: 'Kim Muster\nWeg 1\n\n12345 Ort',
    project: '2027-001 Haus',
    net: 100_050,
    tax: 19,
    taxAmount: 19_010,
    gross: 119_060,
  }) as StoredRecord<'quote'>;

it('nennt Angebote des Zeitraums mit beiden Randtagen und ohne Entwürfe', () => {
  const [head, ...rows] = quoteRows(
    [
      quote('AN-10', '2026-12-31'),
      quote('AN-9', '2026-12-31'),
      quote('AN-1', '2026-12-01', 'accepted'),
      quote('AN-2', '2026-12-05', 'draft'),
      quote('AN-3', '2027-01-01'),
      quote('AN-4', '2026-11-30'),
    ],
    lastMonth('2027-01-02'),
  );
  expect(rows.map(([number]) => number)).toEqual(['AN-1', 'AN-9', 'AN-10']);
  expect(rows[0]).toHaveLength(head!.length);
  expect(rows[0]!.slice(3)).toEqual([
    'Kim Muster, Weg 1, 12345 Ort',
    '2027-001 Haus',
    1000.5,
    19,
    190.1,
    1190.6,
  ]);
});

it('nennt bei Bestellungen auch stornierte mit ihrem Status', () => {
  const order = (status: Order['status'], received: number) =>
    record({
      number: `BE-${status}`,
      date: '2026-12-10',
      status,
      supplier: 'Polster GmbH',
      project: '2027-001 Haus',
      net: 5000,
      lines: [{ quantity: 2, received }],
    }) as StoredRecord<'order'>;
  const rows = orderRows(
    [order('ordered', 1), order('cancelled', 0), order('draft', 0)],
    lastMonth('2027-01-31'),
  );
  expect(rows.slice(1).map((row) => row[2])).toEqual(['Storniert', 'Teilweise geliefert']);
});

it('kennt den vorigen Monat auch über Jahr und Schaltjahr hinweg', () => {
  expect(lastMonth('2027-01-02')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  expect(lastMonth('2028-03-31')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
});
