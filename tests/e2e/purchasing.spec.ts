import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { accept, button, checkAccessibility, newEmail, newPage, PASSWORD } from './account';
import { createProject, enter, saved } from './helpers';
import { command, linkIn, totp } from './server';

const openPanel = (page: Page, name: string) =>
  page.getByRole('tab', { name, exact: true }).click();

test('Einkauf: bestellen, Lieferung festhalten und nachkalkulieren', async ({ page }) => {
  await page.goto('/#/bibliothek/geraet/neu');
  const values = { Name: 'Sofa Linea', Breite: '2100', Tiefe: '900', Höhe: '800' };
  for (const [label, value] of Object.entries(values)) {
    await enter(page.getByLabel(label, { exact: true }), value);
  }
  await enter(page.getByLabel('Verkaufspreis netto in €', { exact: true }), '1.899');
  await button(page, 'Artikel anlegen').click();
  await createProject(page, 'Wohnzimmer');
  await page.getByRole('link', { name: 'Grundriss', exact: true }).click();
  await button(page, 'Erdgeschoss anlegen').click();
  await page.getByRole('link', { name: 'Modell', exact: true }).click();
  await openPanel(page, 'Bibliothek');
  await page.getByTestId('product-card').getByRole('button', { name: 'Aufstellen' }).click();
  await saved(page);

  await page.getByRole('link', { name: 'Kalkulation', exact: true }).click();
  await openPanel(page, 'Einkauf');
  await expect(page.getByTestId('needs')).toContainText('Sofa Linea');
  await checkAccessibility(page);
  await button(page, 'Bestellung anlegen').click();
  const order = page.getByTestId('order');
  await enter(order.getByLabel('Lieferant', { exact: true }), 'Polster GmbH');
  await enter(order.getByLabel('Einkaufspreis der Position 1'), '1.100');
  await checkAccessibility(page);
  await button(page, 'Als bestellt festhalten').click();
  await button(page, 'Festhalten').click();
  await expect(order.getByRole('heading')).toContainText('Bestellt');
  await expect(order.getByLabel('Lieferant', { exact: true })).toBeDisabled();
  const download = page.waitForEvent('download');
  await button(page, 'PDF speichern').click();
  const content = await readFile(await (await download).path());
  expect(content.subarray(0, 5).toString()).toBe('%PDF-');
  await button(page, 'Alles geliefert').click();
  await expect(order.getByRole('heading')).toContainText('Geliefert');

  await openPanel(page, 'Nachkalkulation');
  await expect(page.getByTestId('review').getByRole('row', { name: /^Einkauf/ })).toContainText(
    '1.100,00 €',
  );
  await enter(page.getByLabel('Stunden', { exact: true }), '2,5');
  await enter(page.getByLabel('Stundensatz'), '40');
  await button(page, 'Eintragen').click();
  await expect(page.getByTestId('actual-entries')).toContainText('100,00 €');
  await checkAccessibility(page);
});

test('Link für Auftraggeber: zeigen, freigeben und zurückziehen', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const email = newEmail();
  await accept(page, linkIn(command('studio-anlegen', 'Studio Süd', email)), 'Kim Inhaber');
  await enter(page.getByLabel('Passwort', { exact: true }), PASSWORD);
  await button(page, 'Zweiten Faktor einrichten').click();
  const secret = await page.getByTestId('totp-secret').innerText();
  await enter(page.getByLabel('Code aus der Authenticator-App'), totp(secret));
  await button(page, 'Einrichtung abschließen').click();
  await expect(page.getByTestId('backup-codes')).toBeVisible();

  await createProject(page, 'Entwurf Süd');
  await button(page, 'Ins Studio legen …').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ins Studio legen' }).click();
  await expect(page.getByTestId('studio-state')).toHaveText('Im Studio', { timeout: 15_000 });
  await page.getByRole('link', { name: 'Moodboard', exact: true }).click();
  await openPanel(page, 'Präsentation');
  await button(page, 'Präsentation anlegen').click();
  await button(page, 'Text').click();
  await enter(page.getByLabel('Überschrift, Seite 1'), 'Die Idee');
  await page.getByLabel('Über den Link um Freigabe bitten').check();
  await saved(page);
  await checkAccessibility(page);
  await button(page, 'Link erstellen').click();
  const link = await page.getByTestId('share-link').inputValue();

  const client = await newPage(browser);
  await client.goto(link);
  await expect(client.getByRole('heading', { level: 1 })).toHaveText('Entwurf Süd');
  await checkAccessibility(client);
  await button(client, 'Freigeben').click();
  await enter(client.getByLabel('Name'), 'Robin Auftrag');
  await button(client, 'Verbindlich freigeben').click();
  await expect(client.getByText('Freigegeben von Robin Auftrag')).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByTestId('share')).toContainText('Freigegeben: Die Idee, Robin Auftrag');
  await button(page, 'Zurückziehen').click();
  await expect(page.getByTestId('share')).toContainText('Zurückgezogen');
  await client.reload();
  await expect(client.getByRole('alert')).toBeVisible();
});
