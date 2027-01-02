import { underlayToPlan, type UnderlayPlace, type Vec2 } from '@interior-studio/core';
import { toScreen, type View } from './plan-canvas';

/** Linien und Texte in den Maßen der Vorlage, schon ohne ausgeblendete Ebenen. */
export interface UnderlayLines {
  lines: readonly (readonly Vec2[])[];
  texts: readonly { at: Vec2; height: number; angle: number; text: string }[];
}
export interface PaintedUnderlay {
  place: UnderlayPlace;
  opacity: number;
  content: UnderlayLines | { image: CanvasImageSource; width: number; height: number };
}

const paths = new WeakMap<UnderlayLines, { origin: string; path: Path2D }>();

/** Zeichenflächen rechnen nur mit sieben Stellen. Darum zählt der Linienzug ab dem Bezugspunkt. */
function pathOf(content: UnderlayLines, origin: Vec2): Path2D {
  const key = origin.join();
  const known = paths.get(content);
  if (known?.origin === key) return known.path;
  const path = new Path2D();
  for (const line of content.lines)
    line.forEach(([x, y], i) => {
      if (i === 0) path.moveTo(x - origin[0], y - origin[1]);
      else path.lineTo(x - origin[0], y - origin[1]);
    });
  paths.set(content, { origin: key, path });
  return path;
}

export function paintUnderlays(
  context: CanvasRenderingContext2D,
  underlays: readonly PaintedUnderlay[],
  view: View,
  colors: { ink: string; font: string },
): void {
  for (const { place, opacity, content } of underlays) {
    const { position, rotation, scale, origin = [0, 0] as Vec2 } = place;
    const [x, y] = toScreen(view, position);
    const size = scale * view.zoom;
    context.save();
    context.globalAlpha = opacity;
    context.save();
    context.translate(x, y);
    context.rotate((-rotation * Math.PI) / 180);
    if ('image' in content) {
      context.scale(size, size);
      context.drawImage(content.image, -origin[0], origin[1] - content.height);
      context.restore();
    } else {
      context.scale(size, -size);
      context.strokeStyle = colors.ink;
      context.lineWidth = 1 / size;
      context.lineJoin = 'round';
      context.stroke(pathOf(content, origin));
      context.restore();
      context.fillStyle = colors.ink;
      context.textAlign = 'left';
      context.textBaseline = 'alphabetic';
      for (const { at, height, angle, text } of content.texts) {
        const pixels = (height * size) / 0.718;
        if (pixels < 5) continue;
        const [left, top] = toScreen(view, underlayToPlan(place, at));
        if (left < -2000 || top < -200 || left > view.width + 200 || top > view.height + 200)
          continue;
        context.save();
        context.translate(left, top);
        context.rotate((-(angle + rotation) * Math.PI) / 180);
        context.font = `${pixels}px ${colors.font}`;
        context.fillText(text, 0, 0);
        context.restore();
      }
    }
    context.restore();
  }
}
