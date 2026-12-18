import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

// 0.1 Schritt 2: Barrierefreiheit der App-Shell. axe prüft WCAG 2.1 A/AA (u. a. Kontrast,
// Beschriftungen, Rollen) auf jeder Seite im hellen Design; Tastatur und Layout gezielt.
test.use({ locale: 'de-DE' });

const pages = [
  './',
  './#/einstellungen',
  './#/arbeitsbereiche',
  './#/diagnose',
  './#/abgleich',
  './#/pflanzen',
  './#/pflanzen/system%3Acarrot',
  './#/bestand',
  './#/bestand/lagerorte',
  './#/bestand/einkauf',
  './#/suche',
  './#/garten',
  './#/garten/flaechen',
  './#/garten/planung',
  './#/garten/tagebuch',
  './#/garten/statistik',
  './#/garten/rueckblick',
  './#/kalender',
  './#/kalender/regeln',
  './#/etiketten',
  './#/gibt-es-nicht',
];

{
  test('keine WCAG-AA-Verstöße', async ({ page }) => {
    // Viele Seiten mit axe: unter Last (zwei Browser parallel) reichen 30 s nicht.
    test.setTimeout(120_000);
    for (const path of pages) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        results.violations.map(
          (violation) => `${path}: ${violation.id} (${violation.nodes.length})`,
        ),
      ).toEqual([]);
    }
  });
}

test('Tastatur: Sprunglink zuerst, führt zum Inhalt; Navigation erreichbar', async ({ page }) => {
  await page.goto('./');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Zum Inhalt springen' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();

  const settings = page.getByRole('banner').getByRole('link', { name: 'Einstellungen' });
  await settings.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/einstellungen$/);
  await expect(settings).toHaveAttribute('aria-current', 'page');
  // Sprache per Pfeiltaste in der Radiogruppe wechseln.
  await page.getByRole('radio', { name: 'Deutsch' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('Bedienelemente sind mindestens 44 px hoch (Touch-Ziele)', async ({ page }) => {
  for (const path of [
    './',
    './#/einstellungen',
    './#/arbeitsbereiche',
    './#/diagnose',
    './#/pflanzen',
    './#/pflanzen/system%3Acarrot',
    './#/bestand',
    './#/bestand/lagerorte',
    './#/bestand/einkauf',
    './#/garten',
    './#/garten/flaechen',
    './#/garten/planung',
    './#/garten/tagebuch',
    './#/garten/statistik',
    './#/garten/rueckblick',
    './#/kalender',
    './#/kalender/regeln',
    './#/etiketten',
  ]) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    const small = await page
      .locator('main button, main .choice label, .app-nav a, .tabs a, .header-search')
      .evaluateAll((elements) =>
        elements
          .filter((element) => element.getBoundingClientRect().height < 44)
          .map((element) => element.textContent?.trim() ?? element.tagName),
      );
    expect(small, path).toEqual([]);
  }
});

test('Diagnose ist unter „Einstellungen“ eingeordnet; Geräteprotokoll zählt Starts', async ({
  page,
}) => {
  await page.goto('./#/diagnose');
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Einstellungen' }),
  ).toHaveAttribute('aria-current', 'page');
  const log = page.getByTestId('device-log');
  await expect(log).toContainText('start');
  await page.reload();
  await expect(log.getByText('start', { exact: true })).toHaveCount(2);
});

test('Übersicht zeigt den Speicherstatus', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Deine Daten' })).toBeVisible();
  await expect(page.getByTestId('storage-status')).toBeVisible();
});

test('Auswahlfelder überlappen nicht (Gerätebefund: Text ragte ins nächste Feld)', async ({
  page,
}) => {
  await page.goto('./#/einstellungen');
  const boxes = await page.locator('.choice label').evaluateAll((labels) =>
    labels.map((label) => {
      const box = label.getBoundingClientRect();
      const radio = label.querySelector('input')?.getBoundingClientRect();
      const text = label.querySelector('span')?.getBoundingClientRect();
      return { box, radio, text };
    }),
  );
  expect(boxes.length).toBeGreaterThan(0);
  for (const [index, { box, radio, text }] of boxes.entries()) {
    // Radio und Text liegen innerhalb ihres Labels, Text rechts neben dem Radio.
    expect(radio && text && radio.right <= text.left, `label ${index}`).toBe(true);
    expect(text && text.right <= box.right + 0.5, `label ${index}`).toBe(true);
    for (const other of boxes.slice(index + 1)) {
      const overlaps =
        box.left < other.box.right &&
        other.box.left < box.right &&
        box.top < other.box.bottom &&
        other.box.top < box.bottom;
      expect(overlaps, `label ${index}`).toBe(false);
    }
  }
});
