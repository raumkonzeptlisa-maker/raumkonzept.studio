import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { accept, button, checkAccessibility, newEmail, newPage, PASSWORD } from './account';
import { backToDashboard, createProject, enter, row, rowAction, saved } from './helpers';
import { command, linkIn, mailedLink, totp } from './server';

const SECRETS = ['Kim Beispiel', 'Musterweg', 'Musterstadt', 'kim@test.invalid', '0123 456'];

/** Der ganze lesbare Inhalt einer exportierten Datei, unabhängig vom Code der App gelesen. */
function contentOf(file: string): string {
  const zip = readFileSync(file);
  let text = '';
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const packed = zip.readUInt16LE(at + 8) !== 0;
    const start = at + 30 + zip.readUInt16LE(at + 26) + zip.readUInt16LE(at + 28);
    at = start + zip.readUInt32LE(at + 18);
    const data = zip.subarray(start, at);
    text += (packed ? inflateRawSync(data) : data).toString();
  }
  return text;
}

async function createClient(page: Page) {
  await page.goto('/#/kunden');
  await page.getByRole('link', { name: 'Kunde anlegen' }).click();
  await enter(page.getByLabel('Name', { exact: true }), 'Kim Beispiel');
  await enter(page.getByLabel('Straße und Hausnummer'), 'Musterweg 7');
  await enter(page.getByLabel('Ort', { exact: true }), 'Musterstadt');
  await enter(page.getByLabel('E-Mail-Adresse'), 'kim@test.invalid');
  await enter(page.getByLabel('Telefon'), '0123 456');
  await button(page, 'Kunde anlegen').click();
  await expect(page.getByRole('heading', { name: 'Kim Beispiel' })).toBeVisible();
}

const chooseClient = (page: Page) =>
  page
    .getByRole('list', { name: 'Kunden zur Auswahl' })
    .getByRole('button', { name: /^Kim/ })
    .click();

async function exportAs(page: Page, name: string, file: string) {
  const download = page.waitForEvent('download');
  await button(page, name).click();
  await (await download).saveAs(file);
}

test('Kunde anlegen, zuordnen, ändern und Räume anlegen, auch nach dem Neuladen', async ({
  page,
}) => {
  await createClient(page);
  const url = page.url();
  await createProject(page, 'Altbau');
  await chooseClient(page);
  const panel = page.getByRole('region', { name: 'Kunde', exact: true });
  await expect(panel).toContainText('Musterweg 7, Musterstadt');
  await expect(page.getByText('Jeder Raum gehört zu einem Geschoss.')).toBeVisible();
  await button(page, 'Geschoss hinzufügen').click();
  await button(page, 'Raum hinzufügen').click();
  await enter(page.getByLabel('Name von Raum 1'), 'Küche');
  await page.getByLabel('Name von Raum 1').press('Enter');
  await enter(page.getByLabel('Raumnummer von Küche'), '0.01');
  await page.getByLabel('Raumnummer von Küche').press('Enter');
  await button(page, 'Erdgeschoss löschen').click();
  await expect(page.getByText('Dazu gehören noch Räume')).toBeVisible();
  await saved(page);
  const project = page.url();

  await page.goto(url);
  await enter(page.getByLabel('Telefon'), '999');
  await button(page, 'Speichern').click();
  await expect(page.getByText('Gespeichert.')).toBeVisible();
  await page.getByRole('link', { name: 'Altbau' }).click();
  await expect(panel).toContainText('etwas anderes: Telefon.');
  await expect(panel).toContainText('0123 456');
  await button(page, 'Aus dem Verzeichnis übernehmen').click();
  await expect(panel).toContainText('999');
  await saved(page);

  await page.goto('about:blank');
  await page.goto(project);
  await expect(panel).toContainText('999');
  await expect(page.getByLabel('Name von Küche')).toHaveValue('Küche');
  await expect(page.getByLabel('Raumnummer von Küche')).toHaveValue('0.01');
  await backToDashboard(page);
  await enter(page.getByLabel('Projekte suchen'), 'beispiel');
  await expect(row(page, 'Altbau')).toContainText('Kim Beispiel');
});

test('exportiert ohne Kundendaten, löscht vollständig und übernimmt aus einer Datei', async ({
  page,
}, info) => {
  await createClient(page);
  await createProject(page, 'Loft');
  await chooseClient(page);
  const [full, stripped] = [info.outputPath('voll.istudio'), info.outputPath('ohne.istudio')];
  await exportAs(page, 'Exportieren', full);
  await exportAs(page, 'Ohne Kundendaten exportieren', stripped);
  await expect(page.getByText('Notizen prüft die App nicht')).toBeVisible();
  for (const secret of SECRETS) {
    expect(contentOf(full)).toContain(secret);
    expect(contentOf(stripped)).not.toContain(secret);
  }

  await page.goto('/#/kunden');
  await page.getByRole('link', { name: 'Kim Beispiel' }).click();
  await button(page, 'Archivieren').click();
  await button(page, 'Endgültig löschen …').click();
  await expect(page.getByRole('alertdialog')).toContainText('Loft');
  await page.getByLabel('Kopie auch aus diesen Projekten entfernen').click();
  await button(page, 'Endgültig löschen').click();
  await expect(page.getByText('Noch keine Kunden')).toBeVisible();
  const stored = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('interior-studio');
      request.onsuccess = () => resolve(request.result);
    });
    const areas = [...db.objectStoreNames].map(
      (name) =>
        new Promise((resolve) => {
          const request = db.transaction(name).objectStore(name).getAll();
          request.onsuccess = () => resolve(request.result);
        }),
    );
    const text = JSON.stringify(await Promise.all(areas));
    db.close();
    return text;
  });
  expect(stored).toContain('Loft');
  for (const secret of SECRETS) expect(stored).not.toContain(secret);

  await page.goto('/#/');
  await page.getByTestId('import-file').setInputFiles(full);
  await button(page, 'Als Kopie importieren').click();
  await page.getByRole('link', { name: 'Loft (Kopie)' }).click();
  await expect(page.getByText('Nur in diesem Projekt gespeichert')).toBeVisible();
  await button(page, 'Ins Verzeichnis übernehmen: Auf diesem Gerät').click();
  await expect(page.getByRole('link', { name: 'Im Kundenverzeichnis öffnen' })).toBeVisible();
});

test('ein Projekt kommt mit seinem früheren Status aus dem Archiv zurück', async ({ page }) => {
  await createProject(page, 'Praxis');
  await page.getByLabel('Status').selectOption('Beauftragt');
  await saved(page);
  await backToDashboard(page);
  await rowAction(page, 'Praxis', 'Archivieren');
  await page.getByLabel('Nach Status filtern').selectOption('Archiviert');
  await rowAction(page, 'Praxis', 'Wiederherstellen (Beauftragt)');
  await page.getByLabel('Nach Status filtern').selectOption('Alle');
  await expect(row(page, 'Praxis')).toContainText('Beauftragt');
});

test('neue Panels erscheinen auch in einer früher gespeicherten Anordnung', async ({ page }) => {
  await createProject(page, 'Anordnung');
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  await button(page, 'Kunde ausblenden').click();
  await expect(tab('Kunde')).toHaveCount(0);
  await page.reload();
  await expect(tab('Räume')).toBeVisible();
  await expect(tab('Kunde')).toHaveCount(0);
  // So sah der Eintrag aus, bevor es Kunden und Räume gab.
  await page.evaluate(() => {
    const key = 'interior-studio.layout.project';
    const layout = JSON.parse(localStorage.getItem(key) ?? '{}');
    delete layout.known;
    localStorage.setItem(key, JSON.stringify(layout));
  });
  await page.reload();
  await expect(tab('Kunde')).toBeVisible();
});

test('ein Studio nutzt ein gemeinsames Kundenverzeichnis', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const [ownerEmail, memberEmail] = [newEmail(), newEmail()];
  await accept(page, linkIn(command('studio-anlegen', 'Studio Ost', ownerEmail)), 'Kim Inhaber');
  await enter(page.getByLabel('Passwort', { exact: true }), PASSWORD);
  await button(page, 'Zweiten Faktor einrichten').click();
  const secret = await page.getByTestId('totp-secret').innerText();
  await enter(page.getByLabel('Code aus der Authenticator-App'), totp(secret));
  await button(page, 'Einrichtung abschließen').click();
  await expect(page.getByTestId('backup-codes')).toBeVisible();
  await page.getByRole('link', { name: 'Studio Ost' }).click();
  await enter(page.getByLabel('E-Mail-Adresse'), memberEmail);
  await page.getByLabel('Rolle', { exact: true }).selectOption('designer');
  await button(page, 'Einladen').click();
  const member = await newPage(browser);
  await accept(member, await mailedLink(memberEmail, 'Einladung zu Studio Ost'), 'Robin Team');

  const register = (from: Page) => from.getByLabel('Kundenverzeichnis');
  await page.goto('/#/kunden');
  await register(page).selectOption('Studio Ost');
  await page.getByRole('link', { name: 'Kunde anlegen' }).click();
  await enter(page.getByLabel('Name', { exact: true }), 'Gemeinsamer Kunde');
  await button(page, 'Kunde anlegen').click();
  await expect(page.getByRole('heading', { name: 'Gemeinsamer Kunde' })).toBeVisible();

  await member.goto('/#/kunden');
  await expect(member.getByText('Noch keine Kunden')).toBeVisible();
  await register(member).selectOption('Studio Ost');
  await member.getByRole('link', { name: 'Gemeinsamer Kunde' }).click();
  await enter(member.getByLabel('Telefon'), '111');
  await enter(page.getByLabel('Telefon'), '222');
  await button(member, 'Speichern').click();
  await expect(member.getByText('Gespeichert.')).toBeVisible();
  await button(page, 'Speichern').click();
  await expect(page.getByRole('alert')).toContainText('Telefon „222“');
  await expect(page.getByLabel('Telefon')).toHaveValue('111');

  await button(member, 'Archivieren').click();
  await expect(button(member, 'Wiederherstellen')).toBeVisible();
  await expect(button(member, 'Endgültig löschen …')).toHaveCount(0);
  await member.context().close();
});

test('keine Verstöße gegen die Barrierefreiheit auf den Seiten für Kunden', async ({ page }) => {
  await createClient(page);
  await checkAccessibility(page);
  await page.goto('/#/kunden');
  await expect(page.getByRole('link', { name: 'Kim Beispiel' })).toBeVisible();
  await checkAccessibility(page);
  await createProject(page, 'Zugänglich');
  await button(page, 'Geschoss hinzufügen').click();
  await button(page, 'Raum hinzufügen').click();
  await checkAccessibility(page);
  await button(page, 'Neuen Kunden anlegen').click();
  await checkAccessibility(page);
});
