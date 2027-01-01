import { expect, type Locator, type Page } from '@playwright/test';

/** Ersetzt den Inhalt durch echte Tastendrücke. `fill` erreicht React über Firefox nicht. */
export async function enter(field: Locator, text: string): Promise<void> {
  await field.press('ControlOrMeta+a');
  await field.press('Backspace');
  await field.pressSequentially(text);
}

export async function createProject(page: Page, title: string): Promise<void> {
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Projekt anlegen' }).click();
  await enter(page.getByLabel('Titel'), title);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

export const saved = (page: Page) =>
  expect(page.getByTestId('save-state')).toHaveText('Gespeichert');

export async function backToDashboard(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Projekte' }).click();
  await expect(page.getByRole('heading', { name: 'Projekte' })).toBeVisible();
}

export async function rowAction(page: Page, title: string, action: string): Promise<void> {
  await page.getByRole('button', { name: `Aktionen für ${title}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

export const row = (page: Page, title: string) =>
  page.getByRole('row').filter({ has: page.getByRole('link', { name: title, exact: true }) });
