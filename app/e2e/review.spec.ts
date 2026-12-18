import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.5 Schritt 4: Saisonrückblick offline – Zusammenfassung, Bestes und Schwächstes, Foto und
// Notiz aus dem Tagebuch, Druckmedium (nur der Rückblick, wie bei den Etiketten), „Nächste
// Saison planen“; axe.
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 150_000 });

// Kleinstes gültiges PNG (1×1 Pixel).
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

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

test('Saisonrückblick offline: Zusammenfassung, Bestes, Foto, Notiz, Druck, Planung', async ({
  page,
  context,
}) => {
  await goOffline(page, context);
  const season = new Date().getFullYear();

  // Leere Saison über die Adresse
  await page.goto(`./#/garten/rueckblick?saison=${season}`);
  await expect(page.locator('main h1')).toHaveText(`Saisonrückblick ${season}`);
  await expect(page.getByTestId('review-empty')).toBeVisible();

  // Anbau aus einer Charge: Aussaat, Keimung, Ernte
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Tomate' });
  await create.getByLabel('Anfangsbestand (optional)').fill('20');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await page.getByRole('link', { name: 'Aus dieser Charge aussäen' }).click();
  const start = page.getByTestId('group-start');
  await start.getByLabel('Anzahl (Samen/Pflanzen)').fill('10');
  await start.getByRole('button', { name: 'Anbau anlegen' }).click();
  await page.getByRole('link', { name: '„Tomate“ öffnen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  const add = page.getByTestId('event-add');
  await add.getByLabel('Was').selectOption({ label: 'Keimung' });
  await add.getByLabel('Gekeimt (Anzahl)').fill('9');
  await add.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-message')).toHaveText('Keimung erfasst.');
  await add.getByLabel('Was').selectOption({ label: 'Ernte' });
  await add.getByLabel('Menge').fill('2');
  await add.getByLabel('Einheit').selectOption({ label: 'Kilogramm' });
  await add.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-message')).toHaveText('Ernte erfasst.');

  // Tagebuch an der Gruppe mit Foto und Text
  await page.getByTestId('quick-actions').getByRole('link', { name: 'Tagebuch' }).click();
  const form = page.getByTestId('journal-form');
  await form.getByLabel('Text').fill('Erste reife Tomaten, sehr aromatisch.');
  await form.getByTestId('journal-photo-file').setInputFiles({
    name: 'tomaten.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('journal-new-message')).toHaveText(
    'Eintrag mit 1 Foto(s) gespeichert.',
  );

  // Von der Statistik in den Rückblick
  await page.goto('./#/garten/statistik');
  await page.getByTestId('stats-review').click();
  await expect(page.locator('main h1')).toHaveText(`Saisonrückblick ${season}`);
  const summary = page.getByTestId('review-summary');
  await expect(summary).toContainText('Anbaugruppen begonnen1');
  await expect(summary).toContainText('Geerntet2 kg');
  await expect(page.getByTestId('review-best')).toContainText('Tomate: 2 kg geerntet');
  await expect(page.getByTestId('review-best')).toContainText(
    'Beste Keimquote: Tomate mit 90 % (10 gesät)',
  );
  await expect(page.getByTestId('review-photos').getByRole('img')).toHaveCount(1);
  await expect(page.getByTestId('review-photos')).toContainText('Tomate');
  await expect(page.getByTestId('review-notes')).toContainText(
    'Erste reife Tomaten, sehr aromatisch.',
  );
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

  // Druck: nur der Rückblick, ohne Bedienung
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.app-header')).toBeHidden();
  await expect(page.locator('.app-nav')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Drucken' })).toBeHidden();
  await expect(page.getByTestId('stats-season')).toBeHidden();
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.getByTestId('review-photos').getByRole('img')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });

  // Neuladen behält die Saison; „Nächste Saison planen“ öffnet die Planung der Folgesaison
  await page.reload();
  await expect(page.locator('main h1')).toHaveText(`Saisonrückblick ${season}`);
  await page.getByRole('link', { name: `Saison ${season + 1} planen` }).click();
  await expect(page.locator('main h1')).toHaveText('Planung');
  await expect(page.getByRole('heading', { name: `Saison ${season + 1}` })).toBeVisible();
});
