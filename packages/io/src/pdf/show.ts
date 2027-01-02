import type { Shape, Show } from '@interior-studio/core';
import { textShape } from './layout';
import type { PdfImage, PdfPage } from './pdf';
import { UNIT_LABELS, wrapText } from './quote';

const [WIDTH, HEIGHT, MARGIN] = [297, 167, 14];
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

/** Eine Präsentation als PDF im Seitenverhältnis eines Bildschirms. */
export function showPages(
  show: Show,
  imageOf: (sha256: string) => Pick<PdfImage, 'jpeg' | 'pixels'> | undefined,
): PdfPage[] {
  const pages: { shapes: Shape[]; images: PdfImage[] }[] = [];
  let y = 0;
  const open = () => {
    const page = { shapes: [] as Shape[], images: [] as PdfImage[] };
    pages.push(page);
    y = HEIGHT - MARGIN - 4;
    return page;
  };
  let page = open();
  const write = (text: string, size: number, bold = false, width = WIDTH - 2 * MARGIN) => {
    if (text === '') return;
    for (const line of wrapText(text, width, size, bold)) {
      if (y < MARGIN + 8) page = open();
      if (line !== '') page.shapes.push(textShape(line, [MARGIN, y], { size, bold }));
      y -= size * 1.9;
    }
  };

  y = HEIGHT * 0.62;
  write(show.title, 7, true);
  y -= 4;
  write(show.intro, 3);

  for (const { kind, title, text, image, products } of show.pages) {
    page = open();
    write(title, 4.4, true);
    y -= title === '' ? 0 : 3;
    const picture = image && imageOf(image.sha256);
    if (kind === 'image' && picture) {
      const lines = text === '' ? 0 : wrapText(text, WIDTH - 2 * MARGIN, 2.6).length;
      // Ein langer Text bekommt eine eigene Seite, damit das Bild groß bleibt.
      const below = lines <= 6 ? lines * 2.6 * 1.9 + (lines > 0 ? 4 : 0) : 0;
      const room = [WIDTH - 2 * MARGIN, y - MARGIN - 6 - below] as const;
      const scale = Math.min(room[0] / picture.pixels[0], room[1] / picture.pixels[1]);
      const [width, height] = [picture.pixels[0] * scale, picture.pixels[1] * scale];
      page.images.push({ ...picture, x: (WIDTH - width) / 2, y: y - height, width, height });
      y -= height + 6;
      if (lines > 6) page = open();
    }
    write(text, 2.6);
    for (const product of products ?? []) {
      y -= 1.5;
      const amount = `${number.format(product.quantity)} ${UNIT_LABELS[product.unit]}`;
      const top = y;
      const before = page;
      write(product.name, 2.6, true, 200);
      (before === page ? page : before).shapes.push(
        textShape(amount, [WIDTH - MARGIN, top], { size: 2.6, end: true }),
      );
      write(product.detail, 2.1, false, 200);
    }
  }
  const { sender } = show;
  const about = sender
    ? [
        sender.name,
        sender.street,
        `${sender.zip} ${sender.city}`.trim(),
        sender.email,
        sender.phone,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  return pages.map(({ shapes, images }, index) => ({
    width: WIDTH,
    height: HEIGHT,
    fits: true,
    images,
    shapes: [
      ...shapes,
      textShape(about, [MARGIN, 8], { size: 1.7 }),
      textShape(`${index + 1} / ${pages.length}`, [WIDTH - MARGIN, 8], { size: 1.7, end: true }),
    ],
  }));
}
