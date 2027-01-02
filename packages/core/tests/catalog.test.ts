import { describe, expect, it } from 'vitest';
import {
  EMPTY_PRODUCT,
  guessMapping,
  newId,
  parseDecimal,
  productCopy,
  quoteFrom,
  readProducts,
  recordSchema,
  type Offer,
  type ProductFields,
} from '../src/index';

describe('Tabelle eines Händlers', () => {
  const header = ['Art.-Nr.', 'Bezeichnung', 'Marke', 'Breite (cm)', 'Tiefe (cm)', 'Höhe (cm)'];
  const more = ['EK netto', 'VK', 'ME'];
  const mapping = guessMapping([...header, ...more]);

  it('ordnet übliche Überschriften zu', () => {
    expect(mapping).toEqual({
      articleNumber: 0,
      name: 1,
      manufacturer: 2,
      width: 3,
      depth: 4,
      height: 5,
      purchasePrice: 6,
      salesPrice: 7,
      unit: 8,
    });
  });

  it('übernimmt Maße und Preise und trennt den Einkauf ab', () => {
    const rows = [['S-1', 'Sofa', 'Muster', '220,5', '95', '80', '1.234,50', '1.899 €', 'Stk.']];
    expect(readProducts(rows, mapping, 10)).toEqual({
      problems: [],
      products: [
        {
          row: 2,
          fields: {
            name: 'Sofa',
            manufacturer: 'Muster',
            articleNumber: 'S-1',
            size: [2205, 950, 800],
            salesPrice: 1899,
            unit: 'piece',
          },
          purchase: { price: 1234.5 },
        },
      ],
    });
  });

  it('nennt jede fehlerhafte Zeile und übernimmt sie nicht', () => {
    const rows = [
      ['1', '', 'M', '', '', '', '', '', ''],
      ['2', 'Tisch', 'M', '100', '', '70', 'viel', '-3', 'Kiste'],
      [],
      ['3', 'Stuhl', 'M', '', '', '', '', '', ''],
      ['3', 'Stuhl', 'm', '', '', '', '', '', ''],
    ];
    const { products, problems } = readProducts(rows, mapping, 10);
    expect(products.map(({ row }) => row)).toEqual([5]);
    expect(problems.map(({ row, column }) => `${row} ${column}`)).toEqual([
      '2 name',
      '3 unit',
      '3 size',
      '3 salesPrice',
      '3 purchasePrice',
      '6 twice',
    ]);
  });
});

it('die Kopie im Projekt nennt Ausführung und Preis, nie den Einkauf', () => {
  const variant = { id: newId(), name: 'Blau', articleNumber: 'S-1-B', color: '', salesPrice: 99 };
  const fields: ProductFields = {
    ...EMPTY_PRODUCT,
    name: 'Sofa',
    articleNumber: 'S-1',
    salesPrice: 90,
    variants: [variant as ProductFields['variants'][number]],
  };
  const record = { id: newId(), version: 3, fields };
  expect(productCopy(record, variant.id, 'org')).toMatchObject({
    sourceId: record.id,
    rev: 3,
    orgId: 'org',
    articleNumber: 'S-1-B',
    variant: 'Blau',
    salesPrice: 99,
  });
  expect(productCopy(record)).toMatchObject({ articleNumber: 'S-1', variant: '', salesPrice: 90 });
});

it('ein Angebot übernimmt nur angebotene Zeilen und rechnet seine Summe selbst', () => {
  const line = { source: 'extra' as const, detail: '', unit: 'piece' as const };
  const offer: Offer = {
    lines: [
      { ...line, key: 'a', text: 'A', quantity: 3, price: 0.35, net: 105, omitted: false },
      { ...line, key: 'b', text: 'B', quantity: 1, price: 9, net: 900, omitted: true },
    ],
    net: 105,
    tax: 20,
    gross: 125,
    complete: true,
  };
  const details = {
    projectId: newId(),
    number: 'AN-2027-001',
    date: '2027-01-15',
    recipient: 'Kim',
    sender: null,
    project: 'P',
    tax: 19,
  };
  const quote = quoteFrom(offer, details);
  expect(quote).toMatchObject({ net: 105, taxAmount: 20, gross: 125, validUntil: '2027-02-14' });
  const stored = {
    kind: 'quote' as const,
    id: newId(),
    version: 1,
    archived: false,
    createdAt: '2027-01-15T09:00:00Z',
    updatedAt: '2027-01-15T09:00:00Z',
    fields: quote,
  };
  expect(recordSchema('quote').safeParse(stored).success).toBe(true);
  expect(() => quoteFrom({ ...offer, complete: false }, details)).toThrow('vollständig');
});

it('ein Punkt trennt in Preisen Tausender, sonst Nachkommastellen', () => {
  expect(['1.899', '1.5', '12.345.678', '0.500'].map((text) => parseDecimal(text, true))).toEqual([
    1899, 1.5, 12345678, 0.5,
  ]);
  expect(parseDecimal('1.899')).toBe(1.899);
  expect(['499,-', '1.499,– €'].map((text) => parseDecimal(text))).toEqual([499, 1499]);
});
