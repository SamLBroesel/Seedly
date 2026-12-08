import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.3 Schritt 3: Aufgaben und Kalender offline – Aussaat legt die Keimkontrolle an (Ablauf C2),
// Erledigen legt das Ereignis und den nächsten Schritt an, verschieben, überspringen, eigene
// Aufgabe, „Heute“ in der Übersicht, Empfehlungen (C3) mit Sprung in „Anbau beginnen“.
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

/** Gartendatum in n Tagen (lokal, wie die App). */
function inDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (value: number) => value.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

test('Kalender offline: Aussaat → Folgeaufgaben → erledigen → Ereignis; Empfehlungen', async ({
  page,
  context,
}) => {
  await goOffline(page, context);

  // Tomaten-Saatgut und Aussaat heute: Ablauf legt die Keimkontrolle an
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Tomate' });
  await create.getByLabel('Anfangsbestand (optional)').fill('50');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await page.getByRole('link', { name: 'Aus dieser Charge aussäen' }).click();
  const start = page.getByTestId('group-start');
  await expect(start.getByLabel('Nächste Schritte als Aufgaben anlegen')).toBeChecked();
  await start.getByLabel('Anzahl (Samen/Pflanzen)').fill('20');
  await start.getByRole('button', { name: 'Anbau anlegen' }).click();
  await page.getByRole('link', { name: '„Tomate“ öffnen' }).click();
  const tasks = page.getByTestId('group-tasks');
  await expect(tasks.getByTestId('task')).toHaveCount(1);
  await expect(tasks.getByTestId('task')).toContainText('Keimkontrolle – Tomate');
  await expect(tasks.getByTestId('task')).toContainText('aus Ablauf');

  // Erledigen mit Anzahl: Ereignis „Keimung“ und nächster Schritt „Pikieren“
  await page.getByRole('button', { name: 'Keimkontrolle – Tomate erledigen' }).click();
  const done = page.getByRole('form', { name: 'Keimkontrolle – Tomate erledigen' });
  await done.getByLabel('Gekeimt (Anzahl)').fill('18');
  await done.getByRole('button', { name: 'Als erledigt speichern' }).click();
  await expect(page.getByTestId('events')).toContainText('Keimung · 18 Pflanzen');
  await expect(page.getByTestId('group-germination')).toHaveText('Gekeimt: 18 von 20 (90 %)');
  await expect(tasks.getByTestId('task')).toHaveCount(1);
  await expect(tasks.getByTestId('task')).toContainText('Pikieren – Tomate');
  await noAxeViolations(page);

  // Kalender: Pikieren steht in den nächsten 14 Tagen; verschieben auf morgen
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Kalender' })
    .click();
  await expect(page.locator('main h1')).toHaveText('Kalender');
  await expect(page.getByTestId('agenda-upcoming')).toContainText('Pikieren – Tomate');
  await page.getByRole('button', { name: 'Pikieren – Tomate verschieben' }).first().click();
  const move = page.getByRole('form', { name: 'Pikieren – Tomate verschieben' });
  await move.getByLabel('Neuer Termin').fill(inDays(1));
  await move.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('agenda-upcoming').getByTestId('task').first()).toContainText(
    'Pikieren – Tomate',
  );

  // Eigene Aufgabe für heute; Pikieren überspringen
  const form = page.getByTestId('task-new');
  await form.getByLabel('Titel').fill('Kompost umsetzen');
  await form.getByRole('button', { name: 'Aufgabe anlegen' }).click();
  await expect(page.getByTestId('task-new-message')).toHaveText('Aufgabe angelegt.');
  await expect(page.getByTestId('agenda-today')).toContainText('Kompost umsetzen');
  await page
    .getByTestId('agenda-upcoming')
    .getByRole('button', { name: 'Pikieren – Tomate überspringen' })
    .click();
  await expect(page.getByTestId('agenda-upcoming')).toHaveCount(0);
  await noAxeViolations(page);

  // Empfehlungen: Monat mit Aussaat drinnen für Tomate (März) ansteuern
  const month = page.locator('#calendar-month');
  for (let step = 0; step < 12 && !(await month.textContent())?.startsWith('März'); step += 1) {
    await page.getByRole('button', { name: 'Nächster Monat' }).click();
  }
  await expect(month).toHaveText(/^März/);
  const recommendations = page.getByTestId('recommendations');
  await expect(recommendations.getByRole('listitem')).toHaveCount(1);
  await expect(recommendations).toContainText('Tomate');
  await page.getByLabel('alle Pflanzen der Bibliothek zeigen').check();
  await expect.poll(() => recommendations.getByRole('listitem').count()).toBeGreaterThan(1);

  // Übersicht „Heute“ zeigt die eigene Aufgabe; Daten überstehen Neuladen
  await page.reload();
  await page.goto('./#/');
  await expect(page.getByTestId('home-today')).toContainText('Kompost umsetzen');
  await expect(page.getByTestId('home-today-summary')).toHaveText('0 überfällig, 1 heute fällig.');
  await noAxeViolations(page);

  // Von der Empfehlung in „Anbau beginnen“: Pflanze vorgewählt
  await page.goto('./#/kalender');
  for (let step = 0; step < 12 && !(await month.textContent())?.startsWith('März'); step += 1) {
    await page.getByRole('button', { name: 'Nächster Monat' }).click();
  }
  await page.getByRole('link', { name: 'Tomate: Anbau beginnen' }).click();
  await expect(page.locator('main h1')).toHaveText('Anbau');
  await expect(
    page.getByTestId('group-start').getByLabel('Pflanze').locator('option:checked'),
  ).toHaveText(/Tomate/);
});
