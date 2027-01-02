import type { ProjectDocument } from '../document/schema';
import type { Vec2 } from '../space/vec';
import { boundsOf, drawPlan, type Shape } from './drawing';

export const SCALES = [20, 50, 100] as const;
export type Scale = (typeof SCALES)[number];
/** Breite und Höhe im Hochformat, Millimeter. */
export const PAPERS = { A4: [210, 297], A3: [297, 420] } as const;
export type Paper = keyof typeof PAPERS;

export interface SheetOptions {
  levelId: string;
  scale: Scale;
  paper: Paper;
  landscape: boolean;
  /** Schon fertig geschrieben, etwa „2. Januar 2027“. */
  date: string;
  /** Name für den Plankopf. Ohne ihn steht kein Kunde auf dem Plan. */
  client?: string | undefined;
}
export interface Sheet {
  /** Papiermaße in Millimetern, Ursprung unten links. */
  width: number;
  height: number;
  shapes: Shape[];
  /** Falsch, wenn der Grundriss in diesem Maßstab über den Rand ragt. */
  fits: boolean;
}

const MARGIN = 10;
const HEADER = 22;
/** Platz für Beschriftung, deren Breite hier niemand misst. */
const AIR = 4;

/** Setzt den Plan maßstäblich auf ein Blatt mit Rahmen, Plankopf und Maßstabsbalken. */
export function planSheet(document: ProjectDocument, options: SheetOptions): Sheet {
  const { levelId, scale, paper, landscape } = options;
  const [short, long] = PAPERS[paper];
  const [width, height] = landscape ? [long, short] : [short, long];
  const plan = drawPlan(document, levelId, scale);
  const bounds = boundsOf(plan);
  const [left, bottom] = [MARGIN, MARGIN + HEADER];
  const space: Vec2 = [width - 2 * MARGIN, height - 2 * MARGIN - HEADER];
  const min = bounds?.min ?? [0, 0];
  const max = bounds?.max ?? [0, 0];
  const size: Vec2 = [(max[0] - min[0]) / scale, (max[1] - min[1]) / scale];
  const origin: Vec2 = [
    left + (space[0] - size[0]) / 2 - min[0] / scale,
    bottom + (space[1] - size[1]) / 2 - min[1] / scale,
  ];
  const onPaper = ([x, y]: Vec2): Vec2 => [x / scale + origin[0], y / scale + origin[1]];
  return {
    width,
    height,
    fits: size[0] + 2 * AIR <= space[0] && size[1] + 2 * AIR <= space[1],
    shapes: [
      ...plan.map((shape) => moved(shape, onPaper, scale)),
      ...frame(document, options, width, height),
    ],
  };
}

function moved(shape: Shape, move: (point: Vec2) => Vec2, scale: number): Shape {
  switch (shape.kind) {
    case 'fill':
      return { ...shape, polygon: shape.polygon.map(move) };
    case 'line':
      return { ...shape, from: move(shape.from), to: move(shape.to) };
    case 'arc':
      return { ...shape, center: move(shape.center), radius: shape.radius / scale };
    case 'text':
      return { ...shape, at: move(shape.at) };
  }
}

function frame(
  document: ProjectDocument,
  { levelId, scale, date, client }: SheetOptions,
  width: number,
  height: number,
): Shape[] {
  const project = document.entities.projects[document.projectId];
  const level = document.entities.levels[levelId];
  const [left, right, bottom, top] = [MARGIN, width - MARGIN, MARGIN, height - MARGIN];
  const line = (from: Vec2, to: Vec2, pen: 'cut' | 'thin' = 'thin'): Shape => ({
    kind: 'line',
    layer: 'sheet',
    from,
    to,
    pen,
  });
  const text = (at: Vec2, content: string, size: number, bold = false): Shape => ({
    kind: 'text',
    layer: 'sheet',
    at,
    text: content,
    size,
    angle: 0,
    align: 'left',
    ...(bold && { bold }),
  });
  const rule = bottom + HEADER;
  const split = right - 62;
  const shapes: Shape[] = [
    line([left, bottom], [right, bottom], 'cut'),
    line([right, bottom], [right, top], 'cut'),
    line([right, top], [left, top], 'cut'),
    line([left, top], [left, bottom], 'cut'),
    line([left, rule], [right, rule]),
    line([split, bottom], [split, rule]),
    text([left + 3, rule - 6], `${project?.number ?? ''}  ${project?.title ?? ''}`, 3.5, true),
    text([left + 3, rule - 12], `Grundriss ${level?.name ?? ''}`, 2.5),
    text([split + 3, rule - 6], `M 1:${scale}`, 3.5, true),
    text([right - 32, rule - 6], date, 2.5),
  ];
  if (client) shapes.push(text([left + 3, rule - 18], client, 2.5));

  // Maßstabsbalken: Wer den Ausdruck nachmisst, sieht sofort, ob der Drucker verkleinert hat.
  const meters = { 20: 1, 50: 2, 100: 4 }[scale];
  const step = (meters * 1000) / scale / 4;
  const [x, y] = [split + 3, bottom + 6];
  for (let i = 0; i < 4; i++) {
    const [a, b] = [x + i * step, x + (i + 1) * step];
    const box: Vec2[] = [
      [a, y],
      [b, y],
      [b, y + 1.5],
      [a, y + 1.5],
    ];
    if (i % 2 === 0) shapes.push({ kind: 'fill', layer: 'sheet', polygon: box });
    box.forEach((corner, k) => shapes.push(line(corner, box[(k + 1) % 4]!)));
  }
  shapes.push(
    text([x, y - 2.5], '0', 1.8),
    text([x + 4 * step + 1.5, y + 0.75], `${meters} m`, 1.8),
  );
  return shapes;
}
