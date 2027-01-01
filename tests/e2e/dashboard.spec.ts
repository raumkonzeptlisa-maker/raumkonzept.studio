import { expect, test } from '@playwright/test';
import { backToDashboard, createProject, enter, row, rowAction } from './helpers';

test('Projekt anlegen, nur mit der Tastatur', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Noch keine Projekte.')).toBeVisible();
  await page.getByRole('button', { name: 'Projekt anlegen' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Ein Titel ist nötig.')).toBeVisible();
  await page.keyboard.type('Café Süd');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Café Süd' })).toBeVisible();
  await expect(page.getByLabel('Projektnummer')).toHaveValue(/^\d{4}-001$/);
});

test('Nummern zählen weiter und dürfen nur einmal vorkommen', async ({ page }) => {
  await createProject(page, 'Erstes');
  const first = await page.getByLabel('Projektnummer').inputValue();
  await backToDashboard(page);
  await page.getByRole('button', { name: 'Projekt anlegen' }).click();
  await expect(page.getByLabel('Projektnummer')).toHaveValue(first.replace(/1$/, '2'));
  await enter(page.getByLabel('Titel'), 'Zweites');
  await enter(page.getByLabel('Projektnummer'), first);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByText('Diese Nummer trägt schon ein anderes Projekt.')).toBeVisible();
});

test('ein sehr schneller Klick vergibt keine Nummer doppelt', async ({ page }) => {
  await createProject(page, 'Erstes');
  // Klickt im selben Moment, in dem die Schaltfläche erscheint, und dann weiter bis zum Dialog.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('[role="dialog"]')) return observer.disconnect();
      const buttons = [...document.querySelectorAll('button')];
      buttons.find((button) => button.textContent?.trim() === 'Projekt anlegen')?.click();
    });
    observer.observe(document, { childList: true, subtree: true, attributes: true });
  });
  await page.goto('about:blank');
  await page.goto('/');
  await expect(page.getByLabel('Projektnummer')).toHaveValue(/^\d{4}-002$/);
});

test('suchen, sortieren, duplizieren, archivieren und löschen', async ({ page }) => {
  for (const title of ['Zahnarztpraxis', 'Atelier']) await createProject(page, title);
  await backToDashboard(page);
  const titles = page.getByRole('table').getByRole('link');
  await expect(titles).toHaveText(['Atelier', 'Zahnarztpraxis']);
  await page.getByRole('button', { name: 'Nummer' }).click();
  await expect(titles).toHaveText(['Zahnarztpraxis', 'Atelier']);

  await enter(page.getByLabel('Projekte suchen'), 'atel');
  await expect(titles).toHaveText(['Atelier']);
  await enter(page.getByLabel('Projekte suchen'), 'gibtsnicht');
  await expect(page.getByText('Kein Projekt passt')).toBeVisible();
  await enter(page.getByLabel('Projekte suchen'), '');

  await rowAction(page, 'Atelier', 'Duplizieren');
  await expect(row(page, 'Atelier (Kopie)')).toContainText('-003');

  await rowAction(page, 'Atelier', 'Archivieren');
  await expect(titles).toHaveText(['Zahnarztpraxis', 'Atelier (Kopie)']);
  await page.getByLabel('Nach Status filtern').selectOption('Archiviert');
  await expect(titles).toHaveText(['Atelier']);
  await rowAction(page, 'Atelier', 'Wiederherstellen (Entwurf)');
  await page.getByLabel('Nach Status filtern').selectOption('Alle');
  await expect(row(page, 'Atelier')).toContainText('Entwurf');

  await rowAction(page, 'Atelier', 'Löschen');
  await expect(page.getByRole('alertdialog')).toContainText('„Atelier“');
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(row(page, 'Atelier')).toBeVisible();
  await rowAction(page, 'Atelier', 'Löschen');
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(titles).toHaveText(['Zahnarztpraxis', 'Atelier (Kopie)']);
  await page.reload();
  await expect(titles).toHaveCount(2);
});

test('exportieren, als Kopie importieren, ersetzen und nach dem Löschen zurückholen', async ({
  page,
}, info) => {
  await createProject(page, 'Loft');
  await page.getByRole('button', { name: 'Geschoss hinzufügen' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportieren', exact: true }).click();
  const file = info.outputPath('loft.istudio');
  const result = await download;
  expect(result.suggestedFilename()).toMatch(/^\d{4}-001 Loft\.istudio$/);
  await result.saveAs(file);

  await enter(page.getByLabel('Titel'), 'Loft geändert');
  await backToDashboard(page);
  const input = page.getByTestId('import-file');
  await input.setInputFiles(file);
  await expect(page.getByRole('alertdialog')).toContainText('„Loft geändert“');
  await page.getByRole('button', { name: 'Als Kopie importieren' }).click();
  await expect(row(page, 'Loft (Kopie)')).toContainText('-002');
  await expect(row(page, 'Loft geändert')).toBeVisible();

  await input.setInputFiles(file);
  await page.getByRole('button', { name: 'Ersetzen' }).click();
  await expect(page.getByRole('status')).toContainText('ersetzt');
  await expect(row(page, 'Loft geändert')).toHaveCount(0);

  await rowAction(page, 'Loft', 'Löschen');
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(row(page, 'Loft')).toHaveCount(0);
  await input.setInputFiles(file);
  await row(page, 'Loft').getByRole('link').click();
  await expect(page.getByLabel('Name von Erdgeschoss')).toBeVisible();
});

test('eine fremde Datei wird mit Begründung abgelehnt', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('import-file').setInputFiles({
    name: 'foto.istudio',
    mimeType: 'application/zip',
    buffer: Buffer.from('kein Projekt'),
  });
  await expect(page.getByRole('alert')).toContainText('keine gültige .istudio-Datei');
  await expect(page.getByText('Noch keine Projekte.')).toBeVisible();
});
