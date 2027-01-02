import type { Shape } from '@interior-studio/core';
import { encodeText } from './win-ansi';

/** Breite in Millimetern. `size` ist die Höhe der Großbuchstaben. */
export const widthOf = (text: string, size: number, bold: boolean) =>
  (encodeText(text, bold).width * size) / 0.718;

/** Kürzt mit Auslassungspunkten, bis der Text in die Breite passt. */
export function shorten(text: string, width: number, size: number, bold = false): string {
  if (widthOf(text, size, bold) <= width) return text;
  let length = text.length;
  while (length > 0 && widthOf(`${text.slice(0, length)}…`, size, bold) > width) length -= 1;
  return length > 0 ? `${text.slice(0, length).trimEnd()}…` : '';
}

export const textShape = (
  text: string,
  at: [number, number],
  { size, bold = false, end = false }: { size: number; bold?: boolean; end?: boolean },
): Shape => ({
  kind: 'text',
  layer: 'sheet',
  text,
  at: end ? [at[0] - widthOf(text, size, bold), at[1]] : at,
  size,
  angle: 0,
  align: 'left',
  ...(bold && { bold }),
});
