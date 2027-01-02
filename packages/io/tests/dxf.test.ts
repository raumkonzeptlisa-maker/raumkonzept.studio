import type { Shape } from '@interior-studio/core';
import { describe, expect, it } from 'vitest';
import { ExchangeError, readDxf, writeDxf } from '../src/index';

const encode = (text: string) => new TextEncoder().encode(text);
/** Baut eine Datei aus Paaren, wie andere Programme sie schreiben. */
const file = (sections: Record<string, (string | number)[]>) =>
  encode(
    [
      ...Object.entries(sections).flatMap(([name, content]) => [
        0,
        'SECTION',
        2,
        name,
        ...content,
        0,
        'ENDSEC',
      ]),
      0,
      'EOF',
    ].join('\n'),
  );
const entities = (...content: (string | number)[]) => file({ ENTITIES: content });
const code = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error instanceof ExchangeError ? error.code : error;
  }
  return 'kein Fehler';
};

describe('DXF schreiben', () => {
  const shapes: Shape[] = [
    { layer: 'walls', kind: 'line', pen: 0.5, from: [0, 0], to: [5000.1234, 0] },
    { layer: 'openings', kind: 'arc', pen: 0.25, center: [100, 200], radius: 900, from: 0, to: 90 },
    {
      layer: 'rooms',
      kind: 'text',
      at: [2500, 1500],
      text: 'Küche 12,5 m²',
      size: 3,
      angle: 0,
      align: 'center',
    },
  ] as unknown as Shape[];

  it('bleibt beim Zurücklesen auf weniger als 1 mm genau', () => {
    const drawing = readDxf(encode(writeDxf(shapes, 50)));
    expect(drawing.layers.map(({ name }) => name).sort()).toEqual([
      'OEFFNUNGEN',
      'RAEUME',
      'WAENDE',
    ]);
    expect(drawing.lines[0]!.points).toEqual([
      [0, 0],
      [5000.1234, 0],
    ]);
    const arc = drawing.lines[1]!.points;
    expect(arc[0]![0]).toBeCloseTo(1000, 6);
    expect(arc.at(-1)![1]).toBeCloseTo(1100, 6);
    expect(drawing.texts).toMatchObject([{ text: 'Küche 12,5 m²', height: 150, at: [2500, 1500] }]);
    expect(drawing.skipped).toEqual({});
  });

  it('enthält nur ASCII, damit kein Programm Umlaute falsch liest', () => {
    // eslint-disable-next-line no-control-regex
    expect(writeDxf(shapes, 50)).toMatch(/^[\x00-\x7f]*$/);
  });
});

describe('DXF lesen', () => {
  it('kennt die Einheit der Datei', () => {
    const line = [0, 'LINE', 8, 'A', 10, 0, 20, 0, 11, 1, 21, 0];
    const inMeters = file({ HEADER: [9, '$INSUNITS', 70, 6], ENTITIES: line });
    expect(readDxf(inMeters).unit).toBe(1000);
    expect(readDxf(entities(...line)).unit).toBeUndefined();
  });

  it('rundet Ecken mit Wölbung: Aus zwei Ecken wird ein Vollkreis', () => {
    const { lines, bounds } = readDxf(
      entities(0, 'LWPOLYLINE', 8, 'A', 90, 2, 70, 1, 10, 0, 20, 0, 42, 1, 10, 100, 20, 0, 42, 1),
    );
    for (const [x, y] of lines[0]!.points) expect(Math.hypot(x - 50, y)).toBeCloseTo(50, 9);
    expect(bounds.min[1]).toBeCloseTo(-50, 6);
    expect(bounds.max[1]).toBeCloseTo(50, 6);
  });

  it('liest alte Linienzüge mit eigenen Ecken', () => {
    const vertex = (x: number, y: number) => [0, 'VERTEX', 8, 'A', 10, x, 20, y];
    const { lines } = readDxf(
      entities(
        0,
        'POLYLINE',
        8,
        'A',
        66,
        1,
        70,
        1,
        ...vertex(0, 0),
        ...vertex(4, 0),
        ...vertex(4, 3),
        0,
        'SEQEND',
        0,
        'LINE',
        8,
        'A',
        10,
        0,
        20,
        0,
        11,
        9,
        21,
        9,
      ),
    );
    expect(lines[0]!.points).toEqual([
      [0, 0],
      [4, 0],
      [4, 3],
      [0, 0],
    ]);
    expect(lines).toHaveLength(2);
  });

  it('setzt Blöcke gedreht, vergrößert und ineinander ein', () => {
    const drawing = readDxf(
      file({
        BLOCKS: [
          0,
          'BLOCK',
          8,
          '0',
          2,
          'Innen',
          10,
          1,
          20,
          0,
          0,
          'LINE',
          8,
          '0',
          10,
          1,
          20,
          0,
          11,
          2,
          21,
          0,
          0,
          'ENDBLK',
          0,
          'BLOCK',
          8,
          '0',
          2,
          'Aussen',
          10,
          0,
          20,
          0,
          0,
          'INSERT',
          8,
          '0',
          2,
          'INNEN',
          10,
          0,
          20,
          0,
          0,
          'ENDBLK',
        ],
        ENTITIES: [0, 'INSERT', 8, 'Möbel', 2, 'Aussen', 10, 10, 20, 20, 41, 2, 42, 2, 50, 90],
      }),
    );
    const [from, to] = drawing.lines[0]!.points;
    expect(from![0]).toBeCloseTo(10, 9);
    expect(from![1]).toBeCloseTo(20, 9);
    expect(to![0]).toBeCloseTo(10, 9);
    expect(to![1]).toBeCloseTo(22, 9);
    expect(drawing.layers).toHaveLength(1);
  });

  it('spiegelt, was von unten gezeichnet ist', () => {
    const { lines } = readDxf(
      entities(0, 'CIRCLE', 8, 'A', 10, 5, 20, 0, 40, 1, 210, 0, 220, 0, 230, -1),
    );
    const xs = lines[0]!.points.map(([x]) => x);
    expect(Math.min(...xs)).toBeCloseTo(-6, 9);
  });

  it('liest Ellipsen und freie Kurven', () => {
    const { lines } = readDxf(
      entities(
        0,
        'ELLIPSE',
        8,
        'A',
        10,
        0,
        20,
        0,
        11,
        10,
        21,
        0,
        40,
        0.5,
        41,
        0,
        42,
        2 * Math.PI,
        0,
        'SPLINE',
        8,
        'A',
        71,
        2,
        40,
        0,
        40,
        0,
        40,
        0,
        40,
        1,
        40,
        1,
        40,
        1,
        10,
        0,
        20,
        0,
        10,
        1,
        20,
        2,
        10,
        2,
        20,
        0,
      ),
    );
    expect(Math.max(...lines[0]!.points.map(([, y]) => y))).toBeCloseTo(5, 9);
    expect(lines[1]!.points[4]![0]).toBeCloseTo(1, 9);
    expect(lines[1]!.points[4]![1]).toBeCloseTo(1, 9);
  });

  it('löst Formatangaben in Texten auf', () => {
    const { texts } = readDxf(
      entities(0, 'MTEXT', 8, 'A', 10, 0, 20, 0, 40, 2, 1, '{\\fArial|b0;K\\U+00FCche}\\P%%c 20'),
    );
    expect(texts[0]!.text).toBe('Küche Ø 20');
  });

  it('liest Umlaute aus alten und neuen Dateien', () => {
    const content = (version: string) =>
      `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\n${version}\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nWände\n10\n0\n20\n0\n11\n1\n21\n0\n0\nENDSEC\n0\nEOF\n`;
    const old = Uint8Array.from(content('AC1015'), (char) => char.charCodeAt(0));
    expect(readDxf(old).layers[0]!.name).toBe('Wände');
    expect(readDxf(encode(content('AC1027'))).layers[0]!.name).toBe('Wände');
  });

  it('merkt sich ausgeschaltete Ebenen und nennt, was es nicht kennt', () => {
    const drawing = readDxf(
      file({
        TABLES: [0, 'TABLE', 2, 'LAYER', 0, 'LAYER', 2, 'A', 70, 0, 62, -7, 0, 'ENDTAB'],
        ENTITIES: [
          0,
          'LINE',
          8,
          'A',
          10,
          0,
          20,
          0,
          11,
          1,
          21,
          0,
          0,
          'HATCH',
          8,
          'A',
          0,
          'HATCH',
          8,
          'A',
        ],
      }),
    );
    expect(drawing.layers).toEqual([{ name: 'A', hidden: true }]);
    expect(drawing.skipped).toEqual({ HATCH: 2 });
  });

  it('weist fremde, leere und beschädigte Dateien ab', () => {
    expect(code(() => readDxf(encode('Hallo Welt')))).toBe('wrong-format');
    expect(code(() => readDxf(new Uint8Array()))).toBe('wrong-format');
    expect(code(() => readDxf(encode('AutoCAD Binary DXF\r\n\x1a\0')))).toBe('binary');
    expect(code(() => readDxf(entities()))).toBe('empty');
    const whole = writeDxf(
      [{ layer: 'walls', kind: 'line', pen: 0.5, from: [0, 0], to: [1, 0] }] as unknown as Shape[],
      50,
    );
    expect(code(() => readDxf(encode(whole.slice(0, -20))))).toBe('damaged');
    expect(code(() => readDxf(entities(0, 'LINE', 8, 'A', 10, 'x', 20, 0)))).toBe('damaged');
  });

  it('bricht ab, wenn sich Blöcke ins Unendliche vervielfachen', () => {
    const blocks = Array.from({ length: 12 }, (_, i) => [
      0,
      'BLOCK',
      2,
      `B${i}`,
      10,
      0,
      20,
      0,
      ...Array.from({ length: 10 }, () => [0, 'INSERT', 8, '0', 2, `B${i + 1}`]).flat(),
      0,
      'ENDBLK',
    ]).flat();
    const bomb = file({ BLOCKS: blocks, ENTITIES: [0, 'INSERT', 8, '0', 2, 'B0'] });
    expect(code(() => readDxf(bomb))).toBe('too-large');
  });
});
