import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.3 Schritt 1: Garten offline – Garten und Beet mit Maßen anlegen, ungültige Maße, bearbeiten,
// löschen (Unterflächen wandern nach oben); Daten überstehen Neuladen. Navigation nach C1.
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 120_000 });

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

test('Garten offline: anlegen, Maße, bearbeiten, löschen, Neuladen', async ({ page, context }) => {
  await goOffline(page, context);
  const main = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await main.getByRole('link', { name: 'Garten' }).click();
  await expect(page.locator('main h1')).toHaveText('Anbau');
  await page
    .getByRole('navigation', { name: 'Bereiche des Gartens' })
    .getByRole('link', { name: 'Flächen' })
    .click();
  await expect(page.locator('main h1')).toHaveText('Flächen');
  await expect(main.getByRole('link', { name: 'Garten' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Noch kein Garten angelegt.')).toBeVisible();

  const add = page.getByTestId('area-add');
  await add.getByLabel('Name').fill('Hausgarten');
  await expect(add.getByLabel('Art')).toHaveValue('garden');
  await add.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('area-add-message')).toHaveText('„Hausgarten“ angelegt.');

  // Nach dem ersten Garten schlägt das Formular „Beet“ vor.
  await expect(add.getByLabel('Art')).toHaveValue('bed');
  await add.getByLabel('Name').fill('Beet 1');
  await add.getByLabel('Liegt in').selectOption({ label: 'Hausgarten' });
  await add.getByLabel('Länge (m)').fill('2,5');
  await add.getByLabel('Breite (m)').fill('1,2');
  await add.getByLabel('Licht').selectOption({ label: 'sonnig' });
  await add.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('area-add-message')).toHaveText('„Beet 1“ angelegt.');
  const bed = page.getByTestId('area').filter({ hasText: 'Beet 1' });
  await expect(bed).toContainText('Hausgarten');
  await expect(bed).toContainText('Beet · 2,5 × 1,2 m (3 m²) · sonnig');

  // Ungültige Maße: Hinweis, nichts angelegt.
  await add.getByLabel('Name').fill('Kübel');
  await add.getByLabel('Länge (m)').fill('abc');
  await add.getByRole('button', { name: 'Anlegen' }).click();
  await expect(add.getByRole('alert')).toHaveText(/positive Zahl/);
  await expect(page.getByTestId('area')).toHaveCount(2);

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);

  // Bearbeiten.
  await page.getByRole('button', { name: '„Beet 1“ bearbeiten' }).click();
  await bed.getByLabel('Name').fill('Kräuterbeet');
  await bed.getByRole('button', { name: 'Speichern' }).click();
  const herbs = page.getByTestId('area').filter({ hasText: 'Kräuterbeet' });
  await expect(herbs).toContainText('2,5 × 1,2 m');

  // Löschen des Gartens: das Beet wandert nach oben.
  await page.getByRole('button', { name: '„Hausgarten“ löschen' }).click();
  await expect(page.getByText('Unterflächen wandern nach „Oberste Ebene“')).toBeVisible();
  await page.getByRole('button', { name: 'Fläche löschen' }).click();
  await expect(page.getByTestId('area')).toHaveCount(1);
  await expect(herbs).not.toContainText('Hausgarten');

  await page.reload();
  await expect(page.getByTestId('area')).toHaveCount(1);
  await expect(page.getByTestId('area')).toContainText('Kräuterbeet');
});

test('Bestand mit Reitern: Pflanzen, Chargen, Lagerorte, Einkauf', async ({ page }) => {
  await page.goto('./');
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Bestand' })
    .click();
  const tabs = page.getByRole('navigation', { name: 'Bereiche des Bestands' });
  await expect(tabs.getByRole('link', { name: 'Chargen' })).toHaveAttribute('aria-current', 'page');
  for (const [tab, heading] of [
    ['Pflanzen', 'Pflanzen'],
    ['Lagerorte', 'Lagerorte'],
    ['Einkauf', 'Einkauf'],
  ] as const) {
    await tabs.getByRole('link', { name: tab }).click();
    await expect(page.locator('main h1')).toHaveText(heading);
    await expect(tabs.getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
    await expect(
      page
        .getByRole('navigation', { name: 'Hauptnavigation' })
        .getByRole('link', { name: 'Bestand' }),
    ).toHaveAttribute('aria-current', 'page');
  }
});
