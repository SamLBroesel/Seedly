import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.5 Schritt 2: Ernte und Messwerte offline – Schnellaktion „Ernte erfassen“ von der Gruppe
// (vorbelegt), Ernte in kg mit Qualität und Verwendung „Saatgut“ → „Saatgut gewinnen“, zweite
// Ernte in g, Summe in kg; Schnellaktion „Messwert“ mit Bezug, zwei Messwerte, Verlauf mit
// Tabelle und Diagramm im Tagebuch und an der Gruppe; Schnellaktionen auf der Startseite.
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

test('Ernte und Messwerte offline: Schnellaktionen, Summe in kg, Saatgut, Verlauf', async ({
  page,
  context,
}) => {
  await goOffline(page, context);

  // Startseite: Schnellaktionen ohne Bezug; noch kein Anbau
  const quick = page.getByTestId('quick-actions');
  await expect(quick.getByRole('link')).toHaveText(['Ernte erfassen', 'Tagebuch', 'Messwert']);
  await quick.getByRole('link', { name: 'Ernte erfassen' }).click();
  await expect(page.locator('main h1')).toHaveText('Ernte erfassen');
  await expect(page.getByText('Es gibt noch keinen laufenden Anbau.')).toBeVisible();

  // Gruppe Tomaten aus einer Charge
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Tomate' });
  await create.getByLabel('Anfangsbestand (optional)').fill('10');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await page.getByRole('link', { name: 'Aus dieser Charge aussäen' }).click();
  const start = page.getByTestId('group-start');
  await start.getByLabel('Anzahl (Samen/Pflanzen)').fill('4');
  await start.getByRole('button', { name: 'Anbau anlegen' }).click();
  await page.getByRole('link', { name: '„Tomate“ öffnen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  const groupUrl = page.url();

  // Schnellaktion an der Gruppe: Ernte erfassen, Gruppe vorgewählt
  await page.getByTestId('quick-actions').getByRole('link', { name: 'Ernte erfassen' }).click();
  await expect(page.locator('main h1')).toHaveText('Ernte erfassen');
  await expect(page.getByTestId('harvest-group').locator('option:checked')).toHaveText('Tomate');
  const harvest = page.getByTestId('event-add');
  await expect(harvest.getByLabel('Was')).toHaveValue('harvest');
  await harvest.getByLabel('Menge').fill('1,2');
  await harvest.getByLabel('Einheit').selectOption({ label: 'Kilogramm' });
  await harvest.getByLabel('Qualität').selectOption({ label: 'gut' });
  await harvest.getByLabel('Verwendung').selectOption({ label: 'für Saatgut' });
  await harvest.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-message')).toHaveText('Ernte erfasst.');
  await expect(page.getByTestId('harvest-page-total')).toHaveText('Geerntet: 1,2 kg (1 Ernte/n)');
  await noAxeViolations(page);

  // Verwendung „Saatgut“ → „Saatgut gewinnen“ an der Gruppe
  await page
    .getByTestId('harvest-seed-hint')
    .getByRole('link', { name: 'Saatgut gewinnen' })
    .click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await expect(page.getByTestId('group-seed').getByLabel('Menge')).toBeFocused();

  // Zweite Ernte an der Gruppe in Gramm, ungefähr: Summe in kg mit „ca.“
  const add = page.getByTestId('event-add');
  await add.getByLabel('Was').selectOption({ label: 'Ernte' });
  await add.getByLabel('Menge').fill('800');
  await add.getByLabel('Einheit').selectOption({ label: 'Gramm' });
  await add.getByLabel('ungefähr').check();
  await add.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-message')).toHaveText('Ernte erfasst.');
  await expect(page.getByTestId('group-harvest')).toHaveText('Geerntet: ca. 2 kg (2 Ernte/n)');
  await expect(page.getByTestId('events')).toContainText('1,2 kg · gut · für Saatgut');
  await expect(page.getByTestId('events')).toContainText('ca. 800 g');

  // Schnellaktion „Messwert“: Formular mit Bezug und einer Messwert-Zeile
  await page.getByTestId('quick-actions').getByRole('link', { name: 'Messwert' }).click();
  await expect(page.locator('main h1')).toHaveText('Tagebuch');
  const form = page.getByTestId('journal-form');
  await expect(form.getByTestId('journal-subject-select').locator('option:checked')).toHaveText(
    'Tomate',
  );
  await expect(form.getByTestId('measure-row')).toHaveCount(1);
  await form.getByLabel('Datum').fill('2026-06-01');
  await form.getByLabel('Wert in cm').fill('25');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('journal-new-message')).toHaveText('Eintrag gespeichert.');

  // Zweiter Messwert, dazu eine eigene Größe
  await page.goto(groupUrl);
  await page.getByTestId('quick-actions').getByRole('link', { name: 'Messwert' }).click();
  const second = page.getByTestId('journal-form');
  await second.getByLabel('Datum').fill('2026-06-15');
  await second.getByLabel('Wert in cm').fill('41,5');
  await second.getByRole('button', { name: 'Messwert hinzufügen' }).click();
  await second.getByLabel('Größe 2').selectOption({ label: 'Eigene Größe …' });
  await second.getByLabel('Wert', { exact: true }).fill('7');
  await second.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('journal-new-error')).toHaveText(
    'Bitte der eigenen Größe einen Namen geben.',
  );
  await second.getByLabel('Name der Größe').fill('Brix');
  await second.getByLabel('Einheit').fill('°Bx');
  await second.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('journal-new-message')).toHaveText('Eintrag gespeichert.');

  // Verlauf im gefilterten Tagebuch: Tabelle und Diagramm
  const history = page.getByTestId('measure-history');
  const height = history.getByTestId('measure-series').filter({ hasText: 'Wuchshöhe (cm)' });
  await expect(height.locator('tbody tr')).toHaveText([/25 cm/, /41,5 cm/]);
  await expect(height.getByTestId('line-chart')).toBeVisible();
  await expect(
    history.getByTestId('measure-series').filter({ hasText: 'Brix (°Bx)' }),
  ).toContainText('7 °Bx');
  await expect(page.getByTestId('journal-items')).toContainText('Wuchshöhe: 41,5 cm');
  await noAxeViolations(page);

  // An der Gruppe: Abschnitt Tagebuch mit Verlauf
  await page.goto(groupUrl);
  await expect(page.getByTestId('journal-section').getByTestId('measure-history')).toContainText(
    'Wuchshöhe (cm)',
  );

  // Nach dem Neuladen ist alles noch da
  await page.reload();
  await expect(page.getByTestId('group-harvest')).toHaveText('Geerntet: ca. 2 kg (2 Ernte/n)');
  await noAxeViolations(page);
});
