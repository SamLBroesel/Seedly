import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.4 Schritt 3: Einzelpflanzen offline – Gruppe einzeln führen, Verlust einer Pflanze senkt die
// Anzahl, Ereignis für eine Pflanze, Aufteilen mit ausgewählten Pflanzen, Seite einer Pflanze
// (Name, eigene Fläche, eigenes Ereignis); Daten überstehen Neuladen.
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

test('Einzelpflanzen offline: einzeln führen, Verlust, Ereignis, Aufteilen, Pflanzenseite', async ({
  page,
  context,
}) => {
  await goOffline(page, context);

  // Zwei Flächen
  await page.goto('./#/garten/flaechen');
  const area = page.getByTestId('area-add');
  for (const name of ['Beet 1', 'Kübel']) {
    await area.getByLabel('Name').fill(name);
    await area.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByTestId('area-add-message')).toHaveText(`„${name}“ angelegt.`);
  }

  // Tomaten aus einer Charge, 4 Stück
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

  // Einzeln führen: Vorschlag ist die Anzahl der Gruppe
  const track = page.getByTestId('plants-add');
  await expect(track.getByLabel('Anzahl Pflanzen')).toHaveValue('4');
  await track.getByRole('button', { name: 'Einzeln führen' }).click();
  await expect(page.getByTestId('plants-add-message')).toHaveText('4 Pflanzen angelegt.');
  await expect(page.getByTestId('plant')).toHaveCount(4);
  await expect(page.getByTestId('plant-summary')).toHaveText(
    '4 leben · 0 verloren · 0 abgeschlossen',
  );
  await expect(page.getByTestId('group-facts')).toContainText('4 Pflanzen');
  await noAxeViolations(page);

  // Verlust von Nr. 2: Auswahl ist Pflicht, die Anzahl der Gruppe sinkt
  const add = page.getByTestId('event-add');
  await add.getByLabel('Was').selectOption({ label: 'Verlust' });
  await expect(add.getByLabel('Verloren (Anzahl)')).toHaveCount(0);
  await add.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-error')).toHaveText(
    'Bitte mindestens eine Pflanze wählen.',
  );
  await add.getByTestId('plant-checklist').getByLabel('Nr. 2', { exact: true }).check();
  await add.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-message')).toHaveText('Verlust erfasst.');
  await expect(page.getByTestId('group-facts')).toContainText('3 Pflanzen');
  await expect(page.getByTestId('plant-summary')).toHaveText(
    '3 leben · 1 verloren · 0 abgeschlossen',
  );
  await expect(page.getByTestId('plant').nth(1)).toContainText('verloren');

  // Gießen nur für Nr. 1
  await add.getByLabel('Was').selectOption({ label: 'Gießen' });
  await add.getByLabel('einzelne Pflanzen').check();
  await add.getByTestId('plant-checklist').getByLabel('Nr. 1', { exact: true }).check();
  await add.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-message')).toHaveText('Gießen erfasst.');
  await expect(page.getByTestId('events')).toContainText('Gießen · für Nr. 1');
  await noAxeViolations(page);

  // Aufteilen: Nr. 4 zieht ins Beet 1
  const split = page.getByTestId('group-split');
  await split.getByLabel('Nr. 4', { exact: true }).check();
  await split.getByLabel('Fläche').selectOption({ label: 'Beet 1' });
  await split.getByRole('button', { name: 'Aufteilen' }).click();
  await expect(page.getByTestId('group-split-message')).toHaveText('1 Pflanzen abgeteilt.');
  await expect(page.getByTestId('group-facts')).toContainText('2 Pflanzen');
  await expect(page.getByTestId('plant')).toHaveCount(3);

  // Seite von Nr. 1: Name, eigene Fläche, Ereignis nur für diese Pflanze
  await page.getByRole('link', { name: 'Nr. 1 öffnen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate · Nr. 1');
  await expect(page.getByTestId('plant-facts')).toContainText('lebt');
  await expect(page.getByTestId('plant-event')).toContainText(['Vorkultur', 'Gießen']);
  await page.getByRole('button', { name: 'Bearbeiten' }).click();
  const edit = page.getByTestId('plant-edit');
  await edit.getByLabel('Name (optional)').fill('Ochsenherz');
  await edit.getByLabel('Eigene Fläche').selectOption({ label: 'Kübel' });
  await edit.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate · Nr. 1 – Ochsenherz');
  await expect(page.getByTestId('plant-facts')).toContainText('Kübel');
  const own = page.getByTestId('event-add');
  await own.getByLabel('Was').selectOption({ label: 'Schnitt' });
  await own.getByRole('button', { name: 'Erfassen' }).click();
  await expect(page.getByTestId('event-add-message')).toHaveText('Schnitt erfasst.');
  await expect(page.getByTestId('plant-event').last()).toContainText('Schnitt');
  await noAxeViolations(page);

  // Nach dem Neuladen ist alles da; die Gruppe zeigt Name und Fläche der Pflanze
  await page.reload();
  await expect(page.locator('main h1')).toHaveText('Tomate · Nr. 1 – Ochsenherz');
  await page.getByRole('link', { name: 'Zurück zur Gruppe' }).click();
  await expect(page.getByTestId('plant').first()).toContainText('Nr. 1 – Ochsenherz · Kübel');
  await expect(page.getByTestId('events')).toContainText('Schnitt · für Nr. 1 – Ochsenherz');
  await expect(page.getByTestId('group-facts')).toContainText('2 Pflanzen');
});
