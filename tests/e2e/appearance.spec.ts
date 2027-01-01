import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { backToDashboard, createProject, enter } from './helpers';

const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const left = async (page: Page, name: string) => (await panel(page, name).boundingBox())?.x ?? -1;

async function choose(page: Page, role: 'menuitem' | 'menuitemcheckbox', name: string) {
  await page.getByRole('button', { name: 'Ansicht' }).click();
  await page.getByRole(role, { name }).click();
}

test('Panels lassen sich mit der Maus verschieben, die Anordnung bleibt erhalten', async ({
  page,
}) => {
  await createProject(page, 'Panels');
  expect(await left(page, 'Verlauf')).toBeGreaterThan(600);
  const tab = await page.getByRole('tab', { name: 'Verlauf' }).boundingBox();
  if (!tab) throw new Error('Reiter fehlt');
  await page.mouse.move(tab.x + 10, tab.y + 10);
  await page.mouse.down();
  await page.mouse.move(tab.x - 100, tab.y + 60, { steps: 5 });
  await page.mouse.move(40, 500, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => left(page, 'Verlauf')).toBeLessThan(100);

  await page.reload();
  await expect(panel(page, 'Verlauf')).toBeVisible();
  expect(await left(page, 'Verlauf')).toBeLessThan(100);

  await choose(page, 'menuitem', 'Anordnung zurücksetzen');
  await expect.poll(() => left(page, 'Verlauf')).toBeGreaterThan(600);
});

test('Panels lassen sich ohne Maus verschieben, aus- und einblenden', async ({ page }) => {
  await createProject(page, 'Tastatur');
  await page.getByRole('button', { name: 'Ansicht' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Aktives Panel an den rechten Rand' }).focus();
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await left(page, 'Projektdaten')) > (await left(page, 'Geschosse')))
    .toBe(true);

  await choose(page, 'menuitemcheckbox', 'Verlauf');
  await expect(panel(page, 'Verlauf')).toHaveCount(0);
  await page.reload();
  await expect(panel(page, 'Geschosse')).toBeVisible();
  await expect(panel(page, 'Verlauf')).toHaveCount(0);
  await choose(page, 'menuitemcheckbox', 'Verlauf');
  await expect(panel(page, 'Verlauf')).toBeVisible();
});

test('eine beschädigte Anordnung führt zur Standardanordnung', async ({ page }) => {
  await createProject(page, 'Kaputt');
  for (const value of ['{kaputt', '{"grid":{}}', 'null']) {
    await page.evaluate(
      (text) => localStorage.setItem('interior-studio.layout.project', text),
      value,
    );
    await page.reload();
    await expect(panel(page, 'Projektdaten')).toBeVisible();
    await expect(panel(page, 'Verlauf')).toBeVisible();
  }
});

test('das Erscheinungsbild folgt dem System oder der Auswahl', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass('dark');
  await page.getByRole('button', { name: 'Erscheinungsbild' }).click();
  await page.getByRole('menuitemradio', { name: 'Hell' }).click();
  await expect(page.locator('html')).not.toHaveClass('dark');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Projekte' })).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass('dark');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`keine Verstöße gegen die Barrierefreiheit (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const check = async () => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const found = violations.flatMap(({ id, nodes }) =>
        nodes.map(({ html }) => `${id}: ${html.slice(0, 160)}`),
      );
      expect(found).toEqual([]);
    };
    await createProject(page, 'Zugänglich');
    await page.getByRole('button', { name: 'Geschoss hinzufügen' }).click();
    await enter(page.getByLabel('Höhe von Erdgeschoss'), 'x');
    await expect(page.getByText('Die Höhe muss größer als 0 sein.')).toBeVisible();
    await check();
    await backToDashboard(page);
    await check();
    await page.getByRole('button', { name: 'Projekt anlegen' }).click();
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await check();
  });
}
