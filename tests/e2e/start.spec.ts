import { expect, test } from '@playwright/test';

test('die App startet ohne Fehler', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'INTERIOR STUDIO' })).toBeVisible();
  expect(errors).toEqual([]);
});
