import { readFileSync } from 'node:fs';
import { type ProductFields, type StoredRecord } from '@interior-studio/core';
import { CATALOG_HOSTS, CatalogError, type RecordRegister } from '@interior-studio/io';
import { readModel } from '@interior-studio/render/model';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { offersFrom } from '../src/modules/catalog/search';
import { takeOver } from '../src/modules/catalog/take-over';
import { CATALOG } from './catalog-list';

const AT = '2027-01-02T09:00:00Z';
const ID = 'modern_coffee_table_01';
const offer = offersFrom(CATALOG).find(({ id }) => id === ID)!;

beforeAll(() => {
  // Three.js liest und schreibt über Browserfunktionen, die Node nicht hat.
  class Reader {
    result: unknown;
    onloadend?: () => void;
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((result) => {
        this.result = result;
        this.onloadend?.();
      });
    }
  }
  class Progress extends Event {}
  Object.assign(globalThis, { FileReader: Reader, ProgressEvent: Progress, self: globalThis });
});
afterEach(() => vi.unstubAllGlobals());

/** Eine Bibliothek im Speicher, mit dem, was das Übernehmen liest und schreibt. */
function memory() {
  const all = new Map<string, StoredRecord<'product'>>();
  const contents: Blob[] = [];
  const register = {
    find: async (_: 'product', { articles = [] }: { articles?: string[] }) => {
      const records = [...all.values()].filter(({ fields }) =>
        articles.includes(
          `${fields.manufacturer.toLowerCase()}|${fields.articleNumber.toLowerCase()}`,
        ),
      );
      return { records, total: records.length };
    },
    save: async (
      _: 'product',
      drafts: { id: string; version: number; fields: ProductFields }[],
    ) => {
      for (const { id, version, fields } of drafts) {
        const times = { createdAt: AT, updatedAt: AT, archived: false };
        all.set(id, { kind: 'product', id, version: version + 1, fields, ...times });
      }
    },
    archive: async (_: 'product', id: string, version: number, archived: boolean) => {
      const before = all.get(id)!;
      expect(before.version).toBe(version);
      all.set(id, { ...before, version: version + 1, archived });
    },
    upload: async (content: Blob) => String(contents.push(content)).padStart(64, '0'),
  };
  return { all, contents, register: register as unknown as RecordRegister };
}

/** Ein Quader in Metern, wie Poly Haven ihn als glTF mit eigener Binärdatei ausliefert. */
function box([x, y, z]: [number, number, number]) {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [
    i & 1 ? x : 0,
    i & 2 ? y : 0,
    i & 4 ? z : 0,
  ]);
  const sides = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4];
  const faces = [...sides, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
  const bin = new Uint8Array(168);
  bin.set(new Uint8Array(new Float32Array(corners).buffer), 0);
  bin.set(new Uint8Array(new Uint16Array(faces).buffer), 96);
  const gltf = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ name: 'table' }],
    buffers: [{ uri: `${ID}.bin`, byteLength: 168 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 96 },
      { buffer: 0, byteOffset: 96, byteLength: 72 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 8,
        type: 'VEC3',
        min: [0, 0, 0],
        max: [x, y, z],
      },
      { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
  });
  return { gltf, bin };
}

/** Antwortet wie Poly Haven, ohne das Netz zu berühren. */
function answerWith(size: [number, number, number]) {
  const { gltf, bin } = box(size);
  const base = 'https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/';
  const include = { [`${ID}.bin`]: { url: `${base}${ID}.bin`, size: bin.length } };
  const main = { url: `${base}${ID}.gltf`, size: gltf.length, include };
  const picture = new TextEncoder().encode('RIFF0000WEBPVP8 ');
  const real = globalThis.fetch;
  const fetched = vi.fn(async (request: string | Request) => {
    const url = typeof request === 'string' ? request : request.url;
    // So holt der Leser die schon geladenen Dateien aus dem Speicher.
    if (url.startsWith('blob:')) return real(url);
    if (url === `https://api.polyhaven.com/files/${ID}`)
      return Response.json({ gltf: { '1k': { gltf: main } } });
    if (url.endsWith('.gltf')) return new Response(gltf);
    if (url.endsWith('.bin')) return new Response(bin);
    if (url.startsWith('https://cdn.polyhaven.com/')) return new Response(picture);
    throw new Error(url);
  });
  vi.stubGlobal('fetch', fetched);
  return fetched;
}

describe('Übernehmen in die Bibliothek', () => {
  it('legt Artikel, Modell und Bild an und lässt das Maß bei dem der Quelle', async () => {
    // In der Datei liegt der Tisch quer, wie bei Poly Haven.
    answerWith([0.6, 0.39, 1.202]);
    const { all, contents, register } = memory();
    const shares: number[] = [];
    const { record, known } = await takeOver(register, offer, (share) => shares.push(share));
    expect(known).toBe(false);
    expect(all.size).toBe(1);
    expect(shares.at(-1)).toBe(1);
    expect(record.fields).toMatchObject({ size: [1202, 600, 390], manufacturer: 'Poly Haven' });
    expect(record.fields.license).toContain('CC0');
    const { size } = await readModel(await contents[0]!.arrayBuffer());
    size.forEach((value, axis) => {
      expect(Math.abs(value - offer.size[axis]!)).toBeLessThanOrEqual(offer.size[axis]! * 0.01);
    });
  });

  it('legt beim zweiten Mal keinen zweiten Artikel an, auch nicht aus dem Archiv', async () => {
    const fetched = answerWith([1.202, 0.39, 0.6]);
    const { all, register } = memory();
    const { record } = await takeOver(register, offer, () => undefined);
    const calls = fetched.mock.calls.length;
    expect(await takeOver(register, offer, () => undefined)).toMatchObject({
      known: true,
      record: { id: record.id },
    });
    await register.archive('product', record.id, 1, true);
    expect(await takeOver(register, offer, () => undefined)).toMatchObject({
      known: true,
      record: { id: record.id, archived: false },
    });
    expect(all.size).toBe(1);
    expect(fetched).toHaveBeenCalledTimes(calls);
  });

  it('legt ohne Internet nichts an', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    const { all, contents, register } = memory();
    const failed = takeOver(register, offer, () => undefined);
    await expect(failed).rejects.toEqual(new CatalogError('unreachable'));
    expect([all.size, contents.length]).toEqual([0, 0]);
  });
});

describe('Inhaltssperre', () => {
  it('lässt genau die drei Adressen der Möbelsuche zu und keine Skripte von dort', () => {
    const file = new URL('../../desktop/src-tauri/tauri.conf.json', import.meta.url);
    const { csp } = (
      JSON.parse(readFileSync(file, 'utf8')) as {
        app: { security: { csp: Record<string, string> } };
      }
    ).app.security;
    const open = Object.entries(csp)
      .map(([rule, text]) => [rule, text.split(' ').filter((part) => part.startsWith('https:'))])
      .filter(([, hosts]) => hosts!.length > 0);
    expect(Object.fromEntries(open)).toEqual({
      'connect-src': [...CATALOG_HOSTS],
      'img-src': ['https://cdn.polyhaven.com'],
    });
  });
});
