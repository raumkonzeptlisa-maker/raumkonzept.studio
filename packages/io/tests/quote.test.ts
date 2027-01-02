import { newId, type Quote } from '@interior-studio/core';
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { quoteSheets, writePdf } from '../src/index';
import { wrapText } from '../src/pdf/quote';
import { quote } from './helpers';

const offer = (count: number): Quote =>
  quote(newId(), {
    sender: {
      name: 'Studio Muster',
      street: 'Beispielweg 1',
      zip: '10115',
      city: 'Berlin',
      email: 'studio@example.com',
      phone: '030 000000',
      website: 'example.com',
      footer: 'Steuernummer 00/000/00000\nIBAN DE00 0000 0000 0000 0000 00',
      intro: '',
      terms: '',
      validDays: 30,
    },
    recipient: 'Kim Beispiel\nMusterweg 7\n10115 Berlin',
    project: 'Altbau Körnerstraße, Wohnzimmer und Küche',
    intro: 'Vielen Dank für die Anfrage. Gern bieten wir folgende Leistungen an:',
    terms:
      'Zahlbar innerhalb von 14 Tagen nach Rechnungsdatum ohne Abzug.\n\nLieferzeit sechs Wochen.',
    lines: Array.from({ length: count }, (_, i) => ({
      text:
        i % 3
          ? `Position ${i + 1}`
          : `Position ${i + 1}: Hochschrank mit einem langen Namen, der umbricht`,
      detail: 'Muster, 4711, Eiche · Küche, Flur',
      quantity: 12.25,
      unit: 'm2' as const,
      price: 1234.5,
      net: 1_512_263,
    })),
    net: count * 1_512_263,
    taxAmount: 1,
    gross: count * 1_512_263 + 1,
  });

it('setzt ein langes Angebot auf mehrere Seiten, nichts läuft über den Rand', () => {
  const sheets = quoteSheets(offer(40));
  expect(sheets.length).toBeGreaterThan(2);
  const texts = sheets.map(({ shapes }) => shapes.flatMap((s) => (s.kind === 'text' ? [s] : [])));
  for (let i = 1; i <= 40; i += 1)
    expect(
      texts.flat().filter(({ text }) => new RegExp(`^Position ${i}(:|$)`).test(text)),
    ).toHaveLength(1);
  texts.forEach((page, index) => {
    expect(page.some(({ text }) => text.endsWith(`Seite ${index + 1} von ${sheets.length}`))).toBe(
      true,
    );
    for (const { at } of page) {
      expect(at[0]).toBeGreaterThanOrEqual(24);
      expect(at[1]).toBeGreaterThan(5);
    }
  });
  // Bis auf die letzte wiederholt jede Seite mit Zeilen den Kopf der Tabelle.
  expect(
    texts.filter((page) => page.some(({ text }) => text === 'Einzelpreis')).length,
  ).toBeGreaterThanOrEqual(sheets.length - 1);
  const { bytes, replaced } = writePdf(sheets, { title: 'Angebot', at: new Date() });
  expect(replaced).toEqual([]);
  if (process.env.QUOTE_PDF) writeFileSync(process.env.QUOTE_PDF, bytes);
});

it('bricht an Wörtern um, zu lange Wörter an jeder Stelle, und verliert nichts', () => {
  const text = `Ein Satz mit ${'x'.repeat(200)} und Ende`;
  const lines = wrapText(text, 60);
  expect(lines.length).toBeGreaterThan(4);
  expect(lines.join('').replaceAll(' ', '')).toBe(text.replaceAll(' ', ''));
  expect(wrapText('a\n\nb', 50)).toEqual(['a', '', 'b']);
});
