import {
  getDocument,
  GlobalWorkerOptions,
  PasswordException,
  type PDFDocumentProxy,
} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Hilfsdateien der PDF-Bibliothek: Schriften, die nicht eingebettet sind, und Bildformate. */
const HELPERS = import.meta.glob<string>(
  [
    '../../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}',
    '../../../node_modules/pdfjs-dist/wasm/{jbig2,openjpeg,qcms_bg}.wasm',
  ],
  { query: '?url', import: 'default' },
);
const helpers = new Map(
  Object.entries(HELPERS).map(([path, load]) => [path.slice(path.lastIndexOf('/') + 1), load]),
);
class Helpers {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = await helpers.get(filename)?.();
    if (url === undefined) throw new Error(`${filename} gehört nicht zur App.`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(filename);
    return new Uint8Array(await response.arrayBuffer());
  }
}

/** Millimeter je Punkt im PDF. */
const POINT = 25.4 / 72;
/** 200 Bildpunkte je Zoll, bei sehr großen Blättern weniger. */
const DENSITY = 200 / 72;
const MAX_PIXELS = 30_000_000;

export class PdfError extends Error {
  override name = 'PdfError';
  constructor(readonly code: 'password' | 'damaged') {
    super(code);
  }
}

/** Skripte in der Datei laufen nicht, und nachgeladen wird nichts aus dem Netz. */
export async function openPdf(file: Blob): Promise<PDFDocumentProxy> {
  try {
    return await getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      BinaryDataFactory: Helpers,
      useWorkerFetch: false,
      enableXfa: false,
      stopAtErrors: false,
    }).promise;
  } catch (error) {
    throw new PdfError(error instanceof PasswordException ? 'password' : 'damaged');
  }
}

/** Eine Seite als Bild. `mm` ist die Größe eines Bildpunkts auf dem Papier. */
export async function renderPage(
  pdf: PDFDocumentProxy,
  number: number,
): Promise<{ content: Blob; width: number; height: number; mm: number }> {
  const page = await pdf.getPage(number);
  const paper = page.getViewport({ scale: 1 });
  const scale = Math.min(DENSITY, Math.sqrt(MAX_PIXELS / (paper.width * paper.height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    await page.render({ canvas, viewport }).promise;
  } catch {
    throw new PdfError('damaged');
  }
  const content = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!content) throw new PdfError('damaged');
  return { content, width: canvas.width, height: canvas.height, mm: (POINT * 1) / scale };
}
