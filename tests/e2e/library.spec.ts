import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { button, checkAccessibility } from './account';
import { createProject, enter, saved } from './helpers';

/** Ein Artikel über die Oberfläche, mit Preis in der üblichen Schreibweise. */
async function createProduct(page: Page) {
  await page.goto('/#/bibliothek/geraet/neu');
  const values = {
    Name: 'Sofa Linea',
    Hersteller: 'Muster',
    'Verkaufspreis netto in €': '1.899',
    Breite: '2100',
    Tiefe: '900',
    Höhe: '800',
  };
  for (const [label, value] of Object.entries(values)) {
    await enter(page.getByLabel(label, { exact: true }), value);
  }
  await button(page, 'Artikel anlegen').click();
  await expect(page.getByRole('heading', { name: 'Sofa Linea' })).toBeVisible();
}

test('Sofa anlegen, aufstellen, kalkulieren und anbieten', async ({ page }) => {
  await createProduct(page);
  await checkAccessibility(page);
  await createProject(page, 'Wohnzimmer');
  await page.getByRole('link', { name: 'Grundriss', exact: true }).click();
  await button(page, 'Erdgeschoss anlegen').click();
  await page.getByRole('link', { name: 'Modell', exact: true }).click();
  await page.getByRole('tab', { name: 'Bibliothek' }).click();
  await page.getByTestId('product-card').getByRole('button', { name: 'Aufstellen' }).click();
  await saved(page);

  await page.getByRole('link', { name: 'Kalkulation', exact: true }).click();
  await expect(page.getByTestId('offer-lines')).toContainText('Sofa Linea');
  await expect(page.getByTestId('offer-total')).toContainText('2.259,81 €');
  await checkAccessibility(page);
  // Ohne Absender entsteht kein Angebot, die App führt dorthin.
  await button(page, 'Angebot aus der Kalkulation').click();
  await page.getByRole('link', { name: 'Absender anlegen' }).click();
  await enter(page.getByLabel('Name oder Firma'), 'Studio Muster');
  await button(page, 'Speichern').click();
  await expect(page.getByText('Neue Angebote verwenden diesen Absender.')).toBeVisible();
  await page.goBack();
  await button(page, 'Angebot aus der Kalkulation').click();
  const quote = page.getByTestId('quote');
  await expect(quote).toContainText('2.259,81 €');
  await enter(quote.getByLabel('Empfänger'), 'Kim Beispiel');
  await button(page, 'Speichern').click();
  await expect(button(page, 'Speichern')).toBeDisabled();

  const download = page.waitForEvent('download');
  await button(page, 'PDF speichern').click();
  const content = await readFile(await (await download).path());
  expect(content.subarray(0, 5).toString()).toBe('%PDF-');

  await button(page, 'Als verschickt festhalten').click();
  await button(page, 'Festhalten').click();
  await expect(quote).toContainText('unveränderlich');
  await button(page, 'Neue Fassung').click();
  await expect(quote.getByRole('heading')).toContainText('-2 Entwurf');
  await checkAccessibility(page);
});

test('Artikel nimmt ein OBJ an, fragt nach der Einheit und lässt sich aufstellen', async ({
  page,
}) => {
  await page.goto('/#/bibliothek/geraet/neu');
  await enter(page.getByLabel('Name', { exact: true }), 'Keil');
  const choose = (name: string, content: string) =>
    page
      .getByTestId('product-model')
      .setInputFiles({ name, mimeType: '', buffer: Buffer.from(content) });
  await choose('Stuhl.skp', 'abc');
  await expect(page.getByText('Darin ist kein Modell.')).toBeVisible();
  await choose(
    'Keil.obj',
    'v 0 0 0\nv 1 0 0\nv 0 2 0\nv 0 0 0.5\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n',
  );
  await page.getByLabel('Eine Einheit ist ein').selectOption({ label: 'Meter' });
  await page.getByLabel('Oben ist').selectOption('z');
  await checkAccessibility(page);
  await button(page, 'Übernehmen').click();
  await expect(page.getByText('Keil.glb')).toBeVisible();
  await expect(page.getByLabel('Breite', { exact: true })).toHaveValue('1000');
  await expect(page.getByLabel('Tiefe', { exact: true })).toHaveValue('2000');
  await enter(page.getByLabel('Herkunft und Nutzungsrecht'), 'Eigenes Modell');
  await button(page, 'Artikel anlegen').click();
  await expect(page.getByRole('heading', { name: 'Keil' })).toBeVisible();

  await createProject(page, 'Keilraum');
  await page.getByRole('link', { name: 'Grundriss', exact: true }).click();
  await button(page, 'Erdgeschoss anlegen').click();
  await page.getByRole('link', { name: 'Modell', exact: true }).click();
  await page.getByRole('tab', { name: 'Bibliothek' }).click();
  await page.getByTestId('product-card').getByRole('button', { name: 'Aufstellen' }).click();
  await page.getByRole('tab', { name: 'Eigenschaften' }).click();
  await expect(page.getByTestId('selection').getByLabel('Tiefe')).toHaveValue('2000');
  await saved(page);
});

test('Preisliste importieren, falsche Zeilen werden genannt', async ({ page }) => {
  await page.goto('/#/bibliothek/geraet/import');
  await page.getByTestId('import-file').setInputFiles({
    name: 'preise.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Artikelnummer;Bezeichnung;VK netto\r\nT-1;Tisch Rund;499,-\r\nT-2;Tisch Eck;unbekannt\r\n',
    ),
  });
  await expect(page.getByRole('region', { name: 'Fehler in der Tabelle' })).toContainText(
    'Zeile 3',
  );
  await page.getByRole('button', { name: /importieren$/ }).click();
  await expect(page.getByText('Fertig: 1 neu')).toBeVisible();
  await page.goto('/#/bibliothek/geraet');
  await expect(page.getByRole('row').filter({ hasText: 'Tisch Rund' })).toContainText('499,00 €');
});

test('Moodboard: Text, Farbe, Ziehen mit der Maus und Rückgängig', async ({ page }) => {
  await createProject(page, 'Stimmung');
  await page.getByRole('link', { name: 'Moodboard', exact: true }).click();
  await button(page, 'Moodboard anlegen').click();
  await button(page, 'Text').click();
  await button(page, 'Farbe').click();
  const item = page.getByTestId('board-item').last();
  const before = (await item.boundingBox())!;
  await page.mouse.move(before.x + 20, before.y + 20);
  await page.mouse.down();
  await page.mouse.move(before.x + 220, before.y + 80, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await item.boundingBox())!.x).toBeGreaterThan(before.x + 150);
  await saved(page);
  await checkAccessibility(page);
  await button(page, 'Rückgängig').click();
  await expect
    .poll(async () => Math.round((await item.boundingBox())!.x))
    .toBe(Math.round(before.x));
});

/** Antwortet wie Poly Haven. Die Tests rufen die echte Sammlung nie auf. */
async function catalogStub(page: Page) {
  const id = 'modern_coffee_table_01';
  const [x, y, z] = [1.202, 0.39, 0.6];
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [
    i & 1 ? x : 0,
    i & 2 ? y : 0,
    i & 4 ? z : 0,
  ]);
  const faces = [
    0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3,
    7, 1, 7, 5,
  ];
  const bin = Buffer.concat([
    Buffer.from(new Float32Array(corners).buffer),
    Buffer.from(new Uint16Array(faces).buffer),
  ]);
  const gltf = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ name: 'table' }],
    buffers: [{ uri: `${id}.bin`, byteLength: bin.length }],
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
  const asset = (name: string, category: string, dimensions: number[]) => ({
    name,
    category,
    dimensions,
    tags: ['modern'],
    authors: { 'Kim Beispiel': 'All' },
  });
  const assets = {
    [id]: asset('Modern Coffee Table 01', 'Furniture/Tables/Coffee Tables', [1202, 600, 390]),
    sofa_02: asset('Sofa 02', 'Furniture/Seating/Sofas & Couches', [1807, 818, 709]),
    boulder_01: asset('Boulder 01', 'Nature/Rocks & Stone/Boulders', [900, 900, 900]),
  };
  const base = 'https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/';
  const include = { [`${id}.bin`]: { url: `${base}${id}.bin`, size: bin.length } };
  const files = {
    gltf: { '1k': { gltf: { url: `${base}${id}.gltf`, size: gltf.length, include } } },
  };
  const picture = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
  const state = { offline: false, requests: [] as string[] };
  await page.context().route(/^https:\/\/[^/]*polyhaven\.(com|org)\//, async (route) => {
    const url = route.request().url();
    state.requests.push(url);
    if (state.offline) return route.abort('internetdisconnected');
    const headers = { 'access-control-allow-origin': '*' };
    if (url.includes('/assets?')) return route.fulfill({ headers, json: assets });
    if (url.endsWith(`/files/${id}`)) return route.fulfill({ headers, json: files });
    if (url.endsWith('.gltf')) return route.fulfill({ headers, body: gltf });
    if (url.endsWith('.bin')) return route.fulfill({ headers, body: bin });
    return route.fulfill({ headers, contentType: 'image/webp', body: picture });
  });
  return state;
}

test('Möbelsuche fragt erst, übernimmt einmal und bleibt ohne Internet verständlich', async ({
  page,
}) => {
  const catalog = await catalogStub(page);
  const offers = page.getByTestId('catalog-offer');
  const table = offers.filter({ hasText: 'Couchtisch, modern, rechteckig' });

  // Vor der Zustimmung geht nichts hinaus, auch nicht beim Öffnen der Seite.
  await page.goto('/#/bibliothek');
  await page.getByRole('link', { name: 'Möbel suchen' }).click();
  await expect(button(page, 'Zustimmen und suchen')).toBeVisible();
  await checkAccessibility(page);
  expect(catalog.requests).toEqual([]);

  await button(page, 'Zustimmen und suchen').click();
  await expect(page.getByText('2 Treffer')).toBeVisible();
  await enter(page.getByLabel('Suche', { exact: true }), 'Couchtisch');
  await expect(offers).toHaveCount(1);
  await checkAccessibility(page);
  // Was jemand sucht, bleibt in der App.
  expect(catalog.requests.join(' ').toLowerCase()).not.toContain('couchtisch');

  await table.getByRole('button').click();
  await expect(table).toContainText('In die Bibliothek übernommen.');
  await table.getByRole('button').click();
  await expect(table).toContainText('Ist schon in der Bibliothek.');
  await page.getByRole('link', { name: 'Alle Artikel' }).click();
  await expect(page.getByText('1 Artikel', { exact: true })).toBeVisible();

  await createProject(page, 'Suchraum');
  await page.getByRole('link', { name: 'Grundriss', exact: true }).click();
  await button(page, 'Erdgeschoss anlegen').click();
  await page.getByRole('link', { name: 'Modell', exact: true }).click();
  await page.getByRole('tab', { name: 'Bibliothek' }).click();
  await button(page, 'Möbel suchen').click();
  await table.getByRole('button').click();
  await expect(table).toContainText('Aufgestellt und in der Bibliothek.');
  await checkAccessibility(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('product-card')).toHaveCount(1);
  await saved(page);

  // Nach dem Neuladen ohne Internet: Die Suche erklärt sich, das Möbel steht noch da.
  catalog.offline = true;
  await page.reload();
  await page.getByRole('tab', { name: 'Bibliothek' }).click();
  await button(page, 'Möbel suchen').click();
  await expect(page.getByText('Poly Haven ist nicht erreichbar.')).toBeVisible();
  catalog.offline = false;
  await button(page, 'Noch einmal versuchen').click();
  await expect(offers).toHaveCount(2);
  await button(page, 'Zustimmung zurücknehmen').click();
  await expect(button(page, 'Zustimmen und suchen')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Kalkulation', exact: true }).click();
  await expect(page.getByTestId('offer-lines')).toContainText('Couchtisch, modern, rechteckig');
});
