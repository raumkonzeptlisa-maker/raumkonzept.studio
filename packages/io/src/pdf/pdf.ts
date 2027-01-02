import { PENS, type Shape, type Sheet } from '@interior-studio/core';
import { strToU8, zlibSync } from 'fflate';
import { encodeText } from './win-ansi';

const POINTS = 72 / 25.4;
/** So viele Stellen hinter dem Komma ergeben eine Genauigkeit weit unter einem Mikrometer. */
const fixed = (value: number): string => {
  const text = value.toFixed(4).replace(/\.?0+$/, '');
  return text === '-0' ? '0' : text;
};
const FILL = { walls: 0.35, sheet: 0 } as Record<string, number>;

export interface PdfResult {
  bytes: Uint8Array<ArrayBuffer>;
  /** Zeichen, die das PDF nicht darstellen kann und vereinfacht zeigt. */
  replaced: string[];
}

/** Ein JPEG in Millimetern von links unten. */
export interface PdfImage {
  jpeg: Uint8Array;
  /** Bildpunkte. */
  pixels: [number, number];
  x: number;
  y: number;
  width: number;
  height: number;
}
export type PdfPage = Sheet & { images?: readonly PdfImage[] };

/**
 * Schreibt Blätter als Vektor-PDF (1.4) mit den eingebauten Schriften. Millimeter werden genau
 * umgerechnet, ein Ausdruck in Originalgröße ist deshalb maßstäblich.
 */
export function writePdf(sheets: readonly PdfPage[], info: { title: string; at: Date }): PdfResult {
  const replaced = new Set<string>();
  const objects: (string | Uint8Array)[] = [];
  const reserve = () => objects.push('');
  const put = (id: number, body: string | Uint8Array) => (objects[id - 1] = body);

  const [catalog, pages, regular, bold, about] = [
    reserve(),
    reserve(),
    reserve(),
    reserve(),
    reserve(),
  ];
  const kids = sheets.map((sheet) => {
    const [page, stream] = [reserve(), reserve()];
    const images = (sheet.images ?? []).map((image, index) => {
      const id = reserve();
      const [width, height] = image.pixels;
      put(
        id,
        joined(
          strToU8(
            `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>\nstream\n`,
          ),
          image.jpeg,
          strToU8('\nendstream'),
        ),
      );
      const box = [image.width, 0, 0, image.height, image.x, image.y].map((v) => fixed(v * POINTS));
      return { entry: `/I${index} ${id} 0 R`, draw: `q ${box.join(' ')} cm /I${index} Do Q` };
    });
    const drawing = [...images.map(({ draw }) => draw), contentOf(sheet, replaced)].join('\n');
    const content = zlibSync(strToU8(drawing, true));
    put(
      stream,
      joined(
        strToU8(`<< /Length ${content.length} /Filter /FlateDecode >>\nstream\n`),
        content,
        strToU8('\nendstream'),
      ),
    );
    put(
      page,
      `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${fixed(sheet.width * POINTS)} ${fixed(sheet.height * POINTS)}] /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >>${images.length > 0 ? ` /XObject << ${images.map(({ entry }) => entry).join(' ')} >>` : ''} >> /Contents ${stream} 0 R >>`,
    );
    return page;
  });
  const font = (name: string) =>
    `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  put(
    catalog,
    `<< /Type /Catalog /Pages ${pages} 0 R /Lang (de-DE) /ViewerPreferences << /PrintScaling /None /DisplayDocTitle true >> >>`,
  );
  put(
    pages,
    `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`,
  );
  put(regular, font('Helvetica'));
  put(bold, font('Helvetica-Bold'));
  put(
    about,
    `<< /Title ${unicode(info.title)} /Producer (INTERIOR STUDIO) /CreationDate (D:${info.at.toISOString().replace(/\D/g, '').slice(0, 14)}Z) >>`,
  );

  const parts: Uint8Array[] = [];
  let size = 0;
  const write = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? strToU8(part, true) : part;
    parts.push(bytes);
    size += bytes.length;
  };
  // Die vier hohen Bytes sagen Programmen, dass die Datei kein reiner Text ist.
  write('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const offsets = objects.map((body, index) => {
    const offset = size;
    write(`${index + 1} 0 obj\n`);
    write(body);
    write('\nendobj\n');
    return offset;
  });
  const table = size;
  write(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) write(`${String(offset).padStart(10, '0')} 00000 n \n`);
  write(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${about} 0 R >>\nstartxref\n${table}\n%%EOF\n`,
  );
  return { bytes: joined(...parts), replaced: [...replaced] };
}

function joined(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}

const unicode = (text: string): string =>
  `<FEFF${[...Array(text.length).keys()]
    .map((i) => text.charCodeAt(i).toString(16).padStart(4, '0'))
    .join('')
    .toUpperCase()}>`;

function contentOf(sheet: Sheet, replaced: Set<string>): string {
  const at = ([x, y]: [number, number]) => `${fixed(x * POINTS)} ${fixed(y * POINTS)}`;
  const lines = ['1 J 1 j'];
  // Flächen zuerst, damit kein Strich unter einer Nachbarfläche verschwindet.
  const order = [...sheet.shapes].sort(
    (a, b) => Number(b.kind === 'fill') - Number(a.kind === 'fill'),
  );
  for (const shape of order) {
    if (shape.kind === 'fill') {
      const [first, ...rest] = shape.polygon;
      if (!first) continue;
      // Ein hauchdünner Rand in derselben Farbe schließt Nahtstellen zwischen Wänden.
      const gray = FILL[shape.layer] ?? 0.5;
      lines.push(
        `${gray} g ${gray} G 0.05 w ${at(first)} m ${rest.map((point) => `${at(point)} l`).join(' ')} b`,
      );
    } else if (shape.kind === 'text') {
      lines.push(textOf(shape, at, replaced));
    } else {
      const dash = shape.kind === 'line' && shape.dashed ? '[4 3] 0 d' : '[] 0 d';
      lines.push(`0 G ${fixed(PENS[shape.pen] * POINTS)} w ${dash}`);
      if (shape.kind === 'line') lines.push(`${at(shape.from)} m ${at(shape.to)} l S`);
      else lines.push(arcOf(shape, at));
    }
  }
  return lines.join('\n');
}

function textOf(
  shape: Extract<Shape, { kind: 'text' }>,
  at: (point: [number, number]) => string,
  replaced: Set<string>,
): string {
  const { bytes, width, replaced: missing } = encodeText(shape.text, shape.bold ?? false);
  for (const char of missing) replaced.add(char);
  // Großbuchstaben füllen 71,8 % der Schriftgröße, und `size` meint deren Höhe.
  const size = shape.size / 0.718;
  const angle = (shape.angle * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const [back, down] = [shape.align === 'left' ? 0 : (width * size) / 2, shape.size / 2];
  const start: [number, number] = [
    shape.at[0] - back * c + down * s,
    shape.at[1] - back * s - down * c,
  ];
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `BT 0 g /${shape.bold ? 'F2' : 'F1'} ${fixed(size * POINTS)} Tf ${fixed(c)} ${fixed(s)} ${fixed(-s)} ${fixed(c)} ${at(start)} Tm <${hex}> Tj ET`;
}

/** Kreisbogen aus Bézierkurven von je höchstens 45 Grad, Abweichung unter einem Millionstel. */
function arcOf(
  { center, radius, from, to }: Extract<Shape, { kind: 'arc' }>,
  at: (point: [number, number]) => string,
): string {
  const sweep = (((to - from) % 360) + 360) % 360 || 360;
  const count = Math.ceil(sweep / 45);
  const step = (sweep / count) * (Math.PI / 180);
  const pull = (4 / 3) * Math.tan(step / 4);
  const point = (angle: number, out = 0): [number, number] => [
    center[0] + radius * (Math.cos(angle) - out * Math.sin(angle)),
    center[1] + radius * (Math.sin(angle) + out * Math.cos(angle)),
  ];
  const begin = (from * Math.PI) / 180;
  const curves = Array.from({ length: count }, (_, i) => {
    const [a, b] = [begin + i * step, begin + (i + 1) * step];
    return `${at(point(a, pull))} ${at(point(b, -pull))} ${at(point(b))} c`;
  });
  return `${at(point(begin))} m ${curves.join(' ')} S`;
}
