import { expect, test, type Page } from '@playwright/test';
import { accept, button, checkAccessibility, newEmail, newPage, PASSWORD } from './account';
import { createProject, enter } from './helpers';
import { command, linkIn, mailedLink, totp } from './server';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/#/anmelden');
  await page.reload();
  await enter(page.getByLabel('E-Mail-Adresse'), email);
  await enter(page.getByLabel('Passwort', { exact: true }), password);
  await button(page, 'Anmelden').click();
}

test('vom Einrichtungsbefehl bis zum entfernten Mitglied', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const [ownerEmail, memberEmail] = [newEmail(), newEmail()];

  // Erste Person: Einladung annehmen, der Pflichtfaktor sperrt das Studio.
  const link = linkIn(command('studio-anlegen', 'Studio Süd', ownerEmail));
  await accept(page, link, 'Kim Beispiel');
  await expect(page).toHaveURL(/#\/konto$/);
  await expect(page.getByText('bleibt der Zugang zum Studio gesperrt')).toBeVisible();
  // Das gesperrte Studio führt hierher zurück, ohne begonnene Eingaben zu verwerfen.
  await enter(page.getByLabel('Passwort', { exact: true }), PASSWORD);
  const back = page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let changes = 0;
        window.addEventListener('hashchange', () => ++changes === 2 && resolve());
      }),
  );
  await page.getByRole('link', { name: 'Studio Süd' }).click();
  await back;
  await expect(page).toHaveURL(/#\/konto$/);
  await expect(page.getByLabel('Passwort', { exact: true })).toHaveValue(PASSWORD);

  await button(page, 'Zweiten Faktor einrichten').click();
  await expect(page.getByRole('img', { name: 'QR-Code' })).toBeVisible();
  const secret = await page.getByTestId('totp-secret').innerText();
  await checkAccessibility(page, true);
  const code = page.getByLabel('Code aus der Authenticator-App');
  await enter(code, '000000');
  await button(page, 'Einrichtung abschließen').click();
  await expect(page.getByText('Dieser Code stimmt nicht.')).toBeVisible();
  await enter(code, totp(secret));
  await button(page, 'Einrichtung abschließen').click();
  const codeList = page.getByTestId('backup-codes').locator('li');
  await expect(codeList).toHaveCount(10);
  const backupCodes = await codeList.allInnerTexts();
  await checkAccessibility(page, true);

  // Einladen, Rolle und Recht ändern.
  await page.getByRole('link', { name: 'Studio Süd' }).click();
  await enter(page.getByLabel('E-Mail-Adresse'), memberEmail);
  await button(page, 'Einladen').click();
  await expect(page.getByText(`Die Einladung an ${memberEmail} ist verschickt.`)).toBeVisible();
  const member = await newPage(browser);
  await accept(member, await mailedLink(memberEmail, 'Einladung zu Studio Süd'), 'Robin Muster');
  await member.getByRole('link', { name: 'Studio Süd' }).click();
  await expect(member.getByText('Kim Beispiel')).toBeVisible();
  await expect(member.getByRole('combobox')).toHaveCount(0);
  await expect(button(member, 'Einladen')).toHaveCount(0);

  await page.reload();
  // Zwei schnelle Änderungen, die Antwort auf die erste kommt absichtlich verspätet.
  await expect(page.getByLabel('Rolle von Robin Muster')).toBeVisible();
  let late: Promise<void> | undefined;
  await page.route('**/members', async (route) => {
    const response = await route.fetch();
    if (!late) await (late = new Promise((resolve) => setTimeout(resolve, 1500)));
    await route.fulfill({ response });
  });
  await page.getByLabel('Rolle von Robin Muster').selectOption('contributor');
  await page.getByLabel('Robin Muster darf Einkaufspreise sehen').click();
  await expect(page.getByLabel('Robin Muster darf Einkaufspreise sehen')).toBeChecked();
  await late;
  // Die verspätete Antwort muss auch in der Oberfläche angekommen sein.
  await page.waitForTimeout(500);
  await expect(page.getByLabel('Rolle von Robin Muster')).toHaveValue('contributor');
  await expect(page.getByLabel('Robin Muster darf Einkaufspreise sehen')).toBeChecked();
  await page.unroute('**/members');
  await page.getByLabel('Rolle von Kim Beispiel').selectOption('designer');
  await expect(page.getByText('mindestens eine Person als Inhaber')).toBeVisible();
  await expect(page.getByLabel('Rolle von Kim Beispiel')).toHaveValue('owner');
  await checkAccessibility(page, true);
  await page.reload();
  await expect(page.getByLabel('Rolle von Robin Muster')).toHaveValue('contributor');

  // Entfernen wirkt sofort.
  await button(page, 'Robin Muster entfernen').click();
  await button(page, 'Entfernen').click();
  await expect(page.getByText(memberEmail)).toHaveCount(0);
  await member.reload();
  await expect(member.getByText('Das gibt es nicht oder nicht mehr.')).toBeVisible();

  // Abmelden, mit Ersatzcode wieder hinein.
  await button(page, 'Konto von Kim Beispiel').click();
  await page.getByRole('menuitem', { name: 'Abmelden' }).click();
  // Sonst bricht das folgende Neuladen die Abmeldung ab.
  await expect(page.getByRole('link', { name: 'Anmelden' })).toBeVisible();
  await signIn(page, ownerEmail, 'falsch-falsch-falsch');
  await expect(page.getByText('E-Mail-Adresse oder Passwort stimmt nicht.')).toBeVisible();
  await signIn(page, ownerEmail, PASSWORD);
  await button(page, 'Ersatzcode verwenden').click();
  await enter(page.getByLabel('Ersatzcode'), backupCodes[0] ?? '');
  await button(page, 'Bestätigen').click();
  await expect(page.getByRole('heading', { name: 'Konto und Sicherheit' })).toBeVisible();
});

test('Passwort vergessen und neu festlegen', async ({ page }) => {
  const email = newEmail();
  await accept(page, linkIn(command('studio-anlegen', 'Studio West', email)), 'Alex Probe');
  await page.context().clearCookies();
  await page.goto('/#/passwort');
  await page.reload();
  await enter(page.getByLabel('E-Mail-Adresse'), email);
  await button(page, 'Link anfordern').click();
  await expect(page.getByText('Falls es zu dieser Adresse ein Konto gibt')).toBeVisible();
  await checkAccessibility(page);

  const reset = await mailedLink(email, 'Passwort zurücksetzen');
  await page.goto(`/${reset}`);
  await enter(page.getByLabel(/^Neues Passwort/), `${PASSWORD}-neu`);
  await enter(page.getByLabel('Passwort wiederholen'), 'etwas anderes');
  await button(page, 'Passwort festlegen').click();
  await expect(page.getByText('Die beiden Passwörter sind nicht gleich.')).toBeVisible();
  await enter(page.getByLabel('Passwort wiederholen'), `${PASSWORD}-neu`);
  await button(page, 'Passwort festlegen').click();
  await expect(page.getByText('Das Passwort ist geändert.')).toBeVisible();
  await signIn(page, email, `${PASSWORD}-neu`);
  await expect(page.getByRole('heading', { name: 'Konto und Sicherheit' })).toBeVisible();
});

test('ohne Server bleibt die App vollständig und zeigt kein Konto', async ({ page }) => {
  await page.route('**/api/**', (route) => route.abort());
  await createProject(page, 'Ohne Server');
  await page.goto('/#/');
  await expect(page.getByRole('link', { name: 'Ohne Server' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Anmelden' })).toHaveCount(0);
  await page.goto('/#/konto');
  await expect(page.getByText('Der Server ist nicht erreichbar.')).toBeVisible();
});

test('mit Server lässt sich die App auch ohne Konto benutzen', async ({ page }) => {
  await createProject(page, 'Ohne Konto');
  await page.goto('/#/');
  await expect(page.getByRole('link', { name: 'Anmelden' })).toBeVisible();
  await page.getByRole('link', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await checkAccessibility(page);
});
