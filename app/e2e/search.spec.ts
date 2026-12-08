import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

// 0.2 Schritt 3b: globale Suche aus der Kopfzeile über Pflanzen, Chargen und Lagerorte.
test.use({ locale: 'de-DE' });

test('Suche findet Charge über Synonym, Pflanze und Lagerort', async ({ page }) => {
  await page.goto('./#/bestand/lagerorte');
  await page.getByTestId('location-add').getByLabel('Name').fill('Kühlschrank');
  await page.getByTestId('location-add').getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('location')).toHaveCount(1);
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Möhre' });
  await create.getByLabel('Lagerort').selectOption({ label: 'Kühlschrank' });
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Möhre');

  await page.getByRole('link', { name: 'Suche' }).click();
  await expect(page.locator('main h1')).toHaveText('Suche');
  await page.getByTestId('global-search').fill('karotte');
  await expect(page.getByTestId('search-lots')).toContainText('Möhre');
  await expect(page.getByTestId('search-plants')).toContainText('Möhre');
  await page.getByTestId('global-search').fill('kuhlschrank');
  await expect(page.getByTestId('search-locations')).toContainText('Kühlschrank');
  await expect(page.getByTestId('search-lots')).toContainText('Kühlschrank');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
  await page.getByTestId('global-search').fill('gibt es sicher nicht');
  await expect(page.getByText('Nichts gefunden.')).toBeVisible();
  await page.getByTestId('global-search').fill('karotte');
  await page.getByTestId('search-lots').getByRole('link', { name: 'Möhre' }).click();
  await expect(page).toHaveURL(/#\/bestand\/charge\//);
});
