import type { Board } from '@interior-studio/core';
import { BOARD_HEIGHT } from './board-state';

const WIDTH = 2560;
/** Schrifthöhe als Anteil der Höhe des Textfelds, auf dem Bildschirm und im Bild gleich. */
export const TEXT_SHARE = 0.5;
export const FONT = 'system-ui, sans-serif';

/** Ausschnitt, der ein Feld füllt, ohne das Bild zu verzerren, wie `object-fit: cover`. */
export function coverOf(
  [width, height]: [number, number],
  [boxWidth, boxHeight]: [number, number],
): [x: number, y: number, width: number, height: number] {
  const scale = Math.max(boxWidth / width, boxHeight / height);
  const [w, h] = [boxWidth / scale, boxHeight / scale];
  return [(width - w) / 2, (height - h) / 2, w, h];
}

/** Zeichnet ein Moodboard. */
export async function paintBoard(
  { background, items }: Board,
  read: (sha256: string) => Promise<Blob | undefined>,
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = Math.round(WIDTH * BOARD_HEIGHT);
  const context = canvas.getContext('2d')!;
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const item of items) {
    const [x, y, width, height] = [item.x, item.y, item.width, item.height].map(
      (value) => value * WIDTH,
    ) as [number, number, number, number];
    if (item.kind === 'color') {
      context.fillStyle = item.color ?? '#cccccc';
      context.fillRect(x, y, width, height);
    } else if (item.kind === 'image' && item.sha256) {
      const content = await read(item.sha256);
      const bitmap = content && (await createImageBitmap(content).catch(() => undefined));
      if (!bitmap) continue;
      const source = coverOf([bitmap.width, bitmap.height], [width, height]);
      context.drawImage(bitmap, ...source, x, y, width, height);
      bitmap.close();
    } else if (item.kind === 'text') {
      context.save();
      context.beginPath();
      context.rect(x, y, width, height);
      context.clip();
      context.fillStyle = item.color ?? '#1f1d1a';
      context.textBaseline = 'middle';
      context.font = `${height * TEXT_SHARE}px ${FONT}`;
      context.fillText(item.text ?? '', x, y + height / 2);
      context.restore();
    }
  }
  return canvas;
}

/** Ein Moodboard als PNG. */
export async function drawBoard(...args: Parameters<typeof paintBoard>): Promise<Blob> {
  const canvas = await paintBoard(...args);
  const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!image) throw new Error('Das Bild ließ sich nicht erzeugen.');
  return image;
}
