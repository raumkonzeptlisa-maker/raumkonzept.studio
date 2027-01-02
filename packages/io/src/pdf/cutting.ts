import type { CuttingGroup, Shape, Sheet } from '@interior-studio/core';
import { shorten, textShape } from './layout';

const [WIDTH, HEIGHT, MARGIN] = [297, 210, 12];
const mm = (value: number) => String(Math.round(value * 10) / 10).replace('.', ',');

/** Kanten als Text, zum Beispiel „2 lang, 1 kurz“. */
export const describeEdges = (edges: { long: number; short: number } | undefined): string =>
  [edges?.long ? `${edges.long} lang` : '', edges?.short ? `${edges.short} kurz` : '']
    .filter(Boolean)
    .join(', ');

/** Zuschnittliste und danach jede Platte als eigenes Blatt. `nameOf` nennt das Material. */
export function cuttingSheets(
  groups: readonly CuttingGroup[],
  project: string,
  nameOf: (group: CuttingGroup) => string,
): Sheet[] {
  const pages: Shape[][] = [];
  const open = (title: string, fact: string) => {
    const shapes: Shape[] = [
      textShape(shorten(title, 190, 3.4, true), [MARGIN, HEIGHT - 14], { size: 3.4, bold: true }),
      textShape(fact, [WIDTH - MARGIN, HEIGHT - 14], { size: 2.4, end: true }),
    ];
    pages.push(shapes);
    return shapes;
  };
  const columns = [
    { label: 'Nr.', x: MARGIN },
    { label: 'Möbel', x: 26, width: 62 },
    { label: 'Teil', x: 90, width: 56 },
    { label: 'Anzahl', x: 164, end: true },
    { label: 'Zuschnitt mm', x: 200, end: true },
    { label: 'Fertig mm', x: 236, end: true },
    { label: 'Kanten', x: 242, width: 42 },
  ] as const;
  for (const group of groups) {
    const title = `${nameOf(group)}, ${mm(group.thickness)} mm`;
    const row = (shapes: Shape[], y: number, cells: readonly string[], bold = false) =>
      columns.forEach((column, index) => {
        const text = cells[index]!;
        const shown = 'width' in column ? shorten(text, column.width, 2.2, bold) : text;
        shapes.push(textShape(shown, [column.x, y], { size: 2.2, bold, end: 'end' in column }));
      });
    let y = 0;
    let shapes: Shape[] = [];
    const head = () => {
      shapes = open(`Zuschnittliste ${title}`, `Kantenmaterial ${mm(group.edging)} m`);
      y = HEIGHT - 24;
      row(
        shapes,
        y,
        columns.map(({ label }) => label),
        true,
      );
      shapes.push({
        kind: 'line',
        layer: 'sheet',
        pen: 'thin',
        from: [MARGIN, y - 2.6],
        to: [WIDTH - MARGIN, y - 2.6],
      });
      y -= 7;
    };
    head();
    for (const part of group.parts) {
      if (y < 18) head();
      const large = group.tooLarge.includes(part.position) ? ' (passt auf keine Platte)' : '';
      row(shapes, y, [
        String(part.position),
        part.furniture,
        part.label + large,
        String(part.count),
        part.cut.map(mm).join(' × '),
        part.finished.map(mm).join(' × '),
        describeEdges(part.edges) || 'keine',
      ]);
      y -= 5;
    }
    group.plans.forEach((plan, index) => {
      const { length, width } = group.board;
      const drawing = open(
        title,
        `Platte ${index + 1} von ${group.plans.length}, ${mm(length)} × ${mm(width)} mm`,
      );
      const scale = Math.min((WIDTH - 2 * MARGIN) / length, (HEIGHT - 44) / width);
      const at = (px: number, py: number): [number, number] => [
        (WIDTH - length * scale) / 2 + px * scale,
        18 + py * scale,
      ];
      const box = (px: number, py: number, l: number, w: number, pen: 'thin' | 'edge') => {
        const corners = [at(px, py), at(px + l, py), at(px + l, py + w), at(px, py + w)];
        corners.forEach((from, side) =>
          drawing.push({ kind: 'line', layer: 'sheet', pen, from, to: corners[(side + 1) % 4]! }),
        );
      };
      box(0, 0, length, width, 'edge');
      for (const part of plan.parts) {
        box(part.x, part.y, part.length, part.width, 'thin');
        const [room, tall] = [part.length * scale, part.width * scale];
        const label = `${part.position}: ${mm(part.length)} × ${mm(part.width)}`;
        const upright = room < tall && room < 24;
        const size = Math.min(2.4, (upright ? room : tall) * 0.6);
        if (size < 0.9) continue;
        drawing.push({
          kind: 'text',
          layer: 'sheet',
          text: shorten(label, (upright ? tall : room) - 2, size),
          at: at(part.x + part.length / 2, part.y + part.width / 2),
          size,
          angle: upright ? 90 : 0,
        });
      }
    });
  }
  return pages.map((shapes, index) => {
    shapes.push(
      textShape(shorten(project, 200, 1.9), [MARGIN, 9], { size: 1.9 }),
      textShape(`Seite ${index + 1} von ${pages.length}`, [WIDTH - MARGIN, 9], {
        size: 1.9,
        end: true,
      }),
    );
    return { width: WIDTH, height: HEIGHT, fits: true, shapes };
  });
}
