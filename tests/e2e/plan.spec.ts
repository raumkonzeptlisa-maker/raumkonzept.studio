import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { button, checkAccessibility } from './account';
import { createProject, enter, saved } from './helpers';

const canvas = (page: Page) => page.getByTestId('plan-canvas');
const roomSize = (page: Page) => page.getByTestId('room-size');

async function openPlan(page: Page, title: string) {
  await createProject(page, title);
  await page.getByRole('link', { name: 'Grundriss', exact: true }).click();
  await button(page, 'Erdgeschoss anlegen').click();
  await expect(canvas(page)).toBeVisible();
}

/** Rechnet einen Punkt im Plan in einen Punkt auf der Zeichenfläche um. */
async function at(page: Page, x: number, y: number) {
  const element = canvas(page);
  const box = (await element.boundingBox())!;
  const zoom = Number(await element.getAttribute('data-zoom'));
  const [cx, cy] = (await element.getAttribute('data-center'))!.split(',').map(Number);
  return [
    box.x + box.width / 2 + (x - cx!) * zoom,
    box.y + box.height / 2 - (y - cy!) * zoom,
  ] as const;
}
async function clickPlan(page: Page, x: number, y: number) {
  await page.mouse.click(...(await at(page, x, y)));
}

test('der Referenzraum entsteht mit der Maus und mit der Tastatur gleich', async ({ page }) => {
  await openPlan(page, 'Mit der Maus');
  await button(page, 'Raum').click();
  await clickPlan(page, 0, 0);
  await clickPlan(page, 4200, 3600);
  await expect(roomSize(page)).toContainText('15,12 m²');
  await checkAccessibility(page);

  await openPlan(page, 'Mit der Tastatur');
  await button(page, 'Raum').press('Enter');
  await canvas(page).press('4');
  await page.keyboard.type('200 x 3600');
  await page.keyboard.press('Enter');
  await expect(roomSize(page)).toContainText('15,12 m²');
  await saved(page);
  await page.reload();
  await page.getByText('Räume (1)').click();
  await expect(button(page, 'Raum 1, 15,12 m²')).toBeVisible();
});

test('Tür, Maß, verschobene Wand, Warnung und Rückgängig', async ({ page }) => {
  await openPlan(page, 'Bearbeiten');
  await button(page, 'Raum').click();
  await clickPlan(page, 0, 0);
  await clickPlan(page, 4200, 3600);
  await button(page, 'Tür').click();
  await clickPlan(page, 2000, -50);
  await expect(page.getByTestId('selection')).toContainText('Tür');

  await button(page, 'Auswählen').click();
  await page.mouse.move(...(await at(page, 4257, 800)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, 4500, 900)), { steps: 4 });
  await page.mouse.move(...(await at(page, 5257, 900)), { steps: 4 });
  await page.mouse.up();
  await clickPlan(page, 1000, 3000);
  const width = page.getByLabel('Breite');
  await expect(width).toHaveValue(/^5[12]\d\d$/);
  await enter(width, '4,2 m');
  await width.press('Enter');
  await expect(roomSize(page)).toContainText('15,12 m²');

  await clickPlan(page, -57, 1000);
  await canvas(page).press('Delete');
  await expect(page.getByText('Raum 1 ist offen')).toBeVisible();
  await canvas(page).press('ControlOrMeta+z');
  await expect(page.getByText('Raum 1 ist offen')).toHaveCount(0);
});

test('gesperrte Ebene lässt sich nicht bearbeiten', async ({ page }) => {
  await openPlan(page, 'Ebenen');
  await button(page, 'Raum').click();
  await clickPlan(page, 0, 0);
  await clickPlan(page, 4200, 3600);
  await button(page, 'Wände gesperrt').click();
  await expect(button(page, 'Wand')).toBeDisabled();
  await clickPlan(page, 4257, 800);
  await expect(page.getByText('Im Plan, im Modell oder in der Liste unten')).toBeVisible();
});

test('im PDF 1:50 misst 1 m genau 20 mm', async ({ page }) => {
  await openPlan(page, 'Ausgabe für Köln');
  await button(page, 'Raum').click();
  await clickPlan(page, 0, 0);
  await clickPlan(page, 4200, 3600);
  await button(page, 'Als PDF').click();
  const download = page.waitForEvent('download');
  await button(page, 'PDF speichern').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/Ausgabe für Köln Grundriss Erdgeschoss 1-50\.pdf$/);
  const pdf = readFileSync(await file.path());
  const head = /\/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/.exec(pdf.toString('latin1'))!;
  const from = head.index + head[0].length;
  const content = inflateSync(pdf.subarray(from, from + Number(head[1]))).toString('latin1');
  const lengths = [...content.matchAll(/([\d.]+) ([\d.]+) m ([\d.]+) ([\d.]+) l S/g)].map(
    (line) => {
      const [a, b, c, d] = line.slice(1).map((value) => (Number(value) / 72) * 25.4);
      return Math.hypot(c! - a!, d! - b!);
    },
  );
  expect(lengths.filter((length) => Math.abs(length - 84) < 0.01)).toHaveLength(2);
});
