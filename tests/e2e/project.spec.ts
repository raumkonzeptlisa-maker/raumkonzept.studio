import { expect, test } from '@playwright/test';
import { backToDashboard, createProject, enter, saved } from './helpers';

test('Eingaben lassen sich zurücknehmen und sind nach dem Neuladen noch da', async ({ page }) => {
  await createProject(page, 'Altbau');
  const title = page.getByLabel('Titel');
  await enter(title, 'Altbau Nord');
  await title.press('Enter');
  await page.getByLabel('Status').selectOption('Angebot');
  await page.getByRole('button', { name: 'Geschoss hinzufügen' }).click();
  await enter(page.getByLabel('Höhe von Erdgeschoss'), '2.750');
  await page.getByLabel('Höhe von Erdgeschoss').press('Enter');
  await expect(page.getByRole('region', { name: 'Verlauf' }).getByRole('listitem')).toHaveCount(4);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByLabel('Höhe von Erdgeschoss')).toHaveValue('2.500');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText('Noch kein Geschoss angelegt.')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.getByRole('button', { name: 'Wiederholen' }).click();
  await expect(page.getByLabel('Höhe von Erdgeschoss')).toHaveValue('2.750');

  await saved(page);
  await page.reload();
  await expect(title).toHaveValue('Altbau Nord');
  await expect(page.getByLabel('Status')).toHaveValue('offer');
  await expect(page.getByLabel('Höhe von Erdgeschoss')).toHaveValue('2.750');
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeDisabled();
});

test('Rückgängig nimmt zuerst eine gerade begonnene Eingabe zurück', async ({ page }) => {
  await createProject(page, 'Alt');
  await enter(page.getByLabel('Titel'), 'Neu');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByLabel('Titel')).toHaveValue('Alt');
  await expect(page.getByRole('heading', { name: 'Alt' })).toBeVisible();
});

test('eine Tipppause genügt zum Speichern, auch ohne das Feld zu verlassen', async ({ page }) => {
  await createProject(page, 'Notizen');
  await page.getByLabel('Notizen').pressSequentially('Kunde mag Eiche ');
  await expect(page.getByRole('region', { name: 'Verlauf' }).getByRole('listitem')).toHaveCount(1);
  await expect(page.getByLabel('Notizen')).toHaveValue('Kunde mag Eiche ');
  await saved(page);
  const url = page.url();
  const context = page.context();
  await page.close({ runBeforeUnload: false });
  const next = await context.newPage();
  await next.goto(url);
  await expect(next.getByLabel('Notizen')).toHaveValue('Kunde mag Eiche ');
});

test('begonnene Eingaben gehen beim Ausblenden und Verlassen nicht verloren', async ({ page }) => {
  await createProject(page, 'Eins');
  await enter(page.getByLabel('Titel'), 'Zwei');
  await page.getByRole('button', { name: 'Projektdaten ausblenden' }).click();
  await expect(page.getByRole('heading', { name: 'Zwei' })).toBeVisible();
  await page.getByRole('button', { name: 'Ansicht' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Projektdaten' }).click();
  await enter(page.getByLabel('Titel'), 'Drei');
  await backToDashboard(page);
  await expect(page.getByRole('link', { name: 'Drei' })).toBeVisible();
});

test('ungültige Eingaben werden erklärt und nicht gespeichert', async ({ page }) => {
  await createProject(page, 'Gültig');
  await enter(page.getByLabel('Titel'), '  ');
  await page.getByLabel('Titel').press('Enter');
  await expect(page.getByText('Ein Titel ist nötig.')).toBeVisible();
  await expect(page.getByLabel('Titel')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Titel').press('Escape');
  await expect(page.getByLabel('Titel')).toHaveValue('Gültig');

  await page.getByRole('button', { name: 'Geschoss hinzufügen' }).click();
  await enter(page.getByLabel('Höhe von Erdgeschoss'), 'hoch');
  await page.getByLabel('Höhe von Erdgeschoss').press('Enter');
  await expect(page.getByText('Die Höhe muss größer als 0 sein.')).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(page.getByLabel('Höhe von Erdgeschoss')).toHaveValue('2.500');
});

test('zwei Fenster überschreiben sich nicht gegenseitig', async ({ page, context }) => {
  await createProject(page, 'Gemeinsam');
  const other = await context.newPage();
  await other.goto(page.url());
  await enter(other.getByLabel('Titel'), 'Aus Fenster 2');
  await other.getByLabel('Titel').press('Enter');
  await saved(other);

  await enter(page.getByLabel('Titel'), 'Aus Fenster 1');
  await page.getByLabel('Titel').press('Enter');
  await expect(
    page.getByRole('alert').filter({ hasText: 'in einem anderen Fenster geändert' }),
  ).toBeVisible();
  await expect(page.getByLabel('Titel')).toBeDisabled();
  page.on('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Neu laden' }).click();
  await expect(page.getByLabel('Titel')).toHaveValue('Aus Fenster 2');
});

test('ein Speicherfehler wird gemeldet und lässt sich wiederholen', async ({ page }) => {
  await createProject(page, 'Voll');
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function () {
      IDBObjectStore.prototype.add = original;
      throw new DOMException('voll', 'QuotaExceededError');
    };
  });
  await page.getByLabel('Status').selectOption('Beauftragt');
  await expect(
    page.getByRole('alert').filter({ hasText: 'ließen sich nicht speichern' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await saved(page);
  await page.reload();
  await expect(page.getByLabel('Status')).toHaveValue('ordered');
});

test('ein unbekanntes Projekt führt mit Erklärung zurück zur Übersicht', async ({ page }) => {
  await page.goto('/#/projekt/gibt-es-nicht');
  await expect(page.getByRole('alert').filter({ hasText: 'nicht gespeichert' })).toBeVisible();
  await page.getByRole('link', { name: 'Zur Projektübersicht' }).click();
  await expect(page.getByRole('heading', { name: 'Projekte' })).toBeVisible();
});
