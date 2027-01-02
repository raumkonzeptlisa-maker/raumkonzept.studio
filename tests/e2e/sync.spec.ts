import { expect, test, type Page } from '@playwright/test';
import { accept, button, checkAccessibility, newEmail, newPage, PASSWORD } from './account';
import { createProject, enter, row, rowAction, saved } from './helpers';
import { command, linkIn, mailedLink, totp } from './server';

const state = (page: Page) => page.getByTestId('studio-state');
const synced = (page: Page) => expect(state(page)).toHaveText('Im Studio', { timeout: 15_000 });
const heading = (page: Page, title: string) =>
  expect(page.getByRole('heading', { level: 1 })).toContainText(title);

async function rename(page: Page, title: string) {
  const field = page.getByLabel('Titel', { exact: true });
  await enter(field, title);
  await field.press('Enter');
  await saved(page);
}
async function syncNow(page: Page) {
  await state(page).click();
  await page.getByRole('menuitem', { name: 'Jetzt abgleichen' }).click();
}
async function openPanel(page: Page, name: string) {
  await page.getByRole('tab', { name, exact: true }).click();
}

/** Zwei Personen mit eigenem Browser, also zwei Geräte und ein Studio. */
test('ein Projekt im Studio: teilen, offline ändern, Konflikt lösen, löschen', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const [ownerEmail, memberEmail] = [newEmail(), newEmail()];
  await accept(page, linkIn(command('studio-anlegen', 'Studio Nord', ownerEmail)), 'Kim Inhaber');
  await enter(page.getByLabel('Passwort', { exact: true }), PASSWORD);
  await button(page, 'Zweiten Faktor einrichten').click();
  const secret = await page.getByTestId('totp-secret').innerText();
  await enter(page.getByLabel('Code aus der Authenticator-App'), totp(secret));
  await button(page, 'Einrichtung abschließen').click();
  await expect(page.getByTestId('backup-codes')).toBeVisible();
  await page.getByRole('link', { name: 'Studio Nord' }).click();
  await enter(page.getByLabel('E-Mail-Adresse'), memberEmail);
  await page.getByLabel('Rolle', { exact: true }).selectOption('designer');
  await button(page, 'Einladen').click();
  const member = await newPage(browser);
  await accept(member, await mailedLink(memberEmail, 'Einladung zu Studio Nord'), 'Robin Team');

  // Teilen, samt Datei und Aufgabe.
  await createProject(page, 'Gemeinsam');
  await openPanel(page, 'Aufgaben');
  await button(page, 'Aufgabe anlegen').click();
  const dialog = page.getByRole('dialog');
  await enter(dialog.getByLabel('Titel'), 'Aufmaß nehmen');
  await dialog.getByRole('button', { name: 'Aufgabe anlegen' }).click();
  await openPanel(page, 'Dateien');
  await page
    .getByTestId('add-files')
    .setInputFiles({ name: 'Notiz.txt', mimeType: 'text/plain', buffer: Buffer.from('Inhalt') });
  await expect(button(page, 'Notiz.txt sichern')).toBeVisible();
  await button(page, 'Ins Studio legen …').click();
  await expect(dialog).toContainText('Mit ins Studio kommen: 1 Aufgabe und 1 Datei.');
  await checkAccessibility(page, true);
  await dialog.getByRole('button', { name: 'Ins Studio legen' }).click();
  await synced(page);

  // Das zweite Gerät lädt alles beim Öffnen.
  await member.goto('/#/');
  await expect(row(member, 'Gemeinsam')).toContainText('noch nicht auf diesem Gerät');
  await member.getByRole('link', { name: 'Gemeinsam' }).click();
  await synced(member);
  await openPanel(member, 'Dateien');
  await expect(button(member, 'Notiz.txt sichern')).toBeVisible();
  await openPanel(member, 'Aufgaben');
  await expect(member.getByRole('button', { name: 'Aufmaß nehmen' })).toBeVisible();

  // Ohne Verbindung weiterarbeiten. Danach kommt die Änderung von selbst an.
  await member.context().setOffline(true);
  await rename(member, 'Offline geändert');
  await expect(state(member)).toHaveText('Ohne Verbindung', { timeout: 15_000 });
  await member.context().setOffline(false);
  await synced(member);
  await syncNow(page);
  await heading(page, 'Offline geändert');

  // Beide ändern. Der eigene Stand gilt, der andere bleibt abrufbar.
  await rename(page, 'Stand von Kim');
  await synced(page);
  await member.context().setOffline(true);
  await rename(member, 'Stand von Robin');
  await rename(page, 'Stand von Kim 2');
  await syncNow(page);
  await synced(page);
  await member.context().setOffline(false);
  await expect(state(member)).toHaveText('Entscheidung nötig', { timeout: 15_000 });
  await button(member, 'Entscheiden …').click();
  await checkAccessibility(member, true);
  await button(member, 'Beide behalten').click();
  await heading(member, 'Stand von Kim 2');
  await member.goto('/#/');
  await expect(row(member, 'Stand von Robin (Kopie)')).toContainText('Auf diesem Gerät');

  await page.goto('/#/');
  await rowAction(page, 'Stand von Kim 2', 'Archivieren');
  await expect(page.getByText('wurde archiviert')).toBeVisible();
  await page.getByLabel('Nach Status filtern').selectOption('Alle');
  await rowAction(page, 'Stand von Kim 2', 'Im Studio endgültig löschen …');
  await button(page, 'Endgültig löschen').click();
  await expect(page.getByText('wurde im Studio gelöscht')).toBeVisible();
  await expect(row(page, 'Stand von Kim 2')).toHaveCount(0);

  await member.reload();
  await member.getByLabel('Nach Status filtern').selectOption('Alle');
  await expect(row(member, 'Stand von Kim 2')).toContainText('im Studio nicht mehr vorhanden');
  await member.getByRole('link', { name: 'Stand von Kim 2' }).click();
  await button(member, 'Nur auf diesem Gerät behalten').click();
  await expect(state(member)).toHaveCount(0);
});
