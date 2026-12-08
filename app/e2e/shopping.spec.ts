import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

// 0.2 Schritt 3a: Mindestbestand → Vorschlag → Einkaufsliste → gekauft als Charge;
// Haltbarkeit aus Erntejahr; Übersicht zeigt Nachkaufen, Haltbarkeit und letzte Buchungen.
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 120_000 });

test('Mindestbestand, Einkaufsliste, Haltbarkeit und Übersicht', async ({ page }) => {
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Möhre' });
  await create.getByLabel('Einheit').selectOption({ label: 'Tüte/Packung' });
  await create.getByLabel('Anfangsbestand (optional)').fill('1');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Möhre');
  await expect(page.locator('main').getByTestId('lot-stock')).toHaveText('1 Tüte');

  // Erntejahr weit zurück: abgelaufen (Möhre hält laut Bibliothek wenige Jahre).
  await page.getByRole('button', { name: 'Angaben bearbeiten' }).click();
  await page.getByTestId('lot-edit').getByLabel('Erntejahr').fill('2015');
  await page.getByTestId('lot-edit').getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('lot-shelf')).toContainText('Erntejahr + Haltbarkeit der Art');
  await expect(page.getByTestId('lot-shelf')).toContainText('abgelaufen');

  // Mindestbestand für alle Möhren: 3 Tüten
  const plantRule = page.getByTestId('minimum-plant');
  await plantRule.getByLabel('Für alle Chargen von Möhre (Tüte/Packung)').fill('3');
  await plantRule.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('minimum-plant-message')).toHaveText('Mindestbestand gespeichert.');

  // Übersicht
  await page.getByRole('navigation').getByRole('link', { name: 'Übersicht' }).click();
  await expect(page.getByTestId('overview-restock')).toContainText(
    'Bestand 1 Tüte, Minimum 3 Tüten',
  );
  await expect(page.getByTestId('overview-expiring')).toContainText('abgelaufen');
  await expect(page.getByTestId('overview-recent')).toContainText('Zugang');

  // Einkauf: Vorschlag übernehmen, eigener Eintrag, gekauft als Charge
  await page.getByRole('link', { name: /Zur Einkaufsliste/ }).click();
  await expect(page.locator('main h1')).toHaveText('Einkauf');
  await page.getByRole('button', { name: '„Möhre“ auf die Liste' }).click();
  await expect(page.getByTestId('shopping-suggestion')).toHaveCount(0);
  await expect(page.getByTestId('shopping-item')).toHaveText([/Möhre/]);
  const add = page.getByTestId('shopping-add');
  await add.getByLabel('Was (leer = Name der Pflanze)').fill('Bindegarn');
  await add.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(page.getByTestId('shopping-item')).toHaveCount(2);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);

  await page.getByRole('button', { name: 'Gekauft: „Bindegarn“' }).click();
  await expect(page.getByTestId('shopping-done')).toContainText('Bindegarn');
  await page.getByRole('button', { name: 'Erledigte entfernen' }).click();
  await expect(page.getByTestId('shopping-done')).toHaveCount(0);

  await page.getByRole('button', { name: 'Gekauft und erfassen: „Möhre“ (als Charge)' }).click();
  await expect(page.locator('main h1')).toHaveText('Möhre');
  await expect(page.getByTestId('lot-facts').locator('[data-field="purchaseYear"] dd')).toHaveText(
    String(new Date().getFullYear()),
  );

  // Zwei Chargen à 1 Tüte: weiter unter 3 → Vorschlag erscheint wieder (Liste ist leer).
  await page.goto('./#/bestand/einkauf');
  await expect(page.getByTestId('shopping-suggestion')).toContainText(
    'Bestand 2 Tüten, Minimum 3 Tüten',
  );
});
