import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.2 Schritt 2: Bestand offline – Lagerorte anlegen, Charge mit Anfangsbestand, Entnahme bis
// in den negativen Bestand, Storno per Gegenbuchung, Korrektur, Umlagern, Keimtest; Daten
// überstehen Neuladen.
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

async function noAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
}

test('Bestand offline: Lagerorte, Charge, buchen, stornieren, umlagern, Keimtest', async ({
  page,
  context,
}) => {
  await goOffline(page, context);
  await page.getByRole('navigation').getByRole('link', { name: 'Bestand' }).click();
  await expect(page.locator('main h1')).toHaveText('Bestand');
  await expect(page.getByText('Noch keine Charge erfasst.')).toBeVisible();

  // Lagerorte: Keller › Regal
  await page.getByRole('link', { name: 'Lagerorte verwalten' }).click();
  await expect(page.locator('main h1')).toHaveText('Lagerorte');
  const add = page.getByTestId('location-add');
  await add.getByLabel('Name').fill('Keller');
  await add.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('location-add-message')).toHaveText('„Keller“ angelegt.');
  await add.getByLabel('Name').fill('Regal');
  await add.getByLabel('Liegt in').selectOption({ label: 'Keller' });
  await add.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('location')).toHaveCount(2);
  // Ein Ort kann nicht in seinen eigenen Unterort verschoben werden.
  await page.getByRole('button', { name: '„Keller“ bearbeiten' }).click();
  await expect(
    page.getByTestId('location').first().getByLabel('Liegt in').locator('option'),
  ).toHaveText(['Oberste Ebene']);
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await noAxeViolations(page);

  // Charge mit geschätztem Anfangsbestand im Regal
  await page.getByRole('link', { name: 'Zurück zum Bestand' }).click();
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Möhre' });
  await create.getByLabel('Anfangsbestand (optional)').fill('200');
  await create.getByLabel('Menge geschätzt („ca.“)').check();
  await create.getByLabel('Lagerort').selectOption({ label: 'Keller / Regal' });
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Möhre');
  const stock = page.locator('main').getByTestId('lot-stock');
  await expect(stock).toHaveText('ca. 200 Stück');

  // Entnahme über den Bestand hinaus: negativ, sichtbar
  const book = page.getByTestId('lot-book');
  await book.getByLabel('Menge (Stück)').fill('250');
  await book.getByRole('button', { name: 'Buchen' }).click();
  await expect(page.getByTestId('lot-book-message')).toHaveText('Entnahme gebucht.');
  await expect(stock).toHaveText(/^ca\. [−-]50 Stück/);
  await expect(page.getByText('negativ', { exact: true })).toBeVisible();

  // Storno per Gegenbuchung; die ursprüngliche Buchung bleibt im Verlauf
  await page.getByRole('button', { name: /^Buchung vom .* \([−-]250 Stück\) stornieren$/ }).click();
  await expect(stock).toHaveText('ca. 200 Stück');
  await expect(page.getByTestId('movement')).toHaveCount(3);
  await expect(page.getByTestId('lot-history')).toContainText('storniert');

  // Korrektur mit Vorzeichen
  await book.getByLabel('Korrektur').check();
  await book.getByLabel('Menge (Stück)').fill('-20');
  await book.getByRole('button', { name: 'Buchen' }).click();
  await expect(stock).toHaveText('ca. 180 Stück');

  // Umlagern
  await page.getByTestId('lot-relocate-target').selectOption({ label: 'Keller' });
  await page.getByRole('button', { name: 'Umlagern' }).click();
  await expect(page.getByTestId('lot-history')).toContainText(
    'Umgelagert von Keller / Regal nach Keller',
  );

  // Keimtest: erst laufend, Ergebnis nachtragen
  const germination = page.getByTestId('germination-add');
  await germination.getByLabel('Getestete Samen').fill('10');
  await germination.getByRole('button', { name: 'Keimtest speichern' }).click();
  await expect(page.getByTestId('germination-test')).toContainText('läuft (10 Samen)');
  await page.getByTestId('germination-test').getByLabel('Gekeimt', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Ergebnis speichern' }).click();
  await expect(page.getByTestId('germination-test')).toContainText('80 % (8 von 10)');
  await noAxeViolations(page);

  // Angaben bearbeiten: Einheit gesperrt, Bio setzen
  await page.getByRole('button', { name: 'Angaben bearbeiten' }).click();
  const edit = page.getByTestId('lot-edit');
  await expect(edit.getByLabel('Einheit')).toBeDisabled();
  await edit.getByLabel('Bio').selectOption('yes');
  await edit.getByLabel('Kaufjahr').fill('20255');
  await edit.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('lot-edit-error')).toContainText('1900 und 2200');
  await edit.getByLabel('Kaufjahr').fill('2025');
  await edit.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('lot-facts').locator('[data-field="organic"] dd')).toHaveText('ja');

  // Neu laden (offline): alles bleibt
  await page.reload();
  await expect(stock).toHaveText('ca. 180 Stück');
  await expect(page.getByTestId('lot-facts').locator('[data-field="location"] dd')).toHaveText(
    'Keller',
  );

  // Liste: Menge und Lagerort; Filter nach Lagerort
  await page.getByRole('link', { name: 'Zurück zum Bestand' }).click();
  await expect(page.getByTestId('lot')).toHaveCount(1);
  await expect(page.getByTestId('lot')).toContainText('ca. 180 Stück');
  await page.getByLabel('Nach Lagerort filtern').selectOption({ label: 'Keller / Regal' });
  await expect(page.getByText('Keine Charge gefunden.')).toBeVisible();
  await page.getByLabel('Nach Lagerort filtern').selectOption({ label: 'Keller' });
  await expect(page.getByTestId('lot')).toHaveCount(1);
});

test('Charge ohne Pflanze mit unbekannter Menge; löschen mit Rückfrage', async ({ page }) => {
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.getByTestId('lot-create-error')).toHaveText(
    'Bitte eine Pflanze wählen oder eine Bezeichnung eingeben.',
  );
  await create.getByLabel('Eigene Bezeichnung (optional mit Pflanze)').fill('Dahlien von Oma');
  await create.getByLabel('Material').selectOption({ label: 'Knolle' });
  await create.getByLabel('Einheit').selectOption({ label: 'Menge unbekannt' });
  await expect(create.getByLabel('Anfangsbestand (optional)')).toHaveCount(0);
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Dahlien von Oma');
  await expect(page.locator('main').getByTestId('lot-stock')).toHaveText('Menge unbekannt');
  await page.getByRole('button', { name: '„Dahlien von Oma“ löschen' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.locator('main h1')).toHaveText('Bestand');
  await expect(page.getByText('Noch keine Charge erfasst.')).toBeVisible();
});
