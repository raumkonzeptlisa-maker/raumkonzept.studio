import { randomBytes } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Browser, type Page } from '@playwright/test';
import { enter } from './helpers';

export const PASSWORD = randomBytes(12).toString('hex');
export const newEmail = () => `${randomBytes(6).toString('hex')}@test.invalid`;
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/**
 * `notInFirefox`: Im langen Ablauf lässt axe das ferngesteuerte Firefox abstürzen, die Seiten
 * selbst laufen dort stabil. Chromium prüft in der CI ohne Ausnahme.
 */
export async function checkAccessibility(page: Page, notInFirefox = false) {
  if (notInFirefox && page.context().browser()?.browserType().name() === 'firefox') return;
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.flatMap(({ id, nodes }) =>
        nodes.map(({ html }) => `${id}: ${html.slice(0, 160)}`),
      ),
    ).toEqual([]);
  }
}

export async function accept(page: Page, link: string, name: string) {
  await page.goto(`/${link}`);
  await enter(page.getByLabel('Name'), name);
  await enter(page.getByLabel(/^Passwort \(mindestens/), PASSWORD);
  await enter(page.getByLabel('Passwort wiederholen'), PASSWORD);
  await button(page, 'Konto anlegen und beitreten').click();
  await expect(page.getByRole('heading', { name: 'Konto und Sicherheit' })).toBeVisible();
}

export const newPage = async (browser: Browser) => (await browser.newContext()).newPage();
