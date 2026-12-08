import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.2 Schritt 1: Pflanzenbibliothek offline – suchen, Angabe überschreiben und zurücksetzen,
// Sorte mit Vererbung, eigene Art anlegen und löschen; Daten überstehen Neuladen.
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 90_000 });

async function goOffline(page: Page, context: import('@playwright/test').BrowserContext) {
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

const facts = (page: Page, field: string) =>
  page.getByTestId('plant-facts').locator(`[data-field="${field}"] dd`);

test('Bibliothek offline: suchen, überschreiben, zurücksetzen, Sorte, eigene Art', async ({
  page,
  context,
}) => {
  await goOffline(page, context);
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Bestand' })
    .click();
  await page
    .getByRole('navigation', { name: 'Bereiche des Bestands' })
    .getByRole('link', { name: 'Pflanzen' })
    .click();
  await expect(page.locator('main h1')).toHaveText('Pflanzen');
  await expect(page.getByTestId('plant').first()).toBeVisible();

  // Suche ohne Umlaut, über Synonym und englischen Namen.
  const search = page.getByTestId('plant-search');
  await search.fill('mohre');
  await expect(page.getByTestId('plant')).toHaveText([/Möhre/]);
  await search.fill('Karotte');
  await expect(page.getByTestId('plant')).toHaveText([/Möhre/]);
  await search.fill('zucchini');
  await expect(page.getByTestId('plant')).toHaveCount(1);
  await search.fill('carrot');
  await page.getByRole('link', { name: 'Möhre' }).click();

  await expect(page.locator('main h1')).toHaveText('Möhre');
  await expect(page.getByTestId('plant-source')).toContainText('Startbibliothek');
  await expect(facts(page, 'sowingDepthCm')).toHaveText('1 cm');

  // Eigene Angabe: Saattiefe 2 cm, Ernte ohne November (Bibliothek: Juni–November).
  await page.getByRole('button', { name: 'Bearbeiten' }).click();
  const form = page.getByTestId('plant-form');
  await form.getByLabel('Saattiefe (cm)').fill('2');
  await form.locator('[data-field="harvest"]').getByLabel('November').uncheck();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
  await page.getByTestId('plant-save').click();
  await expect(page.getByTestId('plant-message')).toHaveText('Gespeichert.');
  await expect(facts(page, 'sowingDepthCm')).toHaveText('2 cmeigene Angabe');
  await expect(facts(page, 'harvest')).toContainText('Juni–Oktobereigene Angabe');

  // Ungültige Eingabe wird am Feld erklärt, nichts gespeichert.
  await page.getByRole('button', { name: 'Bearbeiten' }).click();
  await form.getByLabel('Saattiefe (cm)').fill('tief');
  await page.getByTestId('plant-save').click();
  await expect(form.locator('[data-field="sowingDepthCm"]')).toContainText('Ungültiger Wert.');
  // Zurücksetzen auf den Bibliothekswert.
  await form.getByRole('button', { name: 'Saattiefe zurücksetzen' }).click();
  await page.getByTestId('plant-save').click();
  await expect(facts(page, 'sowingDepthCm')).toHaveText('1 cm');
  await expect(facts(page, 'harvest')).toContainText('eigene Angabe');

  // Sorte erbt von der Art (samt eigener Angabe).
  await page.getByLabel('Name der Sorte').fill('Rodelika');
  await page.getByRole('button', { name: 'Sorte anlegen' }).click();
  await expect(page.getByTestId('varieties')).toContainText('Rodelika');
  await page.getByTestId('varieties').getByRole('link', { name: 'Rodelika' }).click();
  await expect(page.locator('main h1')).toHaveText('Rodelika');
  await expect(page.getByRole('main')).toContainText('Sorte von Möhre');
  await expect(facts(page, 'harvest')).toHaveText('Juni–Oktobervon Möhre');

  // Eigene Art anlegen und löschen (mit Bestätigung).
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Bestand' })
    .click();
  await page
    .getByRole('navigation', { name: 'Bereiche des Bestands' })
    .getByRole('link', { name: 'Pflanzen' })
    .click();
  await page.getByLabel('Name der Art').fill('Haferwurzel');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Haferwurzel');
  await expect(page.getByTestId('plant-source')).toContainText('Eigene Pflanze');
  await page.getByRole('button', { name: '„Haferwurzel“ löschen' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.locator('main h1')).toHaveText('Pflanzen');
  await page.getByTestId('plant-search').fill('haferwurzel');
  await expect(page.getByTestId('plant')).toHaveCount(0);

  // Nach Neuladen (offline) ist alles noch da.
  await page.reload();
  await page.getByTestId('plant-search').fill('rodelika');
  await expect(page.getByTestId('plant')).toHaveText([/Rodelika.*Sorte von Möhre/]);
});

test('englische Oberfläche zeigt englische Namen und findet deutsche', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-GB' });
  const page = await context.newPage();
  try {
    await page.goto('./#/pflanzen');
    await page.getByTestId('plant-search').fill('Möhre');
    await expect(page.getByTestId('plant')).toHaveText([/Carrot/]);
    await page.getByRole('link', { name: 'Carrot' }).click();
    await expect(
      page.getByTestId('plant-facts').locator('[data-field="sowOutdoors"] dd'),
    ).toHaveText('March–July');
  } finally {
    await context.close();
  }
});
