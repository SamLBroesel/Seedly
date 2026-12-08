import { expect, test } from './fixtures';
test.use({ locale: 'de-DE' });

// Schritt 1 (0.1): Unterpfad, Reload, Navigation, Assets, CSP und Offline-Start auf dem Build.
test('Startseite lädt unter dem Pages-Unterpfad mit Logo', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Seedly' }).first()).toBeVisible();
});

test('Navigation und Reload auf einer Unterseite (Hash-Routing)', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('navigation').getByRole('link', { name: 'Einstellungen' }).click();
  await expect(page).toHaveURL(/#\/einstellungen$/);
  await expect(page.locator('main h1')).toBeFocused();
  await page.getByRole('link', { name: 'Diagnose und Geräteprotokoll' }).click();
  await expect(page).toHaveURL(/#\/diagnose$/);
  await expect(page.getByTestId('diagnostics')).toBeVisible();
  await expect(page.locator('main h1')).toBeFocused();

  await page.reload();
  await expect(page.getByTestId('diagnostics')).toBeVisible();
  await expect(page.getByTestId('diagnostics')).toContainText('/Seedly/');
});

test('Direkter Aufruf eines Deep-Links und unbekannte Adresse', async ({ page }) => {
  await page.goto('./#/diagnose');
  await expect(page.getByTestId('diagnostics')).toBeVisible();
  await page.goto('./#/gibt-es-nicht');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/nicht gefunden|not found/i);
});

test('Manifest und Icons sind unter dem Unterpfad erreichbar', async ({ page, request }) => {
  await page.goto('./');
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBeTruthy();
  const manifestUrl = new URL(manifestHref ?? '', page.url());
  const manifestResponse = await request.get(manifestUrl.href);
  expect(manifestResponse.ok()).toBe(true);

  const manifest = (await manifestResponse.json()) as { icons: { src: string }[] };
  for (const icon of manifest.icons) {
    const iconResponse = await request.get(new URL(icon.src, manifestUrl).href);
    expect(iconResponse.ok(), icon.src).toBe(true);
  }
  for (const href of await page
    .locator('link[rel~="icon"]')
    .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href))) {
    expect((await request.get(href)).ok(), href).toBe(true);
  }
});

test('Sprache und Darstellung umschalten bleibt nach Reload erhalten', async ({ page }) => {
  await page.goto('./#/einstellungen');
  await page.getByRole('radio', { name: 'English' }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('img', { name: 'Seedly' }).last()).toBeVisible();
});

test('Content-Security-Policy ist im Build gesetzt', async ({ page }) => {
  await page.goto('./');
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toContain('google');
});

test('App startet nach dem ersten Laden offline', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Erst nach einem Neuladen kontrolliert der Service Worker die Seite.
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);

  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Seedly' }).first()).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Offline' })).toBeVisible();

    await page.goto('./#/diagnose');
    await expect(page.getByTestId('diagnostics')).toContainText(/aktiv|active/);
  } finally {
    await context.setOffline(false);
  }
});

test('Prototyp-Reste auf demselben Origin beeinflussen das Produkt nicht', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => {
    localStorage.setItem('seedly.locale', 'en');
    localStorage.setItem('seedly.theme', 'dark');
  });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  // Alte Prototyp-Adresse führt zu einer verständlichen Seite statt ins Leere
  // (`#/bestand` ist seit 0.2 die Bestandsseite des Produkts).
  await page.goto('./#/drive-test');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seite nicht gefunden');
});

test('Mobil: Navigation unten verdeckt keinen Inhalt', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'nur schmale Bildschirme');
  await page.goto('./#/diagnose');
  const nav = page.locator('.app-nav');
  const navBox = await nav.boundingBox();
  const viewport = page.viewportSize();
  expect(navBox && viewport && Math.round(navBox.y + navBox.height)).toBe(viewport?.height);
  // Ganz nach unten gescrollt liegt der Fuß vollständig über der Leiste.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const footer = await page.locator('.app-footer').boundingBox();
  const navAfter = await nav.boundingBox();
  expect(footer && navAfter && footer.y + footer.height <= navAfter.y).toBe(true);
});
