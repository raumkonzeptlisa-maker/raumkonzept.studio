import type { ProductData } from '../document/commands';
import type { Point3 } from '../document/schema';
import type { Offer } from './costing';
import { parseDecimal, percentOf } from './money';
import {
  articleKey,
  foldText,
  productFieldsSchema,
  type ProductFields,
  type Purchase,
  type Quote,
  type Sender,
  type StoredRecord,
  type Unit,
} from './records';

/** Was ein Projekt von einem Artikel festhält. Einkaufspreise gehören nie dazu. */
export function productCopy(
  { id, version, fields }: Pick<StoredRecord<'product'>, 'id' | 'version' | 'fields'>,
  variantId?: string,
  orgId?: string,
): ProductData {
  const variant = fields.variants.find((candidate) => candidate.id === variantId);
  const price = variant?.salesPrice ?? fields.salesPrice;
  return {
    ...(orgId && { orgId }),
    sourceId: id,
    rev: version,
    ...(variant && { variantId: variant.id }),
    name: fields.name,
    manufacturer: fields.manufacturer,
    articleNumber: variant?.articleNumber || fields.articleNumber,
    category: fields.category,
    variant: variant?.name ?? '',
    unit: fields.unit,
    link: fields.link,
    ...(price !== null && { salesPrice: price }),
  };
}

export const EMPTY_PRODUCT: ProductFields = {
  name: '',
  manufacturer: '',
  articleNumber: '',
  category: '',
  description: '',
  link: '',
  unit: 'piece',
  size: null,
  salesPrice: null,
  variants: [],
  surface: null,
  image: null,
  model: null,
  license: '',
};

interface QuoteDetails {
  projectId: string;
  number: string;
  /** JJJJ-MM-TT. */
  date: string;
  recipient: string;
  sender: Sender | null;
  project: string;
  tax: number;
}

/** Entwurf mit allen angebotenen Zeilen. Danach ändert er sich nicht mehr mit dem Projekt. */
export function quoteFrom(offer: Offer, details: QuoteDetails): Quote {
  if (!offer.complete) throw new Error('Die Kalkulation ist nicht vollständig.');
  const { sender, date, tax } = details;
  const valid = new Date(`${date}T00:00:00Z`);
  valid.setUTCDate(valid.getUTCDate() + (sender?.validDays ?? 30));
  const lines = offer.lines
    .filter(({ omitted }) => !omitted)
    .map(({ text, detail, quantity, unit, price = 0, net }) => ({
      text,
      detail: detail.slice(0, 1000),
      quantity,
      unit,
      price,
      net,
    }));
  const net = lines.reduce((sum, line) => sum + line.net, 0);
  const taxAmount = percentOf(net, tax);
  return {
    ...details,
    status: 'draft',
    validUntil: valid.toISOString().slice(0, 10),
    intro: sender?.intro ?? '',
    terms: sender?.terms ?? '',
    lines,
    net,
    taxAmount,
    gross: net + taxAmount,
  };
}

/** Spalten, die ein Import kennt, mit den üblichen Überschriften. */
export const IMPORT_COLUMNS = {
  name: ['name', 'bezeichnung', 'artikel', 'artikelname', 'artikelbezeichnung', 'produkt', 'titel'],
  manufacturer: ['hersteller', 'marke', 'manufacturer', 'brand'],
  articleNumber: [
    'artikelnummer',
    'artikelnr',
    'artnr',
    'art-nr',
    'bestellnummer',
    'sku',
    'nummer',
  ],
  category: ['kategorie', 'warengruppe', 'gruppe', 'category', 'produktgruppe'],
  description: ['beschreibung', 'langtext', 'description'],
  unit: ['einheit', 'mengeneinheit', 'me', 'unit'],
  width: ['breite', 'width', 'b'],
  depth: ['tiefe', 'depth', 't'],
  height: ['hohe', 'height', 'h'],
  salesPrice: ['verkaufspreis', 'vk', 'vk netto', 'uvp', 'listenpreis', 'preis', 'price'],
  purchasePrice: ['einkaufspreis', 'ek', 'ek netto', 'nettopreis'],
  supplier: ['lieferant', 'handler', 'supplier'],
  link: ['link', 'url', 'webseite', 'website'],
} as const;
export type ImportColumn = keyof typeof IMPORT_COLUMNS;
/** Zu jedem Feld die Nummer der Spalte. Was fehlt, wird nicht geändert. */
export type ImportMapping = Partial<Record<ImportColumn, number>>;

export function guessMapping(header: readonly string[]): ImportMapping {
  const names = header.map((cell) =>
    foldText(cell)
      .replace(/\(.*\)|\bin (mm|cm|m|euro?)\b|€/g, '')
      .replace(/[.:]/g, '')
      .trim(),
  );
  const mapping: ImportMapping = {};
  const taken = new Set<number>();
  for (const [column, words] of Object.entries(IMPORT_COLUMNS) as [
    ImportColumn,
    readonly string[],
  ][])
    for (const word of words) {
      const at = names.findIndex((name, index) => name === word && !taken.has(index));
      if (at < 0) continue;
      mapping[column] = at;
      taken.add(at);
      break;
    }
  return mapping;
}

const UNIT_WORDS: Record<string, Unit> = {
  '': 'piece',
  st: 'piece',
  stk: 'piece',
  stuck: 'piece',
  stueck: 'piece',
  pcs: 'piece',
  piece: 'piece',
  m: 'm',
  lfm: 'm',
  meter: 'm',
  m2: 'm2',
  'm²': 'm2',
  qm: 'm2',
  h: 'h',
  std: 'h',
  stunde: 'h',
  stunden: 'h',
  psch: 'flat',
  pauschal: 'flat',
  pauschale: 'flat',
};

export interface ImportedProduct {
  /** Zeile in der Tabelle, die Überschrift ist die erste. */
  row: number;
  /** Nur die zugeordneten Felder. */
  fields: Partial<ProductFields> & { name: string };
  purchase?: { supplier?: string; price?: number | null };
}
export type ImportProblem =
  'name' | 'unit' | 'size' | 'salesPrice' | 'purchasePrice' | 'link' | 'twice' | 'length';
export interface ImportResult {
  products: ImportedProduct[];
  problems: { row: number; column: ImportProblem; value: string }[];
}

/** Liest Zeilen ohne die Überschrift. Eine Zeile mit einem Fehler wird nicht übernommen. */
export function readProducts(
  rows: readonly (readonly string[])[],
  mapping: ImportMapping,
  /** So viele Millimeter ist eine Einheit der Maße in der Tabelle. */
  lengthUnit: 1 | 10 | 1000,
): ImportResult {
  const result: ImportResult = { products: [], problems: [] };
  const seen = new Set<string>();
  rows.forEach((cells, index) => {
    const row = index + 2;
    if (cells.every((cell) => cell.trim() === '')) return;
    const cell = (column: ImportColumn): string | undefined =>
      mapping[column] === undefined ? undefined : (cells[mapping[column]] ?? '').trim();
    const wrong: ImportResult['problems'] = [];
    const fail = (column: ImportProblem, value = '') => wrong.push({ row, column, value });
    const number = (column: 'salesPrice' | 'purchasePrice') => {
      const text = cell(column);
      if (text === undefined) return undefined;
      if (text === '') return null;
      const value = parseDecimal(text, true);
      if (value === undefined || value < 0 || value > 10_000_000) fail(column, text);
      return value === undefined ? null : Math.round(value * 1e4) / 1e4;
    };
    const name = cell('name') ?? '';
    if (name === '') fail('name');
    const fields: ImportedProduct['fields'] = { name };
    for (const column of ['manufacturer', 'articleNumber', 'category', 'description'] as const) {
      const text = cell(column);
      if (text !== undefined) fields[column] = text;
    }
    const link = cell('link');
    if (link !== undefined) {
      if (link !== '' && !/^https?:\/\//i.test(link)) fail('link', link);
      fields.link = link;
    }
    const unit = cell('unit');
    if (unit !== undefined) {
      const known = UNIT_WORDS[foldText(unit).replace(/\.$/, '')];
      if (known) fields.unit = known;
      else fail('unit', unit);
    }
    const sizes = (['width', 'depth', 'height'] as const).map(cell);
    if (sizes.some((text) => text)) {
      const size = sizes.map(
        (text) => (parseDecimal(text ?? '', lengthUnit < 1000) ?? 0) * lengthUnit,
      );
      if (size.some((value) => value < 1 || value > 100_000)) fail('size', sizes.join(' × '));
      fields.size = size as Point3;
    }
    const salesPrice = number('salesPrice');
    if (salesPrice !== undefined) fields.salesPrice = salesPrice;
    const price = number('purchasePrice');
    const supplier = cell('supplier');
    const key = articleKey({
      manufacturer: fields.manufacturer ?? '',
      articleNumber: fields.articleNumber ?? '',
    });
    if (key !== undefined) {
      if (seen.has(key)) fail('twice', fields.articleNumber);
      seen.add(key);
    }
    if (
      wrong.length === 0 &&
      !productFieldsSchema.safeParse({ ...EMPTY_PRODUCT, ...fields }).success
    )
      fail('length');
    if (wrong.length > 0) return void result.problems.push(...wrong);
    result.products.push({
      row,
      fields,
      ...((price !== undefined || supplier !== undefined) && {
        purchase: {
          ...(price !== undefined && { price }),
          ...(supplier !== undefined && { supplier: supplier.slice(0, 200) }),
        },
      }),
    });
  });
  return result;
}

export const EMPTY_PURCHASE: Purchase = { supplier: '', price: null, variants: {} };
