import * as z from 'zod';
import { bodyLightSchema } from '../document/schema';
import { wageOf } from './money';

/**
 * Verzeichnisse neben den Projekten: Artikel, Preise, Kalkulationen und Angebote. Alle haben
 * dieselbe Form und werden auf dem Gerät und im Studio gleich geprüft. Was fehlt, ist leer oder
 * `null`, damit sich zwei Fassungen leicht vergleichen.
 */
const text = (length: number) => z.string().trim().max(length);
const required = (length: number) => text(length).min(1);
const places = (count: number) => (value: number) =>
  Math.abs(value * 10 ** count - Math.round(value * 10 ** count)) < 1e-6;
/** Netto in Euro. */
const price = z.number().min(0).max(10_000_000).refine(places(4));
const percent = z.number().min(0).max(1000).refine(places(2));
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const color = z.string().regex(/^#[0-9a-f]{6}$/);
const link = z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(2000)]);

export const UNITS = ['piece', 'm', 'm2', 'h', 'flat'] as const;
export type Unit = (typeof UNITS)[number];

const content = z.strictObject({
  sha256,
  size: z.int().positive(),
  name: required(200),
});
/** Datei zu einem Artikel. Die Inhalte liegen daneben, hier steht nur der Fingerabdruck. */
export type RecordFile = z.infer<typeof content>;

const mm = z.number().min(1).max(100_000);
export const productFieldsSchema = z
  .strictObject({
    name: required(200),
    manufacturer: text(200),
    articleNumber: text(100),
    category: text(100),
    description: text(5000),
    link,
    unit: z.enum(UNITS),
    /** Breite, Tiefe und Höhe. */
    size: z.tuple([mm, mm, mm]).nullable(),
    salesPrice: price.nullable(),
    variants: z
      .array(
        z.strictObject({
          id: z.uuid(),
          name: required(200),
          articleNumber: text(100),
          color: z.union([z.literal(''), color]),
          /** Fehlt er, gilt der Preis des Artikels. */
          salesPrice: price.nullable(),
        }),
      )
      .max(200),
    /** Nur bei Oberflächen: wie das Modell sie zeigt. Die Farbe einer Ausführung geht vor. */
    surface: z
      .strictObject({
        color,
        roughness: z.number().min(0).max(1),
        metalness: z.number().min(0).max(1),
        /** Wirkliche Maße des Bildes. */
        image: z.tuple([mm, mm]).nullable(),
      })
      .nullable(),
    image: content.nullable(),
    model: content.nullable(),
    /** Teil des Modells, das die Farbe einer Ausführung bekommt. */
    modelPart: text(100).optional(),
    /** Nur bei Leuchten: das Licht und wo sie hängt oder steht. */
    light: bodyLightSchema
      .extend({ mount: z.enum(['floor', 'ceiling']) })
      .strict()
      .nullable()
      .optional(),
    /** Woher Bild und Modell stammen und was damit erlaubt ist. */
    license: text(500),
  })
  .refine(({ image, model, license }) => (!image && !model) || license !== '', {
    path: ['license'],
  })
  .refine(({ surface, image }) => !surface?.image || image !== null, { path: ['surface'] });
export type ProductFields = z.infer<typeof productFieldsSchema>;

/** Einkaufspreise stehen getrennt vom Artikel, denn nicht jede Rolle darf sie sehen. */
const purchase = z.strictObject({
  supplier: text(200),
  price: price.nullable(),
  /** Je Ausführung, wenn sie einen eigenen Preis hat. */
  variants: z.record(z.uuid(), price),
});

/** Absender auf Angeboten. */
const sender = z.strictObject({
  name: required(200),
  street: text(200),
  zip: text(20),
  city: text(100),
  email: text(254),
  phone: text(50),
  website: text(200),
  /** Zum Beispiel Steuernummer und Bankverbindung, so wie sie gedruckt werden. */
  footer: text(500),
  /** Vorschläge für neue Angebote. */
  intro: text(2000),
  terms: text(5000),
  validDays: z.int().min(1).max(365),
});

const formula = required(500);
export const WORK_GROUPS = ['workshop', 'site', 'planning'] as const;
export type WorkGroup = (typeof WORK_GROUPS)[number];
/** Womit Möbel nach Maß kalkuliert werden. Mengen und Minuten sind Formeln. */
export const costRulesSchema = z.strictObject({
  /** Beispielwerte. Damit entsteht kein Angebot. */
  example: z.boolean(),
  rates: z.strictObject({ workshop: price, site: price, planning: price }),
  materialOverhead: percent,
  labourOverhead: percent,
  profit: percent,
  materials: z
    .array(
      z.strictObject({
        id: z.uuid(),
        label: required(200),
        amount: formula,
        unit: z.enum(UNITS),
        price: price.nullable(),
        waste: percent,
      }),
    )
    .max(200),
  work: z
    .array(
      z.strictObject({
        id: z.uuid(),
        label: required(200),
        group: z.enum(WORK_GROUPS),
        minutes: formula,
      }),
    )
    .max(200),
});
export type CostRules = z.infer<typeof costRulesSchema>;

const signedPrice = z.number().min(-10_000_000).max(10_000_000).refine(places(4));
/** Je Projekt eine, mit derselben Kennung wie das Projekt. */
const calculation = z.strictObject({
  projectId: z.uuid(),
  tax: percent,
  /** Eigene Regeln je Möbel. Sonst gelten die allgemeinen. */
  rules: z.record(z.uuid(), costRulesSchema),
  /** Abweichungen je Zeile. */
  lines: z.record(
    z.string().max(200),
    z.strictObject({
      price: price.optional(),
      waste: percent.optional(),
      omitted: z.boolean().optional(),
    }),
  ),
  /** Frei geschriebene Zeilen. Ein Nachlass hat einen negativen Preis. */
  extra: z
    .array(
      z.strictObject({
        id: z.uuid(),
        text: required(500),
        quantity: z.number().min(0).max(1_000_000),
        unit: z.enum(UNITS),
        price: signedPrice,
      }),
    )
    .max(500),
});
export type Calculation = z.infer<typeof calculation>;

const cents = z.int().min(-1e13).max(1e13);
export const QUOTE_STATUS = ['draft', 'sent', 'accepted', 'rejected', 'replaced'] as const;
export type QuoteStatus = (typeof QUOTE_STATUS)[number];
/** Ein Angebot mit allem, was darauf steht. Es ändert sich nicht mit dem Projekt. */
const quote = z
  .strictObject({
    projectId: z.uuid(),
    number: required(50),
    status: z.enum(QUOTE_STATUS),
    date: z.iso.date(),
    validUntil: z.iso.date(),
    /** Anschrift, wie sie gedruckt wird. */
    recipient: text(1000),
    sender: sender.nullable(),
    project: text(300),
    intro: text(2000),
    terms: text(5000),
    lines: z
      .array(
        z.strictObject({
          text: required(500),
          detail: text(1000),
          quantity: z.number().min(0).max(1_000_000_000),
          unit: z.enum(UNITS),
          price: signedPrice,
          net: cents,
        }),
      )
      .min(1)
      .max(2000),
    tax: percent,
    net: cents,
    taxAmount: cents,
    gross: cents,
  })
  .refine(({ lines, net }) => lines.reduce((sum, line) => sum + line.net, 0) === net, {
    path: ['net'],
  })
  .refine(({ net, taxAmount, gross }) => net + taxAmount === gross, { path: ['gross'] });

export const ORDER_STATUS = ['draft', 'ordered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];
/**
 * Eine Bestellung bei einem Lieferanten. Nach dem Bestellen bleibt sie, wie sie ist, auch wenn
 * sich das Projekt ändert. Nur Lieferung, Termin und Notiz lassen sich dann noch eintragen.
 */
const order = z
  .strictObject({
    projectId: z.uuid(),
    number: required(50),
    status: z.enum(ORDER_STATUS),
    date: z.iso.date(),
    /** Zugesagter Liefertermin. */
    expectedOn: z.iso.date().nullable(),
    supplier: required(200),
    /** Anschrift des Lieferanten, wie sie gedruckt wird. */
    recipient: text(1000),
    deliverTo: text(1000),
    sender: sender.nullable(),
    project: text(300),
    terms: text(5000),
    /** Nur intern, steht nicht auf der Bestellung. */
    notes: text(5000),
    lines: z
      .array(
        z.strictObject({
          /** Wofür: derselbe Schlüssel wie im Bedarf. Leer bei freien Zeilen. */
          need: text(200),
          articleNumber: text(100),
          text: required(500),
          detail: text(1000),
          quantity: z.number().positive().max(1_000_000_000),
          unit: z.enum(UNITS),
          price,
          net: cents,
          received: z.number().min(0).max(1_000_000_000),
        }),
      )
      .min(1)
      .max(2000),
    net: cents,
  })
  .refine(({ lines, net }) => lines.reduce((sum, line) => sum + line.net, 0) === net, {
    path: ['net'],
  });

export const COST_KINDS = ['goods', 'workshop', 'site', 'planning', 'other'] as const;
export type CostKind = (typeof COST_KINDS)[number];
/** Was ein Projekt wirklich gekostet hat. Je Projekt einer, mit derselben Kennung. */
const actuals = z.strictObject({
  projectId: z.uuid(),
  /** Netto, was der Auftraggeber ausgeben will. */
  budget: cents.min(0).nullable(),
  entries: z
    .array(
      z
        .strictObject({
          id: z.uuid(),
          date: z.iso.date(),
          kind: z.enum(COST_KINDS),
          text: required(500),
          /** Nur bei Arbeitszeit, mit dem Satz, der an dem Tag galt. */
          minutes: z.int().min(1).max(1_000_000).nullable(),
          rate: price.nullable(),
          amount: cents,
        })
        .refine(
          ({ kind, minutes, rate, amount }) =>
            (WORK_GROUPS as readonly string[]).includes(kind)
              ? minutes !== null && rate !== null && amount === wageOf(minutes, rate)
              : minutes === null && rate === null,
          { path: ['amount'] },
        ),
    )
    .max(5000),
});

/** Alle Arten. Eine neue wird hier eingetragen und bekommt Rechte in `@interior-studio/contracts`. */
export const recordSchemas = {
  product: productFieldsSchema,
  purchase,
  sender,
  costs: costRulesSchema,
  calculation,
  quote,
  order,
  actuals,
};
export type RecordKind = keyof typeof recordSchemas;
export const RECORD_KINDS = Object.keys(recordSchemas) as [RecordKind, ...RecordKind[]];
export type RecordFields = { [K in RecordKind]: z.infer<(typeof recordSchemas)[K]> };
export type Purchase = RecordFields['purchase'];
export type Sender = RecordFields['sender'];
export type Quote = RecordFields['quote'];
export type Order = RecordFields['order'];
export type Actuals = RecordFields['actuals'];
export type ActualEntry = Actuals['entries'][number];

/** Ein gespeicherter Eintrag. `version` zählt mit jeder Änderung und ist zugleich die Revision. */
export interface StoredRecord<K extends RecordKind = RecordKind> {
  kind: K;
  id: string;
  version: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  fields: RecordFields[K];
}

export const recordSchema = <K extends RecordKind>(kind: K) =>
  z.object({
    kind: z.literal(kind),
    id: z.uuid(),
    version: z.int().positive(),
    archived: z.boolean(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    fields: recordSchemas[kind],
  }) as unknown as z.ZodType<StoredRecord<K>>;
/** Ein Eintrag beliebiger Art, etwa aus einer Datei. */
export const anyRecordSchema = z.discriminatedUnion(
  'kind',
  RECORD_KINDS.map((kind) => recordSchema(kind)) as never,
) as unknown as z.ZodType<StoredRecord>;

/** Von diesen Arten gibt es je Verzeichnis nur einen Eintrag. */
const SINGLE: ReadonlySet<RecordKind> = new Set(['sender', 'costs']);
/** Von diesen gibt es je Projekt einen, mit der Kennung des Projekts. */
export const PROJECT_SINGLE: ReadonlySet<RecordKind> = new Set(['calculation', 'actuals']);
/** Diese tragen eine Nummer, die es nur einmal gibt. */
const NUMBERED: ReadonlySet<RecordKind> = new Set(['quote', 'order']);
/** Alles, was zu einem Projekt gehört und mit ihm umzieht. */
export const PROJECT_RECORDS = [
  'calculation',
  'quote',
  'order',
  'actuals',
] as const satisfies readonly RecordKind[];

export interface RecordKeys {
  /** Wonach gesucht wird, klein geschrieben. */
  search: string;
  /** Wonach sortiert wird. */
  name: string;
  category: string;
  project: string | undefined;
  /** Darf je Art nur einmal vorkommen. */
  unique: string | undefined;
  /** Hersteller und Artikelnummer. Daran erkennt ein Import, was es schon gibt. */
  article: string | undefined;
  files: string[];
}

/** Woran Gerät und Server einen Eintrag finden. */
export function keysOf<K extends RecordKind>(kind: K, fields: RecordFields[K]): RecordKeys {
  const all = fields as Partial<ProductFields & Quote>;
  const product = kind === 'product' ? (fields as ProductFields) : undefined;
  const name = product?.name ?? all.number ?? '';
  return {
    search: product
      ? foldText(
          [
            product.name,
            product.manufacturer,
            product.articleNumber,
            product.category,
            ...product.variants.flatMap((variant) => [variant.name, variant.articleNumber]),
          ].join(' '),
        )
      : foldText([name, kind === 'order' ? (fields as Order).supplier : ''].join(' ')),
    name: foldText(name),
    category: product?.category ?? '',
    project: all.projectId,
    unique: SINGLE.has(kind) ? 'only' : NUMBERED.has(kind) ? all.number : undefined,
    article: product && articleKey(product),
    files: [product?.image, product?.model].flatMap((file) => (file ? [file.sha256] : [])),
  };
}

export const articleKey = ({
  manufacturer,
  articleNumber,
}: Pick<ProductFields, 'manufacturer' | 'articleNumber'>): string | undefined =>
  articleNumber.trim() === '' ? undefined : `${foldText(manufacturer)}|${foldText(articleNumber)}`;

/** Ohne Groß- und Kleinschreibung und ohne Umlaute und Akzente vergleichbar. */
export const foldText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .replace(/\s+/g, ' ')
    .trim();

/** Wörter der Suche. Gefunden wird, was alle enthält. */
export const searchWords = (value: string): string[] =>
  [...new Set(foldText(value).split(' '))].filter((word) => word !== '').slice(0, 10);

/**
 * Darf diese Fassung die vorige ersetzen? Ein verschicktes Angebot ändert nur noch seinen Status
 * und wird nie wieder zum Entwurf. Bei einer Bestellung bleiben Lieferung, Termin und Notiz offen.
 */
export function mayReplace<K extends RecordKind>(
  kind: K,
  before: RecordFields[K],
  after: RecordFields[K],
): boolean {
  if (kind === 'order') {
    const [old, next] = [before, after] as unknown as [Order, Order];
    return (
      old.status === 'draft' || (next.status !== 'draft' && sameFields(fixed(old), fixed(next)))
    );
  }
  if (kind !== 'quote') return true;
  const [old, next] = [before, after] as unknown as [Quote, Quote];
  if (old.status === 'draft') return true;
  return next.status !== 'draft' && sameFields({ ...old, status: next.status }, next);
}
/** Was an einer Bestellung nach dem Bestellen feststeht. */
const fixed = ({ lines, status: _, expectedOn: _on, notes: _notes, ...rest }: Order) => ({
  ...rest,
  lines: lines.map(({ received: _received, ...line }) => line),
});
/** Was verschickt ist, bleibt erhalten, solange es das Projekt gibt. */
export const mayRemove = <K extends RecordKind>(kind: K, fields: RecordFields[K]): boolean =>
  !NUMBERED.has(kind) || (fields as Quote | Order).status === 'draft';

export const sameFields = (a: unknown, b: unknown): boolean => stable(a) === stable(b);
const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  );
