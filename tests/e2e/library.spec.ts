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
