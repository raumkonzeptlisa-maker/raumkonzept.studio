import { formatMoney, type Order, type Quote, type Shape, type Sheet } from '@interior-studio/core';
import { widthOf } from './layout';

const [WIDTH, HEIGHT] = [210, 297];
/** Ränder nach DIN 5008, Form B. */
const [LEFT, RIGHT, TOP, BOTTOM] = [25, 190, 272, 32];
/** Höhe der Großbuchstaben und Abstand der Zeilen in Millimetern. */
const TEXT = 2.4;
const STEP = 4.6;

export const UNIT_LABELS: Record<Quote['lines'][number]['unit'], string> = {
  piece: 'Stk.',
  m: 'm',
  m2: 'm²',
  h: 'Std.',
  flat: 'psch.',
};
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4 });
const price = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const day = (date: string) => date.split('-').reverse().join('.');

/** Bricht an Leerzeichen um, zu lange Wörter an jeder Stelle. */
export function wrapText(text: string, width: number, size = TEXT, bold = false): string[] {
  const fits = (line: string) => widthOf(line, size, bold) <= width;
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (let word of paragraph.split(' ')) {
      const joined = line === '' ? word : `${line} ${word}`;
      if (fits(joined)) {
        line = joined;
        continue;
      }
      if (line !== '') lines.push(line);
      while (!fits(word)) {
        let length = word.length - 1;
        while (length > 1 && !fits(word.slice(0, length))) length -= 1;
        lines.push(word.slice(0, length));
        word = word.slice(length);
      }
      line = word;
    }
    return [...lines, line];
  });
}

/** Ein Geschäftsbrief mit einer Tabelle. Angebot und Bestellung sehen dadurch gleich aus. */
interface Letter extends Pick<Quote, 'sender' | 'recipient' | 'number' | 'project' | 'intro'> {
  title: string;
  /** Rechts neben der Überschrift. */
  facts: string[];
  lines: Pick<Quote['lines'][number], 'text' | 'detail' | 'quantity' | 'unit' | 'price' | 'net'>[];
  totals: { label: string; cents: number; bold?: boolean }[];
  /** Absätze nach der Tabelle. */
  after: string[];
}

export const quoteSheets = (quote: Quote): Sheet[] =>
  letterSheets({
    ...quote,
    title: `Angebot ${quote.number}`,
    facts: [`Datum: ${day(quote.date)}`, `Gültig bis: ${day(quote.validUntil)}`],
    totals: [
      { label: 'Summe netto', cents: quote.net },
      { label: `Umsatzsteuer ${number.format(quote.tax)} %`, cents: quote.taxAmount },
      { label: 'Gesamtbetrag', cents: quote.gross, bold: true },
    ],
    after: [quote.terms],
  });

/** Interne Notizen stehen nie auf der Bestellung. */
export const orderSheets = (order: Order): Sheet[] =>
  letterSheets({
    ...order,
    title: `Bestellung ${order.number}${order.status === 'cancelled' ? ' (storniert)' : ''}`,
    recipient: order.recipient || order.supplier,
    facts: [
      `Datum: ${day(order.date)}`,
      order.expectedOn ? `Liefertermin: ${day(order.expectedOn)}` : '',
    ],
    project: order.project && `Kommission: ${order.project}`,
    intro: '',
    lines: order.lines.map(({ articleNumber, detail, ...line }) => ({
      ...line,
      detail: [articleNumber && `Art.-Nr. ${articleNumber}`, detail].filter(Boolean).join(', '),
    })),
    totals: [{ label: 'Summe netto', cents: order.net, bold: true }],
    after: [order.deliverTo && `Lieferanschrift:\n${order.deliverTo}`, order.terms],
  });

/** Setzt einen Brief auf A4, mit Kopfzeile der Tabelle und Seitenzahl auf jeder Seite. */
function letterSheets(letter: Letter): Sheet[] {
  const pages: Shape[][] = [];
  let shapes: Shape[] = [];
  let y = 0;

  const put = (
    text: string,
    x: number,
    options: { size?: number; bold?: boolean; end?: true } = {},
  ) => {
    const { size = TEXT, bold = false, end } = options;
    if (text === '') return;
    const from = end ? x - widthOf(text, size, bold) : x;
    shapes.push({
      kind: 'text',
      layer: 'sheet',
      text,
      at: [from, y],
      size,
      angle: 0,
      align: 'left',
      ...(bold && { bold }),
    });
  };
  const rule = (from = LEFT) =>
    shapes.push({ kind: 'line', layer: 'sheet', pen: 'thin', from: [from, y], to: [RIGHT, y] });
  const open = () => {
    shapes = [];
    pages.push(shapes);
    y = TOP;
  };
  /** Beginnt eine neue Seite, wenn so viel Platz fehlt. */
  const need = (height: number, head?: () => void) => {
    if (y - height >= BOTTOM) return;
    open();
    head?.();
  };
  const paragraph = (text: string) => {
    if (text === '') return;
    for (const line of wrapText(text, RIGHT - LEFT)) {
      need(STEP);
      put(line, LEFT);
      y -= STEP;
    }
    y -= STEP;
  };

  open();
  const { sender } = letter;
  if (sender) {
    const place = `${sender.zip} ${sender.city}`.trim();
    put(sender.name, LEFT, { size: 3.6, bold: true });
    for (const line of [sender.street, place, sender.phone, sender.email, sender.website].filter(
      Boolean,
    )) {
      put(line, RIGHT, { size: 2, end: true });
      y -= 3.8;
    }
    y = 297 - 48;
    put([sender.name, sender.street, place].filter(Boolean).join(' · '), LEFT, { size: 1.5 });
  }
  y = 297 - 54;
  for (const line of letter.recipient
    .split('\n')
    .flatMap((one) => wrapText(one, 85))
    .slice(0, 7)) {
    put(line, LEFT);
    y -= STEP;
  }
  y = Math.min(y, 297 - 95);
  put(letter.title, LEFT, { size: 3.6, bold: true });
  for (const fact of letter.facts) {
    put(fact, RIGHT, { end: true });
    y -= STEP;
  }
  for (const line of wrapText(letter.project, 110, TEXT, true)) {
    put(line, LEFT, { bold: true });
    y -= STEP;
  }
  y -= STEP / 2;
  paragraph(letter.intro);

  const [first, amount, unit, single] = [LEFT + 10, 132, 134, 168];
  const head = () => {
    put('Pos.', LEFT, { bold: true });
    put('Leistung', first, { bold: true });
    put('Menge', amount, { bold: true, end: true });
    put('Einzelpreis', single, { bold: true, end: true });
    put('Betrag', RIGHT, { bold: true, end: true });
    y -= 3;
    rule();
    y -= STEP;
  };
  need(STEP * 5);
  head();
  letter.lines.forEach((line, index) => {
    const width = 76;
    const name = wrapText(line.text, width);
    const detail = line.detail === '' ? [] : wrapText(line.detail, width, 2);
    need(Math.min(name.length + detail.length, 20) * STEP, head);
    put(String(index + 1), LEFT);
    put(number.format(line.quantity), amount, { end: true });
    put(UNIT_LABELS[line.unit], unit);
    put(`${price.format(line.price)} €`, single, { end: true });
    put(formatMoney(line.net), RIGHT, { end: true });
    for (const text of name) {
      need(STEP, head);
      put(text, first);
      y -= STEP;
    }
    for (const text of detail) {
      need(STEP, head);
      put(text, first, { size: 2 });
      y -= 4;
    }
    y -= 1.6;
  });

  // Die Summe bleibt zusammen.
  need(STEP * 5);
  y += 1;
  rule();
  y -= STEP;
  const total = (label: string, cents: number, bold = false) => {
    put(label, single, { end: true, bold });
    put(formatMoney(cents), RIGHT, { end: true, bold });
    y -= STEP;
  };
  for (const { label, cents, bold } of letter.totals) total(label, cents, bold);
  y -= STEP;
  for (const text of letter.after) paragraph(text);

  return pages.map((page, index) => {
    shapes = page;
    y = 22;
    rule();
    y = 18;
    for (const line of wrapText(sender?.footer ?? '', 125, 1.7).slice(0, 4)) {
      put(line, LEFT, { size: 1.7 });
      y -= 3.2;
    }
    y = 18;
    put(`${letter.number}, Seite ${index + 1} von ${pages.length}`, RIGHT, {
      size: 1.7,
      end: true,
    });
    return { width: WIDTH, height: HEIGHT, fits: true, shapes: page };
  });
}
