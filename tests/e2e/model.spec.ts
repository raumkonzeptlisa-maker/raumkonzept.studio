import { expect, test, type Page } from '@playwright/test';
import { button, checkAccessibility } from './account';
import { createProject, enter, saved } from './helpers';

const model = (page: Page) => page.getByTestId('model-canvas');

/** Raum von 4200 x 3600 mm, danach der Arbeitsbereich „Modell“. */
async function openModel(page: Page, title: string) {
  await createProject(page, title);
  await page.getByRole('link', { name: 'Grundriss', exact: true }).click();
  await button(page, 'Erdgeschoss anlegen').click();
  await button(page, 'Raum').click();
  await page.getByTestId('plan-canvas').press('4');
  await page.keyboard.type('200 x 3600');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('room-size')).toBeVisible();
  await page.getByRole('link', { name: 'Modell', exact: true }).click();
  await expect(model(page).locator('canvas')).toBeVisible();
}

test('Körper aufstellen, Überschneidung, Plan und Rückgängig', async ({ page }) => {
  await openModel(page, 'Einrichten');
  await button(page, 'Quader').click();
  await expect(page.getByTestId('model-collision')).toHaveCount(0);
  await enter(page.getByLabel('Breite'), '5 m');
  await expect(page.getByTestId('model-collision')).toContainText('Wand');
  await enter(page.getByLabel('Breite'), '600');
  await expect(page.getByTestId('model-collision')).toHaveCount(0);
  await checkAccessibility(page);

  // Dieselbe Auswahl gilt im Plan.
  await page.getByRole('link', { name: 'Grundriss', exact: true }).click();
  await expect(page.getByTestId('selection').getByLabel('Name')).toHaveValue('Quader');
  await button(page, 'Löschen').click();
  await expect(page.getByText('Einrichtung (1)')).toHaveCount(0);
  await button(page, 'Rückgängig').click();
  await expect(page.getByText('Einrichtung (1)')).toBeVisible();
  await saved(page);
});

test('Blick, Schnitt und gespeicherte Ansicht überstehen das Neuladen', async ({ page }) => {
  await openModel(page, 'Ansichten');
  const camera = () => model(page).getAttribute('data-camera');
  const start = await camera();
  await model(page).press('ArrowLeft');
  await expect.poll(camera).not.toBe(start);
  await page.getByRole('combobox', { name: 'Schnitt', exact: true }).selectOption('waagerecht');
  const kept = await camera();
  await page.getByRole('tab', { name: 'Ansichten' }).click();
  await button(page, 'Ansicht speichern').click();
  await saved(page);
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Schnitt', exact: true })).toHaveValue('');
  await button(page, 'Ansicht 1 zeigen').click();
  await expect.poll(camera).toBe(kept);
  await expect(page.getByRole('combobox', { name: 'Schnitt', exact: true })).toHaveValue('z');
});

test('ausgegebenes GLB lässt sich wieder aufnehmen, anderes wird abgelehnt', async ({ page }) => {
  await openModel(page, 'Dateien');
  const download = page.waitForEvent('download');
  await button(page, 'Als GLB').click();
  const path = await (await download).path();
  const { readFile } = await import('node:fs/promises');
  const buffer = await readFile(path);
  const choose = (name: string, content: Buffer) =>
    page.getByTestId('model-file').setInputFiles({ name, mimeType: '', buffer: content });
  await choose('Kaputt.glb', Buffer.from('abc'));
  await expect(page.getByText('Das ist keine GLB-Datei.')).toBeVisible();
  await choose('Zimmer.glb', buffer);
  const selection = page.getByTestId('selection');
  await expect(selection.getByLabel('Name')).toHaveValue('Zimmer');
  await expect(selection.getByLabel('Breite')).toHaveValue('4430');
  await expect(selection.getByLabel('Tiefe')).toHaveValue('3830');
});

test('Formate anderer Programme: OBJ mit Einheit, STEP und IFC hin und zurück', async ({
  page,
}) => {
  await openModel(page, 'Austausch');
  const { readFile } = await import('node:fs/promises');
  const exported = async (format: string) => {
    const download = page.waitForEvent('download');
    await button(page, 'Andere Formate').click();
    await page.getByRole('menuitem', { name: format }).click();
    return readFile(await (await download).path());
  };
  const step = await exported('STEP');
  const ifc = await exported('IFC');
  const selection = page.getByTestId('selection');
  const choose = (name: string, buffer: Buffer) =>
    page.getByTestId('model-file').setInputFiles({ name, mimeType: '', buffer });

  await choose('Notiz.txt', Buffer.from('abc'));
  await expect(page.getByText('Darin ist kein Modell.')).toBeVisible();
  const wedge = 'v 0 0 0\nv 1 0 0\nv 0 2 0\nv 0 0 0.5\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n';
  await choose('Keil.obj', Buffer.from(wedge));
  const size = page.getByTestId('mesh-size');
  await expect(size).toHaveText('Breite 1.000 mm · Tiefe 500 mm · Höhe 2.000 mm');
  await page.getByLabel('Eine Einheit ist ein').selectOption({ label: 'Zentimeter' });
  await page.getByLabel('Oben ist').selectOption('z');
  await expect(size).toHaveText('Breite 10 mm · Tiefe 20 mm · Höhe 5 mm');
  await checkAccessibility(page);
  await button(page, 'Aufstellen').click();
  await expect(selection.getByLabel('Name')).toHaveValue('Keil');

  await choose('Raum.step', step);
  await expect(selection.getByLabel('Name')).toHaveValue('Raum', { timeout: 30_000 });
  await expect(selection.getByLabel('Breite')).toHaveValue('4430');

  await page.getByRole('link', { name: 'Grundriss', exact: true }).click();
  await page
    .getByTestId('building-file')
    .setInputFiles({ name: 'Haus.ifc', mimeType: '', buffer: ifc });
  await expect(page.getByText('4 Wände, 0 Öffnungen, 1 Raum')).toBeVisible({ timeout: 30_000 });
  await checkAccessibility(page);
  await button(page, 'Übernehmen').click();
  await expect(page.getByLabel('Geschoss im Plan').locator('option')).toHaveCount(2);
  await button(page, 'Rückgängig').click();
  await expect(page.getByLabel('Geschoss im Plan')).toHaveCount(0);
  await saved(page);
});

test('Form bearbeiten: Loch, Ziehen und Rückgängig', async ({ page }) => {
  await openModel(page, 'Formen');
  await button(page, 'Quader').click();
  await page.getByText('Form bearbeiten').click();
  const spot = page.getByLabel('Stelle', { exact: true });
  const choose = async (name: string) => {
    const label = await spot.locator('option').filter({ hasText: name }).first().textContent();
    await spot.selectOption(label!);
  };
  await choose('Oben');
  await button(page, 'Ganz durch').click();
  await expect(spot.locator('option')).toHaveCount(11);
  await choose('Rechts');
  await button(page, 'Herausziehen').click();
  await expect(page.getByLabel('Breite').first()).toHaveValue('700');
  await checkAccessibility(page);
  await button(page, 'Rückgängig').click();
  await expect(page.getByLabel('Breite').first()).toHaveValue('600');
  await saved(page);
});

test('Möbel, Mengen, Licht und ein gerechnetes Bild', async ({ page }) => {
  test.setTimeout(180_000);
  await openModel(page, 'Bild');
  await button(page, 'Möbel').click();
  await enter(page.getByLabel('Möbel suchen'), 'Kleiderschrank');
  await page.getByRole('button', { name: /^Schrank/ }).click();
  await page.getByRole('tab', { name: 'Mengen' }).click();
  await expect(page.getByTestId('quantities')).toContainText('Schrank');
  await page.getByRole('tab', { name: 'Licht' }).click();
  await page.getByRole('combobox', { name: 'Licht', exact: true }).selectOption('real');
  await button(page, 'Leuchte').click();
  await expect(page.getByText(/Die Sonne steht/)).toBeVisible();
  await checkAccessibility(page);
  await page.getByRole('tab', { name: 'Bild' }).click();
  await button(page, 'Bild rechnen').click();
  await button(page, 'So genügt es').click();
  await expect(page.getByTestId('photo')).toBeVisible({ timeout: 150_000 });
  await button(page, 'Zu den Projektdateien').click();
  await expect(page.getByText('Das Bild liegt jetzt bei den Dateien')).toBeVisible();
  await saved(page);
});

test('Musterwohnung öffnen, einrichten und kalkulieren', async ({ page }) => {
  await page.goto('/#/');
  await button(page, 'Musterwohnung anlegen').click();
  await expect(page.getByRole('heading', { name: 'Musterwohnung' })).toBeVisible();
  await page.getByRole('link', { name: 'Modell', exact: true }).click();
  await expect(model(page).locator('canvas')).toBeVisible();
  await button(page, 'Möbel').click();
  await expect(page.getByRole('dialog')).toContainText('Wohnen');
  await checkAccessibility(page);
  await enter(page.getByLabel('Möbel suchen'), 'Nachttisch');
  await page.getByRole('button', { name: /^Nachttisch/ }).click();
  await expect(page.getByTestId('selection').getByLabel('Name')).toHaveValue(/Nachttisch/);
  await checkAccessibility(page);
  await saved(page);
  await page.getByRole('link', { name: 'Kalkulation', exact: true }).click();
  await expect(page.getByTestId('offer-lines')).toContainText('Stehleuchte');
});

test('Teile eines Modells bekommen ein eigenes Material', async ({ page }) => {
  await openModel(page, 'Stoffwechsel');
  /** Eine Pyramide aus vier Dreiecken, ab der genannten Ecke gezählt. */
  const part = (name: string, first: number, height: number) =>
    [
      `usemtl ${name}`,
      `v 0 ${height} 0`,
      `v 1 ${height} 0`,
      `v 0 ${height} 1`,
      `v 0 ${height + 0.5} 0`,
      `f ${first} ${first + 1} ${first + 2}`,
      `f ${first} ${first + 3} ${first + 1}`,
      `f ${first} ${first + 2} ${first + 3}`,
      `f ${first + 1} ${first + 3} ${first + 2}`,
      '',
    ].join('\n');
  await page.getByTestId('model-file').setInputFiles([
    {
      name: 'Hocker.obj',
      mimeType: '',
      buffer: Buffer.from(`mtllib Hocker.mtl\n${part('Gestell', 1, 0)}${part('Bezug', 5, 0.5)}`),
    },
    {
      name: 'Hocker.mtl',
      mimeType: '',
      buffer: Buffer.from('newmtl Gestell\nKd 0.4 0.2 0.1\nnewmtl Bezug\nKd 0.8 0.8 0.8\n'),
    },
  ]);
  await page.getByLabel('Eine Einheit ist ein').selectOption({ label: 'Meter' });
  await button(page, 'Aufstellen').click();
  const cover = page.getByRole('combobox', { name: 'Bezug' });
  await expect(page.getByRole('combobox', { name: 'Gestell' })).toBeVisible();
  await expect(cover.locator('option:checked')).toHaveText('Wie in der Datei');

  await page.getByRole('tab', { name: 'Materialien' }).click();
  await button(page, 'Material anlegen').click();
  const name = await page.getByLabel('Name des Materials').inputValue();
  await page.getByRole('tab', { name: 'Eigenschaften' }).click();
  await cover.selectOption({ label: name });
  await button(page, 'Kopie daneben').click();
  await expect(button(page, 'Nur dieses ändern')).toBeVisible();
  await checkAccessibility(page);
  await button(page, 'Alles wie in der Datei').click();
  await expect(cover.locator('option:checked')).toHaveText('Wie in der Datei');
  await button(page, 'Rückgängig').click();
  await expect(cover.locator('option:checked')).toHaveText(name);
  await saved(page);
});
