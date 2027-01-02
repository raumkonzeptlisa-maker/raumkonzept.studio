import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadCatalog, loadModelFiles, loadPreview, previewUrl } from '../src/index';

// Gekürzte Antworten vom 2. Januar 2027. Die Tests rufen Poly Haven nicht auf.
const TABLE = {
  name: 'Modern Coffee Table 01',
  categories: ['furniture', 'table'],
  type: 2,
  tags: ['table', 'modern', 'wood'],
  authors: { 'Kim Beispiel': 'All' },
  dimensions: [1201.9, 600.1, 390],
  category: 'Furniture/Tables/Coffee Tables',
  thumbnail_url: 'https://cdn.polyhaven.com/asset_img/thumbs/modern_coffee_table_01.png?width=256',
};
const FOLDER = 'https://dl.polyhaven.org/file/ph-assets/Models';
const TEXTS = { 'table.gltf': '{"asset":{}}', 'table.bin': 'abcd', 'wood.jpg': 'Bild' };
const entry = (name: keyof typeof TEXTS) => ({
  url: `${FOLDER}/gltf/1k/table/${name}`,
  size: TEXTS[name].length,
  md5: 'x',
});
const answer = (main: object = {}, include: object = {}) => ({
  blend: {},
  gltf: {
    '1k': {
      gltf: {
        ...entry('table.gltf'),
        include: {
          'table.bin': entry('table.bin'),
          'textures/wood.jpg': entry('wood.jpg'),
          ...include,
        },
        ...main,
      },
    },
  },
});

type Answer = Response | Error;
/** Antwortet wie das Netz. Jede andere Adresse gilt als Fehler im Test. */
function network(answers: Record<string, () => Answer>) {
  const calls: { url: string; options: RequestInit }[] = [];
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    calls.push({ url, options });
    const found = answers[url]?.() ?? new Error(`Unerwartet: ${url}`);
    if (found instanceof Error) throw found;
    return found;
  });
  return calls;
}
const json = (value: unknown) => () => new Response(JSON.stringify(value));
const LIST = 'https://api.polyhaven.com/assets?type=models';
const FILES = 'https://api.polyhaven.com/files/table';
const files = Object.fromEntries(
  Object.entries(TEXTS).map(([name, text]) => [
    `${FOLDER}/gltf/1k/table/${name}`,
    () => new Response(text),
  ]),
);
const code = (value: string) => expect.objectContaining({ code: value });

afterEach(() => vi.unstubAllGlobals());

describe('Liste', () => {
  it('liest Name, Kategorie, Maße und Urheber', async () => {
    const calls = network({ [LIST]: json({ modern_coffee_table_01: TABLE }) });
    expect(await loadCatalog()).toEqual([
      {
        id: 'modern_coffee_table_01',
        name: 'Modern Coffee Table 01',
        category: 'Furniture/Tables/Coffee Tables',
        tags: ['table', 'modern', 'wood'],
        authors: ['Kim Beispiel'],
        size: [1201.9, 600.1, 390],
      },
    ]);
    // Der Name der App geht mit, Cookies und die Adresse der Seite nicht.
    expect(calls[0]?.options).toMatchObject({
      referrer: '/INTERIOR-STUDIO',
      credentials: 'omit',
      redirect: 'error',
    });
  });

  it('übergeht einzelne unlesbare Einträge', async () => {
    network({
      [LIST]: json({
        gut: TABLE,
        ohneMasse: { ...TABLE, dimensions: null },
        flach: { ...TABLE, dimensions: [0, 1, 1] },
        '../fremd': TABLE,
      }),
    });
    expect((await loadCatalog()).map(({ id }) => id)).toEqual(['gut']);
  });

  it.each([
    ['eine Liste in anderer Form', json([TABLE]), 'unexpected'],
    ['lauter fremde Einträge', json({ a: { title: 'x' } }), 'unexpected'],
    ['eine Webseite', () => new Response('<html></html>'), 'unexpected'],
    ['einen Fehler', () => new Response('', { status: 503 }), 'unavailable'],
    ['gar nichts', () => new TypeError('Failed to fetch'), 'unreachable'],
    ['zu viel', () => new Response('x'.repeat(10 * 2 ** 20 + 1)), 'too-large'],
  ])('meldet verständlich: %s', async (_, reply, expected) => {
    network({ [LIST]: reply });
    await expect(loadCatalog()).rejects.toEqual(code(expected));
  });
});

describe('Dateien eines Modells', () => {
  it('lädt alles in der kleinsten Auflösung und nennt den Fortschritt', async () => {
    network({ [FILES]: json(answer()), ...files });
    const shares: number[] = [];
    const loaded = await loadModelFiles('table', (share) => shares.push(share));
    expect(loaded.map(({ name }) => name)).toEqual(['table.gltf', 'table.bin', 'wood.jpg']);
    expect(await loaded[2]!.text()).toBe('Bild');
    expect(shares.at(-1)).toBe(1);
  });

  const foreign = (url: string) => answer({}, { 'table.bin': { ...entry('table.bin'), url } });
  it.each([
    ['eine andere Adresse', foreign('https://fremd.example/file/ph-assets/Models/a.bin')],
    ['eine ähnliche Adresse', foreign('https://dl.polyhaven.org.fremd.example/a.bin')],
    ['einen anderen Ordner', foreign('https://dl.polyhaven.org/file/anderes/a.bin')],
    ['eine unverschlüsselte Adresse', foreign(`${FOLDER}/a.bin`.replace('https', 'http'))],
    ['eine andere Dateiart', answer({}, { 'los.exe': entry('table.bin') })],
    ['zweimal denselben Namen', answer({}, { 'b/TABLE.bin': entry('table.bin') })],
    ['keine glTF-Datei', { gltf: { '4k': {} } }],
  ])('weist ab und lädt nichts: %s', async (_, reply) => {
    const calls = network({ [FILES]: json(reply), ...files });
    await expect(loadModelFiles('table')).rejects.toEqual(code('unexpected'));
    expect(calls).toHaveLength(1);
  });

  it('weist zu große Modelle ab, bevor etwas lädt', async () => {
    const calls = network({ [FILES]: json(answer({ size: 31 * 2 ** 20 })), ...files });
    await expect(loadModelFiles('table')).rejects.toEqual(code('too-large'));
    expect(calls).toHaveLength(1);
  });

  const address = `${FOLDER}/gltf/1k/table/table.bin`;
  it.each([
    ['mehr als angekündigt', () => new Response('abcdefgh'), 'too-large'],
    ['weniger als angekündigt', () => new Response('ab'), 'unexpected'],
    ['eine fehlende Datei', () => new Response('', { status: 404 }), 'unavailable'],
  ])('weist ab: %s', async (_, reply, expected) => {
    network({ [FILES]: json(answer()), ...files, [address]: reply });
    await expect(loadModelFiles('table')).rejects.toEqual(code(expected));
  });

  it('fragt nur nach gültigen Kennungen', async () => {
    const calls = network({});
    await expect(loadModelFiles('../assets')).rejects.toEqual(code('unexpected'));
    await expect(loadPreview('a?b')).rejects.toEqual(code('unexpected'));
    expect(calls).toHaveLength(0);
  });
});

it('nimmt als Vorschaubild nur ein Bild', async () => {
  const url = previewUrl('table', 512);
  network({ [url]: () => new Response('RIFF\x10\x00\x00\x00WEBPVP8 ') });
  const image = await loadPreview('table');
  expect([image.name, image.type]).toEqual(['table.webp', 'image/webp']);
  network({ [url]: () => new Response('<svg onload="x"/>') });
  await expect(loadPreview('table')).rejects.toEqual(code('unexpected'));
});
