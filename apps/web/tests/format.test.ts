import { expect, it } from 'vitest';
import { formatMm, parseMm } from '../src/app/format';
import { parseRoute, projectHref } from '../src/app/route';

it.each([
  ['2500', 2500],
  ['2.500', 2500],
  ['2.500,5', 2500.5],
  ['1.234.567', 1234567],
  ['2,5', 2.5],
  ['2.5', 2.5],
  [' 2 800 mm ', 2800],
  ['-300', -300],
  ['−300', -300],
  ['0', 0],
])('liest „%s“ als %d mm', (text, expected) => {
  expect(parseMm(text)).toBe(expected);
});

it.each(['', 'abc', '2,5,5', '1e3', '2.50.0', '2 m', '--5', 'Infinity'])(
  'rät bei „%s“ nicht',
  (text) => {
    expect(parseMm(text)).toBeUndefined();
  },
);

it('liest jedes selbst geschriebene Maß wieder gleich ein', () => {
  for (const mm of [0, 19, 999.5, 1000, 2500, 12345.678, -300]) {
    expect(parseMm(formatMm(mm))).toBe(mm);
  }
});

it('erkennt Projektadressen und zeigt sonst die Übersicht', () => {
  expect(parseRoute(projectHref('ab-12'))).toEqual({ page: 'project', id: 'ab-12' });
  for (const hash of ['', '#/', '#/projekt/', '#/unbekannt']) {
    expect(parseRoute(hash)).toEqual({ page: 'dashboard' });
  }
});
