import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

// 0.1 Schritt 2: Barrierefreiheit der App-Shell. axe prüft WCAG 2.1 A/AA (u. a. Kontrast,
// Beschriftungen, Rollen) auf jeder Seite in Hell und Dunkel; Tastatur und Layout gezielt.
test.use({ locale: 'de-DE' });

const pages = ['./', './#/einstellungen', './#/diagnose', './#/gibt-es-nicht'];

for (const theme of ['light', 'dark'] as const) {
  test(`keine WCAG-AA-Verstöße (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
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

  const settings = page.getByRole('navigation').getByRole('link', { name: 'Einstellungen' });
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
  for (const path of ['./', './#/einstellungen', './#/diagnose']) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    const small = await page
      .locator('main button, main .choice label, .app-nav a')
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
    page.getByRole('navigation').getByRole('link', { name: 'Einstellungen' }),
  ).toHaveAttribute('aria-current', 'page');
  const log = page.getByTestId('device-log');
  await expect(log).toContainText('start');
  await page.reload();
  await expect(log.getByText('start')).toHaveCount(2);
});

test('Übersicht zeigt den Speicherstatus', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Deine Daten' })).toBeVisible();
  await expect(page.getByTestId('storage-status')).toBeVisible();
});
