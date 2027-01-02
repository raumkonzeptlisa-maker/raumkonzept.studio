import {
  createDocument,
  execute,
  newId,
  planSheet,
  startHistory,
  wallsAroundRoom,
  type Command,
  type ProjectDocument,
  type SheetOptions,
  type Shape,
} from '@interior-studio/core';
import { unzlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { writePdf } from '../src/index';
import { encodeText } from '../src/pdf/win-ansi';

const AT = '2027-01-02T09:00:00.000Z';
const levelId = newId();
function house(title = 'Altbau Körnerstraße'): ProjectDocument {
  const document = createDocument({ id: newId(), number: '2027-001', title, at: AT });
  const commands: Command[] = [
    { type: 'addLevel', id: levelId, name: 'Erdgeschoß', elevation: 0, height: 2500 },
    {
      type: 'addWalls',
      levelId,
      walls: wallsAroundRoom(undefined, [0, 0], [4200, 3600], 200).map((wall) => ({
        ...wall,
        id: newId(),
      })),
      room: { id: newId(), name: 'Küche', at: [1000, 1000] },
    },
  ];
  return commands.reduce(
    (history, command) => execute(history, command, AT),
    startHistory(document),
  ).document;
}
const options: SheetOptions = {
  levelId,
  scale: 50,
  paper: 'A4',
  landscape: false,
  date: '2. Januar 2027',
};
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

/** Liest das PDF mit einem eigenen kleinen Leser, unabhängig vom Schreiber. */
function read(bytes: Uint8Array) {
  const raw = text(bytes);
  const table = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(raw)![1]);
  const rows = [...raw.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map((row) => Number(row[1]));
  rows.forEach((offset, i) => expect(raw.startsWith(`${i + 1} 0 obj\n`, offset)).toBe(true));
  const pages = [...raw.matchAll(/\/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/g)].map(
    (hit) => {
      const from = hit.index + hit[0].length;
      return text(unzlibSync(bytes.slice(from, from + Number(hit[1]))));
    },
  );
  const boxes = [...raw.matchAll(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((box) => [
    Number(box[1]),
    Number(box[2]),
  ]);
  return { raw, pages, boxes };
}
const linesIn = (page: string) =>
  [...page.matchAll(/([\d.-]+) ([\d.-]+) m ([\d.-]+) ([\d.-]+) l S/g)].map((line) =>
    line.slice(1).map((value) => (Number(value) / 72) * 25.4),
  ) as [number, number, number, number][];

describe('Plan als PDF', () => {
  it('1 m misst im Maßstab 1:50 genau 20 mm, 1:20 genau 50 mm und 1:100 genau 10 mm', () => {
    for (const [scale, perMeter] of [
      [20, 50],
      [50, 20],
      [100, 10],
    ] as const) {
      const sheet = planSheet(house(), { ...options, scale, paper: 'A3', landscape: true });
      const { pages } = read(writePdf([sheet], { title: 'Plan', at: new Date(AT) }).bytes);
      const lengths = linesIn(pages[0]!).map(([a, b, c, d]) => Math.hypot(c - a, d - b));
      // Die lichte Breite des Raums, 4,20 m.
      const hits = lengths.filter((length) => Math.abs(length - 4.2 * perMeter) < 0.001);
      expect(hits, `1:${scale}`).toHaveLength(2);
    }
  });

  it('die Seite hat das gewählte Format, und gedruckt wird ohne Anpassen', () => {
    const sheets = [
      planSheet(house(), options),
      planSheet(house(), { ...options, paper: 'A3', landscape: true }),
    ];
    const { boxes, raw } = read(writePdf(sheets, { title: 'Plan', at: new Date(AT) }).bytes);
    const mm = boxes.map((box) => box.map((value) => (value / 72) * 25.4));
    expect(mm[0]![0]).toBeCloseTo(210, 3);
    expect(mm[0]![1]).toBeCloseTo(297, 3);
    expect(mm[1]![0]).toBeCloseTo(420, 3);
    expect(raw).toContain('/PrintScaling /None');
    expect(raw).toContain('/Count 2');
  });

  it('alles liegt innerhalb des Rahmens, und was nicht passt, wird gemeldet', () => {
    const sheet = planSheet(house(), options);
    expect(sheet.fits).toBe(true);
    for (const shape of sheet.shapes) {
      if (shape.kind !== 'line') continue;
      for (const [x, y] of [shape.from, shape.to]) {
        expect(x).toBeGreaterThanOrEqual(9.99);
        expect(x).toBeLessThanOrEqual(200.01);
        expect(y).toBeGreaterThanOrEqual(9.99);
        expect(y).toBeLessThanOrEqual(287.01);
      }
    }
    expect(planSheet(house(), { ...options, scale: 20 }).fits).toBe(false);
  });

  it('enthält Umlaute, und der Kunde steht nur auf Wunsch darauf', () => {
    const shown = (sheet: ReturnType<typeof planSheet>) => {
      const { pages } = read(writePdf([sheet], { title: 'Plan', at: new Date(AT) }).bytes);
      return [...pages[0]!.matchAll(/<([0-9a-f]+)> Tj/g)].map((hit) =>
        Buffer.from(hit[1]!, 'hex').toString('latin1'),
      );
    };
    const plain = shown(planSheet(house(), options));
    expect(plain).toEqual(
      expect.arrayContaining(['Küche', '15,12 m²', '2027-001  Altbau Körnerstraße', 'M 1:50']),
    );
    expect(plain).toContain('Grundriss Erdgeschoß');
    expect(shown(planSheet(house(), { ...options, client: 'Kim Beispiel' }))).toContain(
      'Kim Beispiel',
    );
  });

  it('nennt Zeichen, die es in der Schrift nicht gibt', () => {
    const sheet = planSheet(house('Łódź 🛋 (Übung)'), options);
    const { replaced, bytes } = writePdf([sheet], { title: 'Łódź', at: new Date(AT) });
    expect(replaced).toEqual(['Ł', 'ź', '🛋']);
    expect(read(bytes).raw).toContain('/Title <FEFF014100F30064017A>');
    expect(encodeText('a\\(b)\n', false).bytes).toEqual([0x61, 0x5c, 0x28, 0x62, 0x29, 0x3f]);
  });

  it('ein leerer Plan ergibt ein gültiges Blatt', () => {
    const empty = planSheet(
      createDocument({ id: newId(), number: '1', title: 'Leer', at: AT }),
      options,
    );
    expect(empty.fits).toBe(true);
    expect(read(writePdf([empty], { title: 'Leer', at: new Date(AT) }).bytes).pages).toHaveLength(
      1,
    );
  });
});

it('jeder Bogen bleibt auf seinem Kreis', () => {
  const arc: Shape = {
    kind: 'arc',
    layer: 'openings',
    center: [50, 50],
    radius: 20,
    from: 0,
    to: 90,
    pen: 'thin',
  };
  const sheet = { width: 100, height: 100, fits: true, shapes: [arc] };
  const { pages } = read(writePdf([sheet], { title: '', at: new Date(AT) }).bytes);
  const numbers = /([\d. ]+) m ([\d. ]+) c ([\d. ]+) c S/.exec(pages[0]!)!;
  const points = numbers
    .slice(1)
    .join(' ')
    .split(' ')
    .map((value) => (Number(value) / 72) * 25.4);
  expect(points.slice(0, 2).map((value) => Math.round(value * 100) / 100)).toEqual([70, 50]);
  expect(points.slice(-2).map((value) => Math.round(value * 100) / 100)).toEqual([50, 70]);
});
