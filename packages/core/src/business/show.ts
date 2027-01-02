import * as z from 'zod';
import type { Presentation, ProjectDocument } from '../document/schema';
import { newCalculation, offerOf } from './costing';
import { UNITS, type Quote, type Sender } from './records';

/**
 * Was ein Auftraggeber zu sehen bekommt, in der Vorführung, als PDF und über den Link. Die Form
 * ist streng: Ein Feld für Einkaufspreise, Kosten oder Margen gibt es nicht, und ein unbekanntes
 * wird abgewiesen (ADR-0028).
 */
const text = (length: number) => z.string().max(length);
const hash = z.string().regex(/^[0-9a-f]{64}$/);

const page = z.strictObject({
  id: z.uuid(),
  kind: z.enum(['image', 'text', 'products']),
  title: text(200),
  text: text(5000),
  image: z
    .strictObject({
      sha256: hash,
      width: z.int().positive().max(20_000),
      height: z.int().positive().max(20_000),
    })
    .optional(),
  products: z
    .array(
      z.strictObject({
        name: text(500),
        detail: text(1000),
        quantity: z.number().min(0).max(1_000_000_000),
        unit: z.enum(UNITS),
      }),
    )
    .max(1000)
    .optional(),
  approval: z.boolean(),
});
export type ShowPage = z.infer<typeof page>;

export const showSchema = z.strictObject({
  title: text(200).min(1),
  intro: text(5000),
  /** Wer die Präsentation verantwortet. Steht unter jeder Seite. */
  sender: z
    .strictObject({
      name: text(200),
      street: text(200),
      zip: text(20),
      city: text(100),
      email: text(254),
      phone: text(50),
      website: text(200),
    })
    .nullable(),
  pages: z.array(page).max(100),
});
export type Show = z.infer<typeof showSchema>;

const money = z.int();
/** Ein Angebot ohne alles, was nur das Studio angeht. */
export const shownQuoteSchema = z.strictObject({
  number: text(50),
  date: z.iso.date(),
  validUntil: z.iso.date(),
  intro: text(2000),
  terms: text(5000),
  lines: z.array(
    z.strictObject({
      text: text(500),
      detail: text(1000),
      quantity: z.number(),
      unit: z.enum(UNITS),
      price: z.number(),
      net: money,
    }),
  ),
  tax: z.number(),
  net: money,
  taxAmount: money,
  gross: money,
});
export type ShownQuote = z.infer<typeof shownQuoteSchema>;

/** Zählt jedes Feld einzeln auf. Kommt beim Angebot eines dazu, geht es nicht von selbst mit. */
export const shownQuote = (quote: Quote): ShownQuote => ({
  number: quote.number,
  date: quote.date,
  validUntil: quote.validUntil,
  intro: quote.intro,
  terms: quote.terms,
  lines: quote.lines.map(({ text, detail, quantity, unit, price, net }) => ({
    text,
    detail,
    quantity,
    unit,
    price,
    net,
  })),
  tax: quote.tax,
  net: quote.net,
  taxAmount: quote.taxAmount,
  gross: quote.gross,
});

export const shownSender = (sender: Sender | null | undefined): Show['sender'] => {
  if (!sender) return null;
  const { name, street, zip, city, email, phone, website } = sender;
  return { name, street, zip, city, email, phone, website };
};

/** Alle Artikel im Projekt mit Menge, ohne Preise. */
export const shownProducts = (document: ProjectDocument): NonNullable<ShowPage['products']> =>
  offerOf(document, newCalculation(document.projectId), undefined).lines.flatMap(
    ({ source, text, detail, quantity, unit }) =>
      source === 'product' ? [{ name: text, detail, quantity, unit }] : [],
  );

/**
 * Seiten einer Präsentation. `imageOf` liefert das fertige Bild zu einer Seite. Fehlt es, weil
 * die Datei nicht mehr da ist, steht die Seite trotzdem mit ihrem Text darin.
 */
export async function showOf(
  document: ProjectDocument,
  presentation: Presentation,
  sender: Sender | null | undefined,
  imageOf: (item: Presentation['items'][number]) => Promise<ShowPage['image'] | undefined>,
): Promise<Show> {
  const pages: ShowPage[] = [];
  for (const item of presentation.items) {
    const { id, kind, title, text, approval } = item;
    const base = { id, title, text, approval };
    if (kind === 'products') pages.push({ ...base, kind, products: shownProducts(document) });
    else if (kind === 'text') pages.push({ ...base, kind });
    else {
      const image = await imageOf(item);
      pages.push({ ...base, kind: 'image', ...(image && { image }) });
    }
  }
  const { title, intro } = presentation;
  return { title, intro, sender: shownSender(sender), pages };
}
