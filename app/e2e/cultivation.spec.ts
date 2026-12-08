import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.3 Schritt 2: Anbau offline – aus einer Charge aussäen (Bestand wird abgebucht), Keimung
// erfassen (tatsächliche Keimquote an der Charge), auspflanzen, aufteilen, Aussaat löschen
// (Rückbuchung); Daten überstehen Neuladen.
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

test('Anbau offline: aussäen aus Charge, Keimung, auspflanzen, aufteilen, löschen', async ({
  page,
  context,
}) => {
  await goOffline(page, context);

  // Beet anlegen
  await page.goto('./#/garten/flaechen');
  const area = page.getByTestId('area-add');
  await area.getByLabel('Name').fill('Beet 1');
  await area.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('area-add-message')).toHaveText('„Beet 1“ angelegt.');

  // Charge Tomate mit 50 Stück
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Tomate' });
  await create.getByLabel('Anfangsbestand (optional)').fill('50');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  const stock = page.locator('main').getByTestId('lot-stock');
  await expect(stock).toHaveText('50 Stück');

  // Von der Charge aus aussäen: Charge ist vorgewählt
  await page.getByRole('link', { name: 'Aus dieser Charge aussäen' }).click();
  await expect(page.locator('main h1')).toHaveText('Anbau');
  const start = page.getByTestId('group-start');
  await expect(start.getByLabel('Aus Charge')).toHaveValue(/.+/);
  await start.getByLabel('Anzahl (Samen/Pflanzen)').fill('20');
  await start.getByLabel('Datum').fill('2026-03-01');
  await start.getByRole('button', { name: 'Anbau anlegen' }).click();
  await expect(page.getByTestId('group-start-message')).toHaveText('„Tomate“ angelegt.');
  await expect(page.getByTestId('group')).toContainText('gesät 20 Pflanzen');
  await noAxeViolations(page);

  await page.getByRole('link', { name: '„Tomate“ öffnen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await expect(page.getByTestId('event')).toContainText(['Vorkultur · 20 Pflanzen']);

  // Keimung 18, Auspflanzen ins Beet
  const add = page.getByTestId('event-add');
  await add.getByLabel('Was').selectOption({ label: 'Keimung' });
  await add.getByLabel('Gekeimt (Anzahl)').fill('18');
  await add.getByLabel('Datum').fill('2026-03-08');
  await add.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-message')).toHaveText('Keimung erfasst.');
  await expect(page.getByTestId('group-germination')).toHaveText('Gekeimt: 18 von 20 (90 %)');
  await add.getByLabel('Was').selectOption({ label: 'Auspflanzen' });
  await add.getByLabel('Fläche').selectOption({ label: 'Beet 1' });
  await add.getByLabel('Datum').fill('2026-05-15');
  await add.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('group-facts')).toContainText('gepflanzt 18 Pflanzen · Beet 1');
  await noAxeViolations(page);

  // Aufteilen: 5 Pflanzen als eigene Gruppe
  const split = page.getByTestId('group-split');
  await split.getByLabel('Anzahl abteilen').fill('5');
  await split.getByRole('button', { name: 'Aufteilen' }).click();
  await expect(page.getByTestId('group-split-message')).toHaveText('5 Pflanzen abgeteilt.');
  await expect(page.getByTestId('group-facts')).toContainText('13 Pflanzen');

  // Charge: Bestand abgebucht, tatsächliche Keimquote, Buchung als „aus Anbau“
  await page.getByRole('link', { name: 'Tomate', exact: true }).first().click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await expect(stock).toHaveText('30 Stück');
  await expect(page.getByTestId('lot-sowing-germination')).toContainText('18 von 20 (90 %');
  await expect(page.getByTestId('lot-history')).toContainText('aus Anbau');
  await expect(page.getByTestId('lot-groups').getByRole('listitem')).toHaveCount(2);

  // Aussaat löschen: Rückbuchung
  await page.getByTestId('lot-groups').getByRole('link').first().click();
  await page.getByRole('button', { name: /^Vorkultur vom .* löschen$/ }).click();
  await expect(page.getByText('Die Entnahme aus der Charge wird zurückgebucht.')).toBeVisible();
  await page.getByRole('button', { name: 'Ereignis löschen' }).click();
  await expect(page.getByTestId('events-message')).toHaveText('Vorkultur gelöscht.');

  await page.reload();
  await expect(page.getByTestId('event')).not.toContainText(['Vorkultur']);
  await page.goto('./#/bestand');
  await page.getByTestId('lots').getByRole('link', { name: 'Tomate' }).click();
  await expect(stock).toHaveText('50 Stück');
});
