import { expect, test as base } from '@playwright/test';

// P01: Unterpfad, Reload, Navigation und Assets funktionieren auf dem statischen Build.
// Jeder Test schlägt zusätzlich fehl, wenn Konsolenfehler oder HTTP-Fehler auftreten.
const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('response', (response) => {
        if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

test('Startseite lädt unter dem Pages-Unterpfad mit Logo', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Seedly' }).first()).toBeVisible();
});

test('Navigation und Reload auf einer Unterseite (Hash-Routing)', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('navigation').getByRole('link').nth(1).click();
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
  await page.goto('./');
  await page.getByRole('button', { name: 'EN' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('combobox').selectOption('dark');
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
});

test('Drive-Test-Seite lädt ohne Google-Skripte und ohne Anmeldung', async ({ page }) => {
  const googleRequests: string[] = [];
  page.on('request', (request) => {
    if (/google\.com|googleapis\.com/.test(request.url())) googleRequests.push(request.url());
  });
  await page.goto('./#/drive-test');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Drive/);
  // Google-Skripte werden erst bei Bedarf geladen (lokale Funktionen bleiben offline nutzbar).
  expect(googleRequests).toEqual([]);

  const configured = await page.getByRole('button', { name: /Anmelden|Sign in/ }).count();
  if (configured > 0) {
    // Ohne Anmeldung sind alle Drive-Aktionen gesperrt.
    await expect(
      page.getByRole('button', { name: /Testordner anlegen|Create test folder/ }),
    ).toBeDisabled();
    await expect(
      page.getByRole('button', { name: /Inhalt auflisten|List contents/ }),
    ).toBeDisabled();
  } else {
    await expect(page.getByRole('alert')).toContainText('VITE_GOOGLE_CLIENT_ID');
  }
});

test('Dropbox-Rücksprung wird übernommen und aus der Adresse entfernt', async ({ page }) => {
  const dropboxRequests: string[] = [];
  page.on('request', (request) => {
    if (/dropbox/.test(request.url())) dropboxRequests.push(request.url());
  });
  // Simulierter Abbruch auf der Dropbox-Anmeldeseite.
  await page.goto(
    './?error=access_denied&error_description=The+user+chose+not+to+give+access&state=x',
  );
  await expect(page).toHaveURL(/\/Seedly\/#\/dropbox-test$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Dropbox/);

  const configured = await page
    .getByRole('button', { name: /Mit Dropbox verbinden|Connect to Dropbox/ })
    .count();
  if (configured > 0) {
    await expect(page.getByTestId('spike-log')).toContainText('access_denied');
    await expect(
      page.getByRole('button', { name: /Ordner prüfen bzw. anlegen|Check or create folder/ }),
    ).toBeDisabled();
  } else {
    await expect(page.getByRole('alert')).toContainText('VITE_DROPBOX_APP_KEY');
  }
  expect(dropboxRequests).toEqual([]);
});

test('App startet nach dem ersten Laden offline (P02)', async ({ page, context }) => {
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
