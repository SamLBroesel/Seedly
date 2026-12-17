import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.4 Schritt 1: Regeln offline – Ablaufwerte an der Pflanze, feste Abläufe abschalten, eigene
// regelmäßige Regel legt Aufgaben an, Testlauf, Ausschalten räumt auf.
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

test('Regeln offline: Ablaufwerte, feste Abläufe, eigene Regel mit Testlauf', async ({
  page,
  context,
}) => {
  await goOffline(page, context);

  // Ablaufwerte der Startbibliothek an der Pflanze
  await page.goto('./#/pflanzen/system%3Atomato');
  const facts = page.getByTestId('plant-facts');
  await expect(facts.locator('[data-field="prickOutDays"]')).toContainText('14 Tage');
  await expect(facts.locator('[data-field="harvestDays"]')).toContainText('60 Tage');

  // Feste Abläufe: Keimkontrolle abschalten und wieder einschalten
  await page.goto('./#/kalender');
  await page
    .getByRole('navigation', { name: 'Bereiche des Kalenders' })
    .getByRole('link', {
      name: 'Regeln',
    })
    .click();
  await expect(page.locator('main h1')).toHaveText('Regeln');
  const steps = page.getByTestId('sequence-steps');
  const germination = steps.getByLabel('Keimkontrolle nach der Aussaat');
  // Gesteuertes Kästchen: Der Zustand folgt der Datenbank, daher Klick statt uncheck().
  await germination.click();
  await expect(page.getByTestId('sequences-message')).toHaveText(
    '„Keimkontrolle“ wird übersprungen.',
  );
  await expect(germination).not.toBeChecked();
  await germination.click();
  await expect(germination).toBeChecked();

  // Eigene Regel: ab Auspflanzen alle 3 Tage gießen
  await page.getByRole('button', { name: 'Neue Regel' }).click();
  const form = page.getByTestId('rule-form');
  await form.getByLabel('Wenn dieses Ereignis erfasst wird').selectOption({ label: 'Auspflanzen' });
  await form.getByLabel('Aufgabe', { exact: true }).selectOption({ label: 'Gießen' });
  await form.getByLabel('regelmäßig').check();
  await form.getByLabel('Erstmals nach wie vielen Tagen').fill('0');
  await form.getByLabel('Alle wie viele Tage').fill('3');
  await expect(page.getByTestId('rule-description')).toHaveText(
    'Ab Auspflanzen alle 3 Tage: Gießen · alle Anbaugruppen',
  );
  await form.getByRole('button', { name: 'Regel anlegen' }).click();
  await expect(page.getByTestId('rule-item')).toHaveCount(1);
  await noAxeViolations(page);

  // Jungpflanzen setzen: die Regel legt die Gießtermine der nächsten 14 Tage an
  await page.goto('./#/garten');
  const start = page.getByTestId('group-start');
  await start.getByLabel('Pflanze', { exact: true }).selectOption({ label: 'Tomate' });
  await start.getByLabel('Beginn').selectOption({ label: 'Jungpflanzen setzen' });
  await start.getByLabel('Anzahl (Samen/Pflanzen)').fill('6');
  await start.getByRole('button', { name: 'Anbau anlegen' }).click();
  await page.getByRole('link', { name: '„Tomate“ öffnen' }).click();
  const groupUrl = page.url();
  const tasks = page.getByTestId('group-tasks').getByTestId('task');
  await expect(tasks.filter({ hasText: 'Gießen' })).toHaveCount(5);

  // Testlauf an der Gruppe zeigt dieselben Termine, ohne zu speichern
  await page.goto('./#/kalender/regeln');
  await page.getByRole('button', { name: /bearbeiten$/ }).click();
  const test = page.getByTestId('rule-test');
  await test.getByLabel('Anbaugruppe').selectOption({ label: 'Tomate' });
  await expect(page.getByTestId('rule-test-result')).toContainText('Heute entstünden 5 Aufgaben');
  await noAxeViolations(page);
  await page.getByTestId('rule-form').getByRole('button', { name: 'Abbrechen' }).click();

  // Ausschalten entfernt die offenen Termine
  await page.getByRole('button', { name: /ausschalten$/ }).click();
  await expect(page.getByTestId('rule-item')).toContainText('ausgeschaltet');
  await page.goto(groupUrl);
  await expect(
    page.getByTestId('group-tasks').getByTestId('task').filter({ hasText: 'Gießen' }),
  ).toHaveCount(0);
});

// 0.4 Schritt 5: Viele gleichzeitige Aufgaben – der Kalender zeigt je Abschnitt zuerst 30.
test('Kalender kürzt lange Abschnitte, „Alle anzeigen“ klappt auf', async ({ page, context }) => {
  await goOffline(page, context);
  await page.goto('./#/kalender/regeln');
  await page.getByRole('button', { name: 'Neue Regel' }).click();
  const form = page.getByTestId('rule-form');
  await form.getByLabel('Wenn dieses Ereignis erfasst wird').selectOption({ label: 'Auspflanzen' });
  await form.getByLabel('Aufgabe', { exact: true }).selectOption({ label: 'Gießen' });
  await form.getByLabel('regelmäßig').check();
  await form.getByLabel('Erstmals nach wie vielen Tagen').fill('0');
  await form.getByLabel('Alle wie viele Tage').fill('1');
  await form.getByRole('button', { name: 'Regel anlegen' }).click();
  await expect(page.getByTestId('rule-item')).toHaveCount(1);

  // Drei Gruppen: je 14 tägliche Gießtermine in den nächsten 14 Tagen.
  await page.goto('./#/garten');
  const start = page.getByTestId('group-start');
  for (const plant of ['Tomate', 'Gurke', 'Paprika']) {
    await start.getByLabel('Pflanze', { exact: true }).selectOption({ label: plant });
    await start.getByLabel('Beginn').selectOption({ label: 'Jungpflanzen setzen' });
    await start.getByLabel('Anzahl (Samen/Pflanzen)').fill('2');
    await start.getByRole('button', { name: 'Anbau anlegen' }).click();
    await expect(page.getByRole('link', { name: `„${plant}“ öffnen` })).toBeVisible();
  }

  await page.goto('./#/kalender');
  const upcoming = page.getByTestId('agenda-upcoming');
  const toggle = page.getByTestId('agenda-upcoming-all');
  await expect(toggle).toHaveText('Alle 42 anzeigen');
  await expect(upcoming.getByTestId('task')).toHaveCount(30);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await noAxeViolations(page);
  await toggle.click();
  await expect(upcoming.getByTestId('task')).toHaveCount(42);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveText('Nur die ersten 30 anzeigen');
  await expect(toggle).toBeFocused();
});
