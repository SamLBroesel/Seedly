import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.4 Schritt 2: Anbauplanung offline – von der Pflanze aus planen, Bedarf gegen Bestand,
// Einkaufsliste, Aufgabe im Kalender erledigen startet den Anbau, Übernahme ins nächste Jahr.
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

/** Gartendatum heute (lokal, wie die App). */
function today(): string {
  const date = new Date();
  const pad = (value: number) => value.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

test('Planung offline: Bedarf, Einkaufsliste, Aufgabe startet Anbau, nächstes Jahr', async ({
  page,
  context,
}) => {
  await goOffline(page, context);
  const year = new Date().getFullYear();

  // Tomaten-Saatgut: 10 Korn
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Tomate' });
  await create.getByLabel('Anfangsbestand (optional)').fill('10');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');

  // Von der Pflanze aus planen (E9): Formular mit vorgewählter Pflanze
  await page.goto('./#/pflanzen/system%3Atomato');
  await page.getByTestId('plant-links').getByRole('link', { name: 'Anbau planen' }).click();
  await expect(page.locator('main h1')).toHaveText('Planung');
  const form = page.getByTestId('plan-form');
  await form.getByLabel('Gewünschte Pflanzen').fill('10');
  await form.getByLabel('Geplant am').fill(today());
  // 10 ÷ 70 % ÷ 80 % × 120 % = 22 Korn, Bestand 10
  await expect(page.getByTestId('plan-form-need')).toContainText('Saatgut: 22 Korn');
  await expect(page.getByTestId('plan-form-need')).toContainText('fehlen 12');
  await noAxeViolations(page);
  await form.getByRole('button', { name: 'Planen' }).click();
  await expect(page.getByTestId('plan-form-message')).toHaveCount(0);
  const entries = page.getByTestId('plan-entries');
  await expect(entries.getByTestId('plan-entry')).toHaveCount(1);
  await expect(entries.getByTestId('plan-entry')).toContainText('geplant');

  // Bedarf und Bestand: Fehlendes auf die Einkaufsliste
  const needs = page.getByTestId('plan-needs');
  await expect(needs).toContainText('Bedarf 22 Korn · Bestand 10 Stück');
  await needs.getByRole('button', { name: '„Tomate“ auf die Einkaufsliste' }).click();
  await expect(page.getByTestId('plan-needs-message')).toHaveText(
    '„Tomate“ steht auf der Einkaufsliste.',
  );
  await page.goto('./#/bestand/einkauf');
  await expect(page.getByTestId('shopping-item')).toHaveText([/Tomate/]);

  // Kalender: Planaufgabe heute erledigen → Anbau beginnt, Bestand wird gebucht
  await page.goto('./#/kalender');
  const todayList = page.getByTestId('agenda-today');
  await expect(todayList.getByTestId('task')).toContainText('Vorkultur – Tomate');
  await expect(todayList.getByTestId('task')).toContainText('aus Planung');
  await todayList.getByRole('button', { name: 'Vorkultur – Tomate erledigen' }).click();
  const done = todayList.getByRole('form', { name: 'Vorkultur – Tomate erledigen' });
  await expect(done.getByLabel('Gesät (Anzahl)')).toHaveValue('22');
  await done.getByLabel('Gesät (Anzahl)').fill('8');
  await done.getByRole('button', { name: 'Als erledigt speichern' }).click();
  await expect(page.getByRole('button', { name: 'Vorkultur – Tomate erledigen' })).toHaveCount(0);

  await page.goto('./#/garten/planung');
  await expect(entries.getByTestId('plan-entry')).toContainText('begonnen');
  await entries.getByRole('link', { name: 'Tomate' }).click();
  await expect(page.getByTestId('events')).toContainText('8');

  // Ins nächste Jahr übernehmen: wieder geplant, Termin ein Jahr später
  await page.goto('./#/garten/planung');
  await page.getByRole('button', { name: `In Saison ${year + 1} übernehmen` }).click();
  await page.getByRole('button', { name: 'Ja, übernehmen' }).click();
  await expect(page.getByTestId('plan-copy-message')).toHaveText(
    `1 Einträge in die Saison ${year + 1} übernommen.`,
  );
  await page.getByRole('button', { name: `Nächste Saison (${year + 1})` }).click();
  await expect(page.locator('#plan-season')).toHaveText(`Saison ${year + 1}`);
  await expect(entries.getByTestId('plan-entry')).toHaveCount(1);
  await expect(entries.getByTestId('plan-entry')).toContainText('geplant');
  await noAxeViolations(page);
});
