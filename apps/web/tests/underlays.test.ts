import type { Drawing } from '@interior-studio/io';
import { expect, it } from 'vitest';
import {
  segmentsNear,
  segmentsOf,
  unitOf,
  visibleBounds,
  visibleLines,
} from '../src/modules/plan/underlays';

const drawing = (width: number, unit?: number): Drawing => ({
  layers: [
    { name: 'Wand', hidden: false },
    { name: 'Möbel', hidden: false },
  ],
  lines: [
    {
      layer: 0,
      points: [
        [0, 0],
        [width, 0],
        [width, 10],
      ],
    },
    {
      layer: 1,
      points: [
        [0, 5],
        [10, 5],
      ],
    },
  ],
  texts: [],
  bounds: { min: [0, 0], max: [width, 10] },
  skipped: {},
  ...(unit !== undefined && { unit }),
});

const unit = (content: Drawing) => unitOf(content, content.bounds);

it('nimmt die Einheit aus der Datei, sonst die wahrscheinlichste', () => {
  expect(unit(drawing(12, 1000))).toEqual({ scale: 1000, known: true });
  expect(unit(drawing(12))).toEqual({ scale: 1000, known: false });
  expect(unit(drawing(1200))).toEqual({ scale: 10, known: false });
  expect(unit(drawing(12_000))).toEqual({ scale: 1, known: false });
});

it('lässt ausgeblendete Ebenen weg', () => {
  const content = drawing(100);
  expect(visibleLines(content, []).lines).toHaveLength(2);
  expect(visibleLines(content, ['Möbel']).lines).toHaveLength(1);
  expect(visibleLines(content, ['Möbel'])).toBe(visibleLines(content, ['Möbel']));
});

it('findet Strecken in der Nähe, gedreht und im Maßstab des Plans', () => {
  const place = { position: [1000, 0] as [number, number], rotation: 90, scale: 10 };
  const segments = segmentsOf(place, visibleLines(drawing(100), []));
  expect(segments).toHaveLength(12);
  // Die erste Linie läuft jetzt von (1000, 0) nach oben.
  const [first, ...rest] = segmentsNear(segments, [1003, 500], 9);
  expect(rest).toEqual([]);
  expect(first![1][0]).toBeCloseTo(1000, 6);
  expect(first![1][1]).toBeCloseTo(1000, 6);
  expect(segmentsNear(segments, [3000, 3000], 9)).toEqual([]);
});

it('richtet sich nach dem Sichtbaren, nicht nach ausgeblendeten Hilfslinien', () => {
  const content = drawing(100);
  content.lines.push({
    layer: 1,
    points: [
      [-9000, 0],
      [0, 9000],
    ],
  });
  expect(visibleBounds(content, ['Möbel'])).toEqual({ min: [0, 0], max: [100, 10] });
  expect(visibleBounds(content, ['Möbel', 'Wand'])).toEqual(content.bounds);
});
