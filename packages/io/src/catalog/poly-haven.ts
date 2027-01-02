import { z } from 'zod';

/** Die drei Adressen von Poly Haven. Genau diese lässt auch die Inhaltssperre zu. */
const LIST = 'https://api.polyhaven.com';
const IMAGES = 'https://cdn.polyhaven.com';
const FILES = 'https://dl.polyhaven.org';
export const CATALOG_HOSTS = [LIST, IMAGES, FILES] as const;

/** Warum die Sammlung nicht hilft. Die Texte dazu stehen in der App. */
export class CatalogError extends Error {
  override name = 'CatalogError';
  constructor(readonly code: 'unreachable' | 'unavailable' | 'unexpected' | 'too-large') {
    super(code);
  }
}

/** Ein Modell aus der Sammlung, mit den englischen Angaben von dort. */
export interface CatalogModel {
  id: string;
  name: string;
  /** Pfad aus Ober- und Unterkategorie, zum Beispiel `Furniture/Tables/Coffee Tables`. */
  category: string;
  tags: string[];
  authors: string[];
  /** Breite, Tiefe und Höhe in Millimetern, wie die Sammlung sie nennt. */
  size: [number, number, number];
}

const TIMEOUT = 60_000;
const LIST_LIMIT = 10 * 2 ** 20;
const FILE_LIMIT = 30 * 2 ** 20;
const MODEL_LIMIT = 40 * 2 ** 20;
const COUNT_LIMIT = 60;

const ID = /^[\w-]{1,100}$/;
const side = z.number().positive().max(100_000);
const assetSchema = z.object({
  name: z.string().trim().min(1).max(150),
  category: z.string().min(1).max(200),
  tags: z.array(z.string().max(100)).max(200),
  authors: z.record(z.string().max(100), z.unknown()),
  dimensions: z.tuple([side, side, side]),
});
const fileSchema = z.object({ url: z.string().max(500), size: z.int().positive() });
const filesSchema = z.object({
  gltf: z.object({
    '1k': z.object({ gltf: fileSchema.extend({ include: z.record(z.string(), fileSchema) }) }),
  }),
});

/** Alle Modelle der Sammlung. Einzelne unlesbare Einträge fallen weg, eine fremde Form nicht. */
export async function loadCatalog(): Promise<CatalogModel[]> {
  const list = z
    .record(z.string(), z.unknown())
    .safeParse(asJson(await get(`${LIST}/assets?type=models`, LIST_LIMIT)));
  if (!list.success) throw new CatalogError('unexpected');
  const models = Object.entries(list.data).flatMap(([id, value]) => {
    const asset = assetSchema.safeParse(value);
    if (!ID.test(id) || !asset.success) return [];
    const { authors, dimensions, ...rest } = asset.data;
    return [{ id, ...rest, authors: Object.keys(authors), size: dimensions }];
  });
  if (models.length === 0) throw new CatalogError('unexpected');
  return models;
}

/**
 * Lädt ein Modell in der kleinsten Auflösung: die glTF-Datei und alles, was dazugehört. Angenommen
 * wird nur, was von der Dateiadresse der Sammlung kommt und so groß ist wie angekündigt.
 */
export async function loadModelFiles(
  id: string,
  onProgress: (share: number) => void = () => undefined,
): Promise<File[]> {
  if (!ID.test(id)) throw new CatalogError('unexpected');
  const answer = filesSchema.safeParse(asJson(await get(`${LIST}/files/${id}`, LIST_LIMIT)));
  if (!answer.success) throw new CatalogError('unexpected');
  const { include, ...main } = answer.data.gltf['1k'].gltf;
  const wanted = [
    { ...main, name: `${id}.gltf` },
    ...Object.entries(include).map(([path, file]) => ({
      ...file,
      name: path.split('/').at(-1)!,
    })),
  ];
  const names = new Set(wanted.map(({ name }) => name.toLowerCase()));
  const known = wanted.every(({ name, url }, index) => {
    const ending = index === 0 ? /\.gltf$/i : /\.(bin|jpe?g|png)$/i;
    return /^[\w.-]{1,150}$/.test(name) && ending.test(name) && isModelFile(url);
  });
  if (!known || names.size !== wanted.length || wanted.length > COUNT_LIMIT)
    throw new CatalogError('unexpected');
  const total = wanted.reduce((sum, { size }) => sum + size, 0);
  if (total > MODEL_LIMIT || wanted.some(({ size }) => size > FILE_LIMIT))
    throw new CatalogError('too-large');

  let loaded = 0;
  return Promise.all(
    wanted.map(async ({ name, url, size }) => {
      const bytes = await get(url, size, (count) => onProgress((loaded += count) / total));
      if (bytes.byteLength !== size) throw new CatalogError('unexpected');
      return new File([bytes], name);
    }),
  );
}

/** Adresse eines Vorschaubilds, quadratisch mit dieser Seitenlänge in Bildpunkten. */
export const previewUrl = (id: string, side: number): string =>
  `${IMAGES}/asset_img/thumbs/${id}.png?width=${side}&height=${side}&format=webp`;

/** Das Vorschaubild als Datei, für den Artikel in der eigenen Bibliothek. */
export async function loadPreview(id: string): Promise<File> {
  if (!ID.test(id)) throw new CatalogError('unexpected');
  const bytes = await get(previewUrl(id, 512), 5 * 2 ** 20);
  // WebP beginnt mit „RIFF“, der Länge und „WEBP“.
  const mark = new TextDecoder('latin1').decode(bytes.subarray(0, 12));
  if (!/^RIFF[^]{4}WEBP$/.test(mark)) throw new CatalogError('unexpected');
  return new File([bytes], `${id}.webp`, { type: 'image/webp' });
}

/** Die Seite eines Modells bei Poly Haven. */
export const catalogPage = (id: string): string => `https://polyhaven.com/a/${id}`;

function isModelFile(address: string): boolean {
  const url = URL.canParse(address) ? new URL(address) : undefined;
  return (
    url !== undefined &&
    url.origin === FILES &&
    url.username === '' &&
    url.pathname.startsWith('/file/ph-assets/Models/')
  );
}

function asJson(bytes: Uint8Array<ArrayBuffer>): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new CatalogError('unexpected');
  }
}

/**
 * Poly Haven verlangt, dass Anfragen den Namen der App erkennen lassen. Im Browser steht er in der
 * mitgeschickten Herkunft, auf dem Mac in der Kennung des Programmfensters. Die Adresse der Seite
 * selbst geht nicht hinaus, sie könnte Kennungen von Projekten enthalten.
 */
const IDENTITY: RequestInit = { referrer: '/INTERIOR-STUDIO', referrerPolicy: 'unsafe-url' };

/** Liest höchstens `limit` Bytes, ohne Cookies und ohne Umleitung an eine andere Adresse. */
async function get(
  url: string,
  limit: number,
  onBytes: (count: number) => void = () => undefined,
): Promise<Uint8Array<ArrayBuffer>> {
  const signal = AbortSignal.timeout(TIMEOUT);
  const options: RequestInit = { ...IDENTITY, credentials: 'omit', redirect: 'error', signal };
  try {
    const response = await fetch(url, options);
    if (!response.ok || !response.body) throw new CatalogError('unavailable');
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let length = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new CatalogError('too-large');
      }
      parts.push(value);
      onBytes(value.byteLength);
    }
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    throw new CatalogError(signal.aborted ? 'unavailable' : 'unreachable');
  }
}
