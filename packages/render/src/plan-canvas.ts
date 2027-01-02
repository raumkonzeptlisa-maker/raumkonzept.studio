import { PENS, type Shape, type Vec2 } from '@interior-studio/core';

/** Ausschnitt des Plans: Der Punkt `center` liegt in der Mitte der Zeichenfläche. */
export interface View {
  center: Vec2;
  /** Bildschirmpunkte je Millimeter im Plan. */
  zoom: number;
  width: number;
  height: number;
}

export const toScreen = ({ center, zoom, width, height }: View, [x, y]: Vec2): Vec2 => [
  width / 2 + (x - center[0]) * zoom,
  height / 2 - (y - center[1]) * zoom,
];
export const toWorld = ({ center, zoom, width, height }: View, [x, y]: Vec2): Vec2 => [
  center[0] + (x - width / 2) / zoom,
  center[1] - (y - height / 2) / zoom,
];

export interface PlanColors {
  ink: string;
  wall: string;
  selected: string;
  font: string;
}

/**
 * Zeichnet Formen auf eine Zeichenfläche. `paper` sagt, wie viele Bildschirmpunkte ein Millimeter
 * Papier hat, und gilt für Striche und Schrift.
 */
export function paint(
  context: CanvasRenderingContext2D,
  shapes: readonly Shape[],
  view: View,
  paper: number,
  colors: PlanColors,
  selected: ReadonlySet<string> = new Set(),
): void {
  const at = (point: Vec2) => toScreen(view, point);
  const colorOf = (shape: Shape, normal: string) =>
    shape.id !== undefined && selected.has(shape.id) ? colors.selected : normal;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  const trace = (polygon: readonly Vec2[]) => {
    context.beginPath();
    polygon.forEach((point, i) => {
      const [x, y] = at(point);
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
  };
  for (const shape of shapes) {
    if (shape.kind !== 'fill') continue;
    context.fillStyle = colorOf(shape, shape.layer === 'sheet' ? colors.ink : colors.wall);
    context.strokeStyle = context.fillStyle;
    context.lineWidth = 0.5;
    trace(shape.polygon);
    context.closePath();
    context.fill();
    context.stroke();
  }
  for (const shape of shapes) {
    if (shape.kind === 'fill') continue;
    const color = colorOf(shape, colors.ink);
    if (shape.kind === 'text') {
      // Großbuchstaben sind rund 72 % der Schriftgröße hoch.
      const size = (shape.size * paper) / 0.718;
      if (size < 5) continue;
      const [x, y] = at(shape.at);
      context.save();
      context.translate(x, y);
      context.rotate((-shape.angle * Math.PI) / 180);
      context.font = `${shape.bold ? '600 ' : ''}${size}px ${colors.font}`;
      context.textAlign = shape.align ?? 'center';
      context.textBaseline = 'alphabetic';
      context.fillStyle = color;
      context.fillText(shape.text, 0, (shape.size * paper) / 2);
      context.restore();
      continue;
    }
    context.strokeStyle = color;
    context.lineWidth = Math.max(0.75, PENS[shape.pen] * paper);
    context.setLineDash(shape.kind === 'line' && shape.dashed ? [1.4 * paper, paper] : []);
    if (shape.kind === 'line') trace([shape.from, shape.to]);
    else {
      const [x, y] = at(shape.center);
      const turn = (degrees: number) => (-degrees * Math.PI) / 180;
      context.beginPath();
      context.arc(x, y, shape.radius * view.zoom, turn(shape.from), turn(shape.to), true);
    }
    context.stroke();
  }
  context.setLineDash([]);
}
