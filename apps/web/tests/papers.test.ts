import { nestParts, newId, type CuttingGroup, type Order, type Show } from '@interior-studio/core';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, it } from 'vitest';
import { cuttingSheets, orderSheets, showPages, writePdf } from '@interior-studio/io';

const AT = new Date('2027-01-02T09:00:00Z');
// Ein gültiges JPEG mit 1 x 1 Punkt.
const JPEG = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  ),
  (char) => char.charCodeAt(0),
);

async function read(bytes: Uint8Array) {
  const pdf = await getDocument({ data: bytes.slice() }).promise;
  const pages = [];
  for (let index = 1; index <= pdf.numPages; index += 1) {
    const { items } = await (await pdf.getPage(index)).getTextContent();
    pages.push(items.flatMap((item) => ('str' in item ? [item.str] : [])).join(' '));
  }
  return pages;
}

it('eine Bestellung nennt Artikelnummer und Lieferanschrift, aber keine interne Notiz', async () => {
  const line = { need: '', detail: 'grün', unit: 'piece' as const, received: 0 };
  const order: Order = {
    projectId: newId(),
    number: 'BE-2027-001',
    status: 'draft',
    date: '2027-01-02',
    expectedOn: '2027-02-01',
    supplier: 'Polster GmbH',
    recipient: 'Polster GmbH\nWeg 1',
    deliverTo: 'Baustelle\nPlatz 2',
    sender: null,
    project: '2027-001 Haus',
    terms: 'Bitte avisieren.',
    notes: 'GEHEIM',
    lines: [
      { ...line, articleNumber: 'S-1', text: 'Sofa', quantity: 2, price: 1100, net: 220_000 },
    ],
    net: 220_000,
  };
  const { bytes, replaced } = writePdf(orderSheets(order), { title: 'x', at: AT });
  const [text] = await read(bytes);
  expect(replaced).toEqual([]);
  for (const part of ['Bestellung BE-2027-001', 'Art.-Nr. S-1, grün', '2.200,00 €', 'Platz 2'])
    expect(text).toContain(part);
  expect(text).toContain('Liefertermin: 01.02.2027');
  expect(text).not.toContain('GEHEIM');
  expect(text).not.toContain('storniert');
});

it('ein storniertes Blatt ist erkennbar, und ohne Anschrift steht der Lieferant darauf', async () => {
  const order: Order = {
    projectId: newId(),
    number: 'BE-2027-002',
    status: 'cancelled',
    date: '2027-01-02',
    expectedOn: null,
    supplier: 'Polster GmbH',
    recipient: '',
    deliverTo: '',
    sender: null,
    project: '2027-001 Haus',
    terms: '',
    notes: '',
    lines: [],
    net: 0,
  };
  const [text] = await read(writePdf(orderSheets(order), { title: 'x', at: AT }).bytes);
  expect(text).toContain('(storniert)');
  expect(text).toContain('Polster GmbH');
});

it('der Zuschnittplan zeigt jede Platte und jedes Teil', async () => {
  const board = { length: 2800, width: 2070, grain: false };
  const parts = Array.from({ length: 50 }, (_, index) => ({
    position: index + 1,
    furniture: 'Schrank',
    label: 'Seite',
    count: 2,
    finished: [720, 560] as [number, number],
    cut: [720, 560] as [number, number],
    edges: { long: 1, short: 0 },
  }));
  const { plans, tooLarge } = nestParts(parts, board, { kerf: 4, trim: 10 });
  const base = { key: 'a', slot: 'korpus', thickness: 19, used: 0.5, edging: 72 };
  const group: CuttingGroup = { ...base, board, parts, plans, tooLarge };
  const sheets = cuttingSheets([group], '2027-001 Haus', () => 'Eiche');
  const pages = await read(writePdf(sheets, { title: 'x', at: AT }).bytes);
  const drawn = pages.filter((page) => page.includes('Platte '));
  expect(drawn).toHaveLength(plans.length);
  expect(drawn.join(' ').match(/\d+: (720 × 560|560 × 720)/g)).toHaveLength(100);
  expect(pages.filter((page) => page.includes('Zuschnittliste'))).toHaveLength(2);
});

it('eine Präsentation bettet Bilder ein und bricht lange Texte um', async () => {
  const sha256 = 'a'.repeat(64);
  const base = { title: 'Wohnen', approval: true };
  const show: Show = {
    title: 'Entwurf',
    intro: 'Guten Tag',
    sender: null,
    pages: [
      {
        ...base,
        id: newId(),
        kind: 'image',
        text: 'Blick zum Fenster',
        image: { sha256, width: 1, height: 1 },
      },
      { ...base, id: newId(), kind: 'text', text: 'Zeile\n'.repeat(60) },
      {
        ...base,
        id: newId(),
        kind: 'products',
        text: '',
        products: [{ name: 'Sofa', detail: 'grün', quantity: 2, unit: 'piece' }],
      },
    ],
  };
  const pages = showPages(show, () => ({ jpeg: JPEG, pixels: [1, 1] }));
  const { bytes } = writePdf(pages, { title: 'x', at: AT });
  const text = await read(bytes);
  expect(text.length).toBeGreaterThanOrEqual(6);
  expect(text[1]).toContain('Blick zum Fenster');
  expect(text.at(-1)).toContain('2 Stk.');
  expect(new TextDecoder('latin1').decode(bytes)).toContain('/DCTDecode');
});
