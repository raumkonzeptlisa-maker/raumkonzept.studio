import type { Shape } from '@interior-studio/core';

const LAYERS: Record<Shape['layer'], { name: string; color: number }> = {
  walls: { name: 'WAENDE', color: 7 },
  openings: { name: 'OEFFNUNGEN', color: 3 },
  rooms: { name: 'RAEUME', color: 5 },
  furniture: { name: 'EINRICHTUNG', color: 30 },
  lights: { name: 'LEUCHTEN', color: 2 },
  dimensions: { name: 'MASSE', color: 1 },
  sheet: { name: 'BLATT', color: 8 },
};

/**
 * Zeichnung als DXF in der Fassung R12, die praktisch jedes CAD-Programm liest. Eine Einheit ist
 * ein Millimeter. R12 kennt dafür kein Feld, darum steht es als Kommentar in der Datei. Texte
 * werden so hoch wie auf dem Papier im Maßstab 1:`scale`.
 */
export function writeDxf(shapes: readonly Shape[], scale: number): string {
  const lines: string[] = [];
  const put = (code: number, value: string | number) =>
    lines.push(String(code), typeof value === 'number' ? numberText(value) : value);
  const point = (base: number, [x, y]: readonly [number, number]) => {
    put(base, x);
    put(base + 10, y);
    put(base + 20, 0);
  };

  put(999, 'INTERIOR STUDIO, Einheit: Millimeter');
  put(0, 'SECTION');
  put(2, 'HEADER');
  put(9, '$ACADVER');
  put(1, 'AC1009');
  put(9, '$DWGCODEPAGE');
  put(3, 'ANSI_1252');
  put(0, 'ENDSEC');

  const used = [...new Set(shapes.map(({ layer }) => layer))];
  put(0, 'SECTION');
  put(2, 'TABLES');
  put(0, 'TABLE');
  put(2, 'LTYPE');
  put(70, 2);
  for (const [name, text, pattern] of [
    ['CONTINUOUS', 'Solid line', []],
    ['DASHED', '__ __ __', [70, -50]],
  ] as const) {
    put(0, 'LTYPE');
    put(2, name);
    put(70, 0);
    put(3, text);
    put(72, 65);
    put(73, pattern.length);
    put(
      40,
      pattern.reduce<number>((sum, value) => sum + Math.abs(value), 0),
    );
    for (const value of pattern) put(49, value);
  }
  put(0, 'ENDTAB');
  put(0, 'TABLE');
  put(2, 'LAYER');
  put(70, used.length);
  for (const layer of used) {
    put(0, 'LAYER');
    put(2, LAYERS[layer].name);
    put(70, 0);
    put(62, LAYERS[layer].color);
    put(6, 'CONTINUOUS');
  }
  put(0, 'ENDTAB');
  put(0, 'ENDSEC');

  put(0, 'SECTION');
  put(2, 'ENTITIES');
  for (const shape of shapes) {
    const begin = (type: string) => {
      put(0, type);
      put(8, LAYERS[shape.layer].name);
    };
    if (shape.kind === 'line') {
      begin('LINE');
      if (shape.dashed) put(6, 'DASHED');
      point(10, shape.from);
      point(11, shape.to);
    } else if (shape.kind === 'arc') {
      begin('ARC');
      point(10, shape.center);
      put(40, shape.radius);
      put(50, shape.from);
      put(51, shape.to);
    } else if (shape.kind === 'text') {
      begin('TEXT');
      point(10, shape.at);
      put(40, shape.size * scale);
      put(1, encodeText(shape.text));
      put(50, shape.angle);
      // Waagerecht mittig oder links, senkrecht immer mittig.
      put(72, shape.align === 'left' ? 0 : 1);
      point(11, shape.at);
      put(73, 2);
    }
    // Die Füllung der Wände steht nicht in der Datei. Ihre Kanten sind schon als Linien darin.
  }
  put(0, 'ENDSEC');
  put(0, 'EOF');
  return `${lines.join('\r\n')}\r\n`;
}

const numberText = (value: number): string => {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

/** Nur ASCII, alles andere in der Schreibweise, die CAD-Programme dafür kennen. */
const encodeText = (text: string): string =>
  [...text.replace(/[\r\n]+/g, ' ')]
    .map((char) =>
      char >= ' ' && char <= '~'
        ? char
        : [...Array(char.length).keys()]
            .map((i) => `\\U+${char.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')}`)
            .join(''),
    )
    .join('');
