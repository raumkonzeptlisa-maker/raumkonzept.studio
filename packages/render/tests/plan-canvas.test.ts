import type { Shape } from '@interior-studio/core';
import { expect, it } from 'vitest';
import { paint, toScreen, toWorld, type View } from '../src/index';

const view: View = { center: [1000, 500], zoom: 0.1, width: 800, height: 600 };

it('rechnet zwischen Plan und Bildschirm hin und zurück, oben ist im Plan hinten', () => {
  expect(toScreen(view, [1000, 500])).toEqual([400, 300]);
  expect(toScreen(view, [2000, 1500])).toEqual([500, 200]);
  expect(toWorld(view, [500, 200])).toEqual([2000, 1500]);
});

it('zeichnet Flächen zuerst, Auswahl farbig und winzige Schrift gar nicht', () => {
  const calls: string[] = [];
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) =>
      name in target ? target[name] : (...args: unknown[]) => calls.push(`${name}(${args.join()})`),
    set: (target, name: string, value) => {
      if (name === 'fillStyle' || name === 'strokeStyle') calls.push(`${name}=${String(value)}`);
      target[name] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const shapes: Shape[] = [
    { kind: 'text', layer: 'rooms', at: [0, 0], text: 'Küche', size: 3.5, angle: 0 },
    { kind: 'text', layer: 'rooms', at: [0, 0], text: 'winzig', size: 0.5, angle: 0 },
    { kind: 'line', layer: 'walls', id: 'a', from: [0, 0], to: [1000, 0], pen: 'cut' },
    { kind: 'arc', layer: 'openings', center: [0, 0], radius: 900, from: 0, to: 90, pen: 'thin' },
    {
      kind: 'fill',
      layer: 'walls',
      polygon: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
    },
  ];
  const colors = { ink: 'schwarz', wall: 'grau', selected: 'petrol', font: 'x' };
  paint(context, shapes, view, 4, colors, new Set(['a']));
  const text = calls.join(' ');
  expect(text.indexOf('fill()')).toBeLessThan(text.indexOf('fillText(Küche'));
  expect(text).toContain('fillStyle=grau');
  expect(text).toContain('strokeStyle=petrol');
  expect(text).not.toContain('winzig');
  expect(text).toMatch(/arc\(300,350,90,-?0,-1\.57\d+,true\)/);
});
