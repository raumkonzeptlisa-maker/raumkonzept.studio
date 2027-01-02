import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { accept, button, checkAccessibility, newEmail, newPage, PASSWORD } from './account';
import { backToDashboard, createProject, enter, rowAction, saved } from './helpers';
import { command, linkIn, mailedLink, totp } from './server';

/** Ein Bild von einem Pixel Größe. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const file = (name: string, content: string | Buffer) => ({
  name,
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(content),
});
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const inDays = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

async function createTask(page: Page, title: string, dueOn?: string) {
  await button(page, 'Aufgabe anlegen').first().click();
  await enter(dialog(page).getByLabel('Titel'), title);
  if (dueOn) await dialog(page).getByLabel('Fällig am').fill(dueOn);
  await button(page, 'Aufgabe anlegen').last().click();
  await expect(dialog(page)).toHaveCount(0);
}

test('Aufgaben und Termine im Projekt und in der Planung, auch nach dem Neuladen', async ({
  page,
}) => {
  await createProject(page, 'Altbau');
  await createTask(page, 'Fliesen bestellen', inDays(-1));
  await createTask(page, 'Ohne Eile');
  await tab(page, 'Termine').click();
  await button(page, 'Termin anlegen').click();
  await enter(dialog(page).getByLabel('Titel'), 'Aufmaß');
  await dialog(page).getByLabel('Ganztägig').click();
  await dialog(page).getByLabel('Beginn').fill(inDays(3));
  await expect(dialog(page).getByLabel('Ende')).toHaveValue(inDays(3));
  await dialog(page).getByLabel('Ende').fill(inDays(2));
  await button(page, 'Termin anlegen').last().click();
  await expect(dialog(page)).toContainText('Das Ende liegt vor dem Beginn.');
  await dialog(page).getByLabel('Ende').fill(inDays(4));
  await button(page, 'Termin anlegen').last().click();
  await expect(page.getByRole('list', { name: 'Termine' })).toContainText('Aufmaß');

  await page.goto('about:blank');
  await page.goto('/#/planung');
  const list = (name: string) => page.getByRole('list', { name, exact: true });
  await expect(list('Überfällig')).toContainText('Fliesen bestellen');
  await expect(list('Überfällig')).toContainText('Altbau');
  await expect(list('Nächste sieben Tage')).toContainText('Aufmaß');
  await expect(list('Ohne Datum')).toContainText('Ohne Eile');

  await page.getByLabel('„Fliesen bestellen“ erledigt').click();
  await expect(list('Überfällig')).toHaveCount(0);
  await page.getByLabel('Nach Stand filtern').selectOption('Erledigt und vergangen');
  await expect(page.getByLabel('„Fliesen bestellen“ erledigt')).toBeChecked();
  await page.getByLabel('Nach Stand filtern').selectOption('Offen und anstehend');

  await button(page, 'Aufmaß').click();
  const download = page.waitForEvent('download');
  await button(page, 'Als Kalenderdatei ausgeben').click();
  const calendar = await download;
  expect(calendar.suggestedFilename()).toBe('Aufmaß.ics');
  const text = readFileSync(await calendar.path(), 'utf8');
  expect(text).toContain(`DTSTART;VALUE=DATE:${inDays(3).replaceAll('-', '')}`);
  expect(text).toContain(`DTEND;VALUE=DATE:${inDays(5).replaceAll('-', '')}`);

  await button(page, 'Termin löschen …').click();
  await button(page, 'Endgültig löschen').click();
  await expect(page.getByText('„Aufmaß“ wurde gelöscht.')).toBeVisible();

  // Was zu einem archivierten Projekt gehört, ruht.
  await backToDashboard(page);
  await rowAction(page, 'Altbau', 'Archivieren');
  await expect(page.getByRole('link', { name: 'Altbau', exact: true })).toHaveCount(0);
  await page.goto('/#/planung');
  await expect(page.getByText('Noch keine Aufgaben und Termine.')).toBeVisible();
});

test('Dateien hinzufügen, ansehen, ersetzen, sichern und löschen', async ({ page }) => {
  await createProject(page, 'Loft');
  await tab(page, 'Dateien').click();
  const panel = page.getByTestId('files');
  const add = (...files: ReturnType<typeof file>[]) =>
    page.getByTestId('add-files').setInputFiles(files);
  await add(file('Foto.png', PNG), file('Plan.pdf', 'eins'), file('Programm.exe', 'x'));
  await expect(panel).toContainText('2 Dateien hinzugefügt.');
  await expect(panel.getByRole('alert')).toContainText('Programm.exe: Diese Art von Datei');
  await add(file('Plan.pdf', 'zwei'));
  await expect(panel).toContainText('Fassung 2');

  await button(page, 'Foto.png ansehen').click();
  const image = dialog(page).getByRole('img');
  await expect(image).toBeVisible();
  expect(await image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(1);
  await button(page, 'Schließen').click();
  await expect(button(page, 'Plan.pdf ansehen')).toHaveCount(0);

  await page.reload();
  await tab(page, 'Dateien').click();
  await page.getByText('Frühere Fassungen (1)').click();
  const save = async (name: string) => {
    const download = page.waitForEvent('download');
    await button(page, name).click();
    const result = await download;
    return [result.suggestedFilename(), readFileSync(await result.path(), 'utf8')];
  };
  expect(await save('Plan.pdf sichern')).toEqual(['Plan.pdf', 'zwei']);
  expect(await save('Plan.pdf, Fassung 1 sichern')).toEqual(['Plan (Fassung 1).pdf', 'eins']);

  await button(page, 'Plan.pdf löschen').click();
  await button(page, 'Endgültig löschen').click();
  await expect(panel).not.toContainText('Frühere Fassungen');
  expect(await save('Plan.pdf sichern')).toEqual(['Plan.pdf', 'eins']);
});

test('der Export nimmt alles mit, ohne Kundendaten bleibt alles draußen', async ({
  page,
}, info) => {
  await createProject(page, 'Praxis');
  await createTask(page, 'Geheimer Anruf');
  await tab(page, 'Dateien').click();
  await page.getByTestId('add-files').setInputFiles([file('Angebot.txt', 'Geheimer Preis')]);
  await expect(page.getByText('1 Datei hinzugefügt.')).toBeVisible();
  await saved(page);
  const exportAs = async (name: string, target: string) => {
    const download = page.waitForEvent('download');
    await button(page, name).click();
    await (await download).saveAs(target);
  };
  const [full, stripped] = [info.outputPath('voll.istudio'), info.outputPath('ohne.istudio')];
  await exportAs('Exportieren', full);
  await exportAs('Ohne Kundendaten exportieren', stripped);
  // Die Namen der Inhalte stehen auch in einer gepackten Datei lesbar im Verzeichnis.
  expect(readFileSync(full).includes('blobs/')).toBe(true);
  expect(readFileSync(stripped).includes('blobs/')).toBe(false);

  await backToDashboard(page);
  await rowAction(page, 'Praxis', 'Duplizieren');
  await page.getByRole('link', { name: 'Praxis (Kopie)' }).click();
  // Die Anordnung merkt sich den zuletzt offenen Reiter.
  await tab(page, 'Aufgaben').click();
  await expect(page.getByText('Noch keine Aufgaben.')).toBeVisible();
  await tab(page, 'Dateien').click();
  await expect(page.getByTestId('files')).toContainText('Angebot.txt');
  await backToDashboard(page);
  await rowAction(page, 'Praxis', 'Löschen …');
  await expect(page.getByRole('alertdialog')).toContainText('1 Aufgabe');
  await expect(page.getByRole('alertdialog')).toContainText('1 Datei');
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: /löschen/i })
    .click();
  await expect(page.getByRole('link', { name: 'Praxis', exact: true })).toHaveCount(0);

  await page.getByTestId('import-file').setInputFiles(full);
  await page.getByRole('link', { name: 'Praxis', exact: true }).click();
  await tab(page, 'Aufgaben').click();
  await expect(page.getByRole('list', { name: 'Aufgaben' })).toContainText('Geheimer Anruf');
  await tab(page, 'Dateien').click();
  await expect(page.getByTestId('files')).toContainText('Angebot.txt');
});

test('ein Studio plant gemeinsam, jede Rolle mit ihren Rechten', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const [ownerEmail, memberEmail] = [newEmail(), newEmail()];
  await accept(page, linkIn(command('studio-anlegen', 'Studio West', ownerEmail)), 'Kim Inhaber');
  await enter(page.getByLabel('Passwort', { exact: true }), PASSWORD);
  await button(page, 'Zweiten Faktor einrichten').click();
  const secret = await page.getByTestId('totp-secret').innerText();
  await enter(page.getByLabel('Code aus der Authenticator-App'), totp(secret));
  await button(page, 'Einrichtung abschließen').click();
  await expect(page.getByTestId('backup-codes')).toBeVisible();
  await page.getByRole('link', { name: 'Studio West' }).click();
  await enter(page.getByLabel('E-Mail-Adresse'), memberEmail);
  await page.getByLabel('Rolle', { exact: true }).selectOption('contributor');
  await button(page, 'Einladen').click();
  const member = await newPage(browser);
  await accept(member, await mailedLink(memberEmail, 'Einladung zu Studio West'), 'Robin Team');

  await page.goto('/#/planung');
  await page.getByLabel('Ort der Planung').selectOption('Studio West');
  await createTask(page, 'Nur für Kim');
  await button(page, 'Aufgabe anlegen').click();
  await enter(dialog(page).getByLabel('Titel'), 'Für Robin');
  await dialog(page).getByLabel('Zuständig').selectOption('Robin Team');
  await button(page, 'Aufgabe anlegen').last().click();
  await expect(page.getByText('Zuständig: Robin Team')).toBeVisible();

  await member.goto('/#/planung');
  await member.getByLabel('Ort der Planung').selectOption('Studio West');
  await expect(member.getByLabel('„Nur für Kim“ erledigt')).toBeDisabled();
  await expect(button(member, 'Termin anlegen')).toHaveCount(0);
  await member.getByLabel('Nach Zuständigkeit filtern').selectOption('Meine Aufgaben');
  await expect(button(member, 'Nur für Kim')).toHaveCount(0);

  // Beide haben dieselbe Aufgabe offen. Wer zuletzt speichert, erfährt von der Änderung.
  await button(member, 'Für Robin').click();
  await button(page, 'Für Robin').click();
  await expect(button(member, 'Aufgabe löschen …')).toHaveCount(0);
  await enter(dialog(member).getByLabel('Notiz'), 'Erledige ich');
  await button(member, 'Speichern').click();
  await expect(member.getByText('„Für Robin“ wurde gespeichert.')).toBeVisible();
  await enter(dialog(page).getByLabel('Titel'), 'Für Robin, eilig');
  await button(page, 'Speichern').click();
  await expect(dialog(page).getByRole('alert')).toContainText('Titel „Für Robin, eilig“');
  await expect(dialog(page).getByLabel('Notiz')).toHaveValue('Erledige ich');
  await member.context().close();
});

test('keine Verstöße gegen die Barrierefreiheit in Planung und Panels', async ({ page }) => {
  await createProject(page, 'Zugänglich');
  await createTask(page, 'Überfällige Aufgabe', inDays(-2));
  await checkAccessibility(page);
  await tab(page, 'Dateien').click();
  await page.getByTestId('add-files').setInputFiles([file('Foto.png', PNG)]);
  await expect(page.getByText('1 Datei hinzugefügt.')).toBeVisible();
  await checkAccessibility(page);
  await page.goto('/#/planung');
  await expect(page.getByLabel('„Überfällige Aufgabe“ erledigt')).toBeVisible();
  await checkAccessibility(page);
  await button(page, 'Termin anlegen').click();
  await checkAccessibility(page);
});
