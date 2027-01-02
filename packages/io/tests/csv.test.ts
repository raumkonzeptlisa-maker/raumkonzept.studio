import { expect, it } from 'vitest';
import { readCsv, writeCsv } from '../src/index';

it('schreibt Tabellen, die ein deutsches Tabellenprogramm richtig liest und nicht ausführt', () => {
  expect(
    writeCsv([
      ['Name', 'Menge'],
      ['Seite; "links"', 1.5],
      ['=1+1', -2],
    ]),
  ).toBe('\uFEFFName;Menge\r\n"Seite; ""links""";1,5\r\n\'=1+1;-2\r\n');
});

it('liest, was es schreibt, und Dateien von Händlern', () => {
  const rows = [
    ['Name', 'Menge'],
    ['Seite; "links"\nzweite Zeile', '1,5'],
    ['=1+1', '-2'],
  ];
  expect(readCsv(new TextEncoder().encode(writeCsv(rows)))).toEqual({ rows, separator: ';' });
  // Windows-Kodierung, Tabulator, einfache Zeilenenden, ohne letzten Umbruch.
  const old = Uint8Array.from('Größe\tPreis\n80 cm\t5 \x80', (char) => char.charCodeAt(0));
  expect(readCsv(old)).toEqual({
    rows: [
      ['Größe', 'Preis'],
      ['80 cm', '5 €'],
    ],
    separator: '\t',
  });
  const comma = readCsv(new TextEncoder().encode('"a;b;c",b\r\n\r\n1,'));
  expect(comma).toEqual({
    rows: [
      ['a;b;c', 'b'],
      ['1', ''],
    ],
    separator: ',',
  });
  expect(readCsv(new Uint8Array()).rows).toEqual([]);
});
