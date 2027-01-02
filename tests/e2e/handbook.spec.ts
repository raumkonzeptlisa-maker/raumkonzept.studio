import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createProject, enter } from './helpers';

test('das Handbuch öffnet sich beim passenden Kapitel und führt zurück', async ({ page }) => {
  await createProject(page, 'Handbuch');
  await page.getByRole('link', { name: 'Grundriss' }).click();
  await page.getByRole('link', { name: 'Handbuch' }).click();
  await expect(page.getByRole('heading', { name: 'Grundriss' })).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await enter(page.getByRole('searchbox'), 'Zuschnitt');
  await expect(page.getByRole('heading', { name: 'Kunden' })).toBeHidden();
  await expect(page.getByRole('heading', { name: /^Einkauf, Zuschnitt/ })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(/\/grundriss$/);
});

test('die Seite lädt nichts von fremden Adressen', async ({ page }) => {
  await page.goto('/');
  const blocked = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener('securitypolicyviolation', (event) =>
          resolve(event.violatedDirective),
        );
        void fetch('https://fremd.example/').catch(() => undefined);
      }),
  );
  expect(blocked).toBe('connect-src');
});
