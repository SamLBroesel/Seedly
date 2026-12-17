import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.5 Schritt 1: Tagebuch offline – Eintrag mit Foto aus der Anbaugruppe heraus (Bezug
// vorbelegt), Zeitleiste mit Eintrag und Ereignis, Filter, Abschnitt an der Gruppe, Eintrag
// bearbeiten, weiteres Foto, Neuladen, Löschen; Eintrag am Beet über die Flächen.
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

test('Tagebuch offline: Eintrag mit Foto an der Gruppe, Zeitleiste, Filter, bearbeiten, löschen', async ({
  page,
  context,
}) => {
  await goOffline(page, context);

  // Beet und eine Gruppe Tomaten aus einer Charge
  await page.goto('./#/garten/flaechen');
  const area = page.getByTestId('area-add');
  await area.getByLabel('Name').fill('Beet 1');
  await area.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('area-add-message')).toHaveText('„Beet 1“ angelegt.');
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

  // Abschnitt „Tagebuch“ an der Gruppe → Eintrag schreiben, Bezug vorbelegt
  const section = page.getByTestId('journal-section');
  await expect(section).toContainText('Noch keine Einträge.');
  await section.getByRole('link', { name: 'Eintrag schreiben' }).click();
  await expect(page.locator('main h1')).toHaveText('Tagebuch');
  const form = page.getByTestId('journal-form');
  await expect(form.getByTestId('journal-subject-select').locator('option:checked')).toHaveText(
    'Tomate',
  );
  // Weder Text noch Foto: verständliche Meldung
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('journal-new-error')).toHaveText(
    'Bitte Text schreiben, ein Foto hinzufügen oder einen Messwert eintragen.',
  );
  await form.getByLabel('Text').fill('Erste Keimblätter, Erde feucht halten.');
  await form.getByTestId('journal-photo-file').setInputFiles({
    name: 'keimling.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(form.getByTestId('journal-picked')).toContainText('keimling.png');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('journal-new-message')).toHaveText(
    'Eintrag mit 1 Foto(s) gespeichert.',
  );

  // Zeitleiste: Eintrag und Aussaat-Ereignis, gefiltert auf die Gruppe
  await expect(page.getByTestId('journal-filter-subject').locator('option:checked')).toHaveText(
    'Tomate',
  );
  await expect(page.getByTestId('journal-count')).toHaveText('2 Einträge und Ereignisse');
  const entry = page.getByTestId('journal-entry');
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('Erste Keimblätter, Erde feucht halten.');
  await expect(entry.getByTestId('journal-subject')).toHaveText('Tomate');
  await expect(entry.getByRole('img', { name: 'keimling.jpg' })).toBeVisible();
  await expect(page.getByTestId('journal-event')).toHaveCount(1);
  await noAxeViolations(page);

  // Zweiter Eintrag ohne Bezug; Filter „Alles“ zeigt beide, Zeitraum in der Zukunft keinen
  // Das Formular bleibt nach dem Speichern offen und ist geleert.
  await expect(page.getByTestId('journal-text')).toHaveValue('');
  await page.getByTestId('journal-subject-select').selectOption({ index: 0 });
  await page.getByTestId('journal-text').fill('Regen über Nacht.');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('journal-new-message')).toHaveText('Eintrag gespeichert.');
  await expect(page.getByTestId('journal-entry')).toHaveCount(1);
  await page.getByTestId('journal-filter-subject').selectOption({ label: 'Alles' });
  await expect(page.getByTestId('journal-entry')).toHaveCount(2);
  await page.getByTestId('journal-filter-from').fill('2099-01-01');
  await expect(page.getByTestId('journal-count')).toHaveText('0 Einträge und Ereignisse');
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).click();
  await expect(page.getByTestId('journal-count')).toHaveText('3 Einträge und Ereignisse');

  // An der Gruppe: nur der eigene Eintrag
  await page.getByTestId('journal-entry').getByRole('link', { name: 'Tomate' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await expect(page.getByTestId('journal-section-entry')).toHaveCount(1);
  await expect(page.getByTestId('journal-section-entry')).toContainText('Erste Keimblätter');
  await expect(page.getByTestId('journal-section-entry')).toContainText('1 Foto(s)');

  // Eintrag öffnen, Text ändern, zweites Foto, nach Neuladen alles da
  await page.getByTestId('journal-section-entry').getByRole('link').click();
  await expect(page.locator('main h1')).toHaveText(/^Tagebucheintrag vom /);
  await expect(page.getByTestId('photo')).toHaveCount(1);
  await page.getByRole('button', { name: 'Bearbeiten' }).click();
  await page.getByTestId('journal-edit').getByLabel('Text').fill('Keimblätter offen.');
  await page.getByTestId('journal-edit').getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('journal-edit-message')).toHaveText('Eintrag gespeichert.');
  await expect(page.getByTestId('journal-entry-text')).toHaveText('Keimblätter offen.');
  await page.getByTestId('photo-file').setInputFiles({
    name: 'zweites.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(page.getByTestId('photo')).toHaveCount(2);
  await noAxeViolations(page);
  await page.reload();
  await expect(page.getByTestId('journal-entry-text')).toHaveText('Keimblätter offen.');
  await expect(page.getByTestId('photo')).toHaveCount(2);

  // Löschen: zurück im Tagebuch, Eintrag weg, Ereignis und anderer Eintrag bleiben
  await page.getByRole('button', { name: 'Eintrag löschen' }).click();
  await page.getByRole('button', { name: 'Ja, löschen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tagebuch');
  await expect(page.getByTestId('journal-count')).toHaveText('2 Einträge und Ereignisse');
  await expect(page.getByTestId('journal-entry')).toHaveText(/Regen über Nacht\./);

  // Tagebuch einer Fläche über die Flächenliste
  await page.goto('./#/garten/flaechen');
  await page.getByRole('link', { name: 'Tagebuch für Beet 1' }).click();
  await expect(page.getByTestId('journal-filter-subject').locator('option:checked')).toHaveText(
    'Beet 1',
  );
  await expect(page.getByTestId('journal-count')).toHaveText('0 Einträge und Ereignisse');
  await context.setOffline(false);
});
