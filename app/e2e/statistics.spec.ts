import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';

// 0.5 Schritt 3: Statistik offline – leere Saison, Charge mit Keimquote laut Hersteller (E9),
// Aussaat, Keimung, Verlust und Ernte; Kennzahlen mit Diagramm und Tabellen, CSV-Export; axe.
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 150_000 });

async function goOffline(page: Page, context: BrowserContext) {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  await expect(page.getByTestId('home-workspace')).toBeVisible();
  await context.setOffline(true);
}

async function noAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
}

async function addEvent(
  page: Page,
  kind: string,
  fill: (form: ReturnType<Page['getByTestId']>) => Promise<void>,
  message: string,
) {
  const add = page.getByTestId('event-add');
  await add.getByLabel('Was').selectOption({ label: kind });
  await fill(add);
  await add.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-message')).toHaveText(message);
}

test('Statistik offline: Kennzahlen, Diagramm, Tabellen, CSV', async ({ page, context }) => {
  await goOffline(page, context);
  const season = new Date().getFullYear();

  // Leere Saison
  await page.goto('./#/garten/statistik');
  await expect(page.locator('main h1')).toHaveText('Statistik');
  await expect(page.getByRole('heading', { name: `Saison ${season}` })).toBeVisible();
  await expect(page.getByTestId('stats-empty')).toHaveText(
    'Für diese Saison gibt es noch keine Daten.',
  );
  await noAxeViolations(page);

  // Charge mit Keimquote laut Hersteller
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Tomate' });
  await create.getByLabel('Anfangsbestand (optional)').fill('20');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await page.getByRole('button', { name: 'Angaben bearbeiten' }).click();
  const manufacturer = page.getByLabel('Keimquote laut Hersteller (%)');
  await manufacturer.fill('120');
  await page.getByTestId('lot-edit').getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('lot-edit-error')).toContainText('ganze Zahl von 1 bis 100');
  await manufacturer.fill('90');
  await page.getByTestId('lot-edit').getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByTestId('lot-facts').locator('[data-field="manufacturerGermination"]'),
  ).toContainText('90 %');

  // Aussaat aus der Charge, Keimung, Verlust, zwei Ernten
  await page.getByRole('link', { name: 'Aus dieser Charge aussäen' }).click();
  const start = page.getByTestId('group-start');
  await start.getByLabel('Anzahl (Samen/Pflanzen)').fill('8');
  await start.getByRole('button', { name: 'Anbau anlegen' }).click();
  await page.getByRole('link', { name: '„Tomate“ öffnen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await addEvent(
    page,
    'Keimung',
    (form) => form.getByLabel('Gekeimt (Anzahl)').fill('6'),
    'Keimung erfasst.',
  );
  await addEvent(
    page,
    'Verlust',
    (form) => form.getByLabel('Verloren (Anzahl)').fill('2'),
    'Verlust erfasst.',
  );
  await addEvent(
    page,
    'Ernte',
    async (form) => {
      await form.getByLabel('Menge').fill('1,5');
      await form.getByLabel('Einheit').selectOption({ label: 'Kilogramm' });
    },
    'Ernte erfasst.',
  );
  await addEvent(
    page,
    'Ernte',
    async (form) => {
      await form.getByLabel('Menge').fill('3');
      await form.getByLabel('Einheit').selectOption({ label: 'Stück' });
    },
    'Ernte erfasst.',
  );

  // Statistik über den Reiter
  await page.goto('./#/garten');
  await page
    .getByRole('navigation', { name: 'Bereiche des Gartens' })
    .getByRole('link', { name: 'Statistik' })
    .click();
  await expect(page.locator('main h1')).toHaveText('Statistik');
  await expect(page.getByTestId('stats-overview')).toHaveText(
    '1 Anbaugruppe/n begonnen · geerntet: 1,5 kg, 3 Stück',
  );
  await expect(page.getByTestId('stats-yield-plant').locator('tbody tr')).toHaveText([
    /Tomate\s*1,5 kg\s*3\s*–\s*2/,
  ]);
  await expect(page.getByTestId('bar-chart').first()).toBeVisible();
  await expect(page.getByTestId('stats-germination-plant').locator('tbody tr')).toHaveText([
    /Tomate\s*8\s*6\s*75 %/,
  ]);
  await expect(page.getByTestId('stats-germination-lot').locator('tbody tr')).toHaveText([
    /Tomate\s*75 %\s*–\s*90 %/,
  ]);
  await expect(page.getByTestId('stats-losses').locator('tbody tr')).toHaveText([/Tomate\s*2\s*1/]);
  await expect(page.getByText('Für diese Saison gibt es keinen Plan.')).toBeVisible();
  await noAxeViolations(page);
  // Schmaler Bildschirm (wie in CI mit breiterer Schrift): Tabellen scrollen waagrecht und
  // müssen dann per Tastatur erreichbar sein (axe „scrollable-region-focusable“).
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 280, height: 800 });
  const scrolls = await page
    .locator('.table-scroll')
    .evaluateAll((regions) => regions.some((region) => region.scrollWidth > region.clientWidth));
  expect(scrolls).toBe(true);
  await noAxeViolations(page);
  if (viewport) await page.setViewportSize(viewport);

  // CSV-Export
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('stats-export').click(),
  ]);
  expect(download.suggestedFilename()).toBe(`seedly-statistik-${season}.csv`);
  const path = await download.path();
  const csv = await readFile(path, 'utf8');
  expect(csv).toContain('Bereich;Name;Kennzahl;Wert;Einheit;ungefähr');
  expect(csv).toContain('Ertrag je Pflanze;Tomate;Gewicht;1,5;kg;');
  expect(csv).toContain('Keimquote je Charge;Tomate;Keimquote laut Hersteller;90;%;');

  // Das Vorjahr ohne Daten ist nicht wählbar; nach dem Neuladen bleibt alles
  await expect(
    page.getByTestId('stats-season').locator(`option[value="${season - 1}"]`),
  ).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('stats-overview')).toContainText('1,5 kg');
});
