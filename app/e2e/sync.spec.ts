import type { BrowserContext, Page } from '@playwright/test';
import { FakeDropboxServer } from '../src/sync/fakeDropbox';
import { expect, test } from './fixtures';

// 0.1 Schritt 5: Abgleich im Browser mit simulierter Dropbox-API (gleiche Simulation wie in den
// Unit-Tests). Zwei Browser-Kontexte sind zwei Geräte. Die Anmeldung wird übersprungen: Ein
// gespeichertes (falsches) Refresh-Token gilt als verbunden; die Tokenerneuerung ist simuliert.
// Ohne App-Key im Build ist der Abgleich aus – dann prüft der Test nur diesen Zustand.
test.use({ locale: 'de-DE' });

async function connectDevice(context: BrowserContext, server: FakeDropboxServer) {
  await context.addInitScript(() => {
    localStorage.setItem(
      'seedly.app.dropbox.auth',
      JSON.stringify({ refreshToken: 'e2e-refresh', accountId: 'dbid:e2e' }),
    );
  });
  await context.route('https://api.dropboxapi.com/oauth2/token', (route) =>
    route.fulfill({ json: { access_token: 'e2e-access', expires_in: 14_400 } }),
  );
  const forward = async (route: Parameters<Parameters<BrowserContext['route']>[1]>[0]) => {
    const request = route.request();
    const body = request.postDataBuffer();
    const response = await server.fetch(request.url(), {
      method: 'POST',
      headers: await request.allHeaders(),
      ...(body ? { body: new Uint8Array(body) } : {}),
    });
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      body: Buffer.from(await response.arrayBuffer()),
    });
  };
  await context.route('https://api.dropboxapi.com/2/**', forward);
  await context.route('https://content.dropboxapi.com/2/**', forward);
}

async function syncAvailable(page: Page): Promise<boolean> {
  await page.goto('./#/abgleich');
  const status = page.getByTestId('sync-status');
  const unavailable = page.getByText('In dieser Version ist kein Abgleich eingerichtet.');
  await expect(status.or(unavailable).first()).toBeVisible();
  return status.isVisible();
}

test('ohne Verbindung: Seite erklärt den Abgleich, keine Netzaufrufe zu Dropbox', async ({
  page,
}) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('dropbox')) calls.push(request.url());
  });
  if (await syncAvailable(page)) {
    await expect(page.getByTestId('sync-status')).toHaveText('Nicht mit Dropbox verbunden.');
    await expect(page.getByRole('button', { name: 'Mit Dropbox verbinden' })).toBeEnabled();
  }
  await page.goto('./#/diagnose');
  await expect(page.getByTestId('sync-diagnostics')).toBeVisible();
  expect(calls).toEqual([]);
});

test('zwei Geräte: anlegen, beitreten, umbenennen in beide Richtungen, offline nachholen', async ({
  browser,
}) => {
  const server = new FakeDropboxServer();
  const contextA = await browser.newContext({ locale: 'de-DE' });
  const contextB = await browser.newContext({ locale: 'de-DE' });
  try {
    await connectDevice(contextA, server);
    await connectDevice(contextB, server);
    const a = await contextA.newPage();
    test.skip(!(await syncAvailable(a)), 'Build ohne Dropbox-App-Key');

    // Gerät A: erstes Gerät legt seinen Arbeitsbereich in Dropbox ab.
    await expect(a.getByTestId('sync-status')).toHaveText('Mit Dropbox verbunden.');
    await expect(a.getByTestId('sync-outcome')).toContainText('„Mein Garten“ liegt jetzt');
    await expect(a.getByTestId('sync-last-run')).toBeVisible();
    await a.goto('./#/arbeitsbereiche');
    const gardenA = a.getByTestId('workspace').filter({ hasText: 'Mein Garten' });
    await expect(gardenA).toContainText('in Dropbox');
    await expect(gardenA.getByRole('button', { name: 'Löschen' })).toBeDisabled();
    await gardenA.getByRole('button', { name: 'Umbenennen' }).click();
    await gardenA.getByLabel('Neuer Name für „Mein Garten“').fill('Garten am Haus');
    await gardenA.getByRole('button', { name: 'Speichern' }).click();
    await a.goto('./#/abgleich');
    await a.getByRole('button', { name: 'Jetzt abgleichen' }).click();
    await expect(a.getByTestId('sync-workspace').first()).not.toContainText('noch nicht gesendet');

    // Gerät B: tritt dem einzigen Arbeitsbereich bei; sein eigener bleibt lokal.
    const b = await contextB.newPage();
    await b.goto('./#/abgleich');
    await expect(b.getByTestId('sync-outcome')).toContainText('beigetreten');
    await expect(b.getByTestId('active-workspace')).toHaveText(/Garten am Haus/);
    const rows = b.getByTestId('sync-workspace');
    await expect(rows.filter({ hasText: 'Garten am Haus' })).toContainText('in Dropbox');
    await expect(rows.filter({ hasText: 'Mein Garten' })).toContainText('nur auf diesem Gerät');

    // B benennt um, A übernimmt.
    await b.goto('./#/arbeitsbereiche');
    const shared = b.getByTestId('workspace').filter({ hasText: 'Garten am Haus' });
    await shared.getByRole('button', { name: 'Umbenennen' }).click();
    await shared.getByLabel('Neuer Name für „Garten am Haus“').fill('Gemeinsamer Garten');
    await shared.getByRole('button', { name: 'Speichern' }).click();
    await b.goto('./#/abgleich');
    await b.getByRole('button', { name: 'Jetzt abgleichen' }).click();
    const sharedRow = b.getByTestId('sync-workspace').filter({ hasText: 'Gemeinsamer Garten' });
    await expect(sharedRow).toContainText('in Dropbox');
    await expect(sharedRow).not.toContainText('noch nicht gesendet');
    await a.getByRole('button', { name: 'Jetzt abgleichen' }).click();
    await expect(a.getByTestId('active-workspace')).toHaveText(/Gemeinsamer Garten/);

    // A offline: Änderung bleibt ausstehend und wird nach dem Wiederverbinden gesendet.
    await contextA.setOffline(true);
    await a.goto('./#/arbeitsbereiche');
    const offline = a.getByTestId('workspace').filter({ hasText: 'Gemeinsamer Garten' });
    await offline.getByRole('button', { name: 'Umbenennen' }).click();
    await offline.getByLabel('Neuer Name für „Gemeinsamer Garten“').fill('Offline umbenannt');
    await offline.getByRole('button', { name: 'Speichern' }).click();
    await a.goto('./#/abgleich');
    await expect(a.getByTestId('sync-workspace').first()).toContainText(
      '1 Änderungen noch nicht gesendet',
    );
    await expect(a.getByRole('button', { name: 'Jetzt abgleichen' })).toBeDisabled();
    await contextA.setOffline(false);
    // Wieder online löst den Abgleich automatisch aus.
    await expect(a.getByTestId('sync-workspace').first()).not.toContainText('noch nicht gesendet');
    await b.getByRole('button', { name: 'Jetzt abgleichen' }).click();
    await expect(b.getByTestId('active-workspace')).toHaveText(/Offline umbenannt/);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});

test('Fehlersimulation unter Diagnose: Dropbox voll wird erklärt, nichts geht verloren', async ({
  browser,
}) => {
  const server = new FakeDropboxServer();
  const context = await browser.newContext({ locale: 'de-DE' });
  try {
    await connectDevice(context, server);
    const page = await context.newPage();
    test.skip(!(await syncAvailable(page)), 'Build ohne Dropbox-App-Key');
    await expect(page.getByTestId('sync-outcome')).toBeVisible();

    await page.goto('./#/diagnose');
    // Gerätebefund CI (Chromium, andere Schrift): lange Optionstexte verbreiterten die Auswahl,
    // sie überdeckte den Button. Nichts darf über den Rand ragen oder sich überlappen.
    const select = await page.getByTestId('fault-kind').boundingBox();
    const inject = await page.getByRole('button', { name: 'Fehler einreihen' }).boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    if (!select || !inject) throw new Error('Fehlersimulation nicht gefunden');
    expect(select.x + select.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    const overlaps =
      select.x < inject.x + inject.width &&
      inject.x < select.x + select.width &&
      select.y < inject.y + inject.height &&
      inject.y < select.y + select.height;
    expect(overlaps).toBe(false);
    await page.getByTestId('fault-kind').selectOption('quota');
    await page.getByRole('button', { name: 'Fehler einreihen' }).click();
    await expect(page.getByTestId('fault-pending')).toHaveText('Eingereiht: 1');

    await page.goto('./#/arbeitsbereiche');
    const garden = page.getByTestId('workspace').filter({ hasText: 'Mein Garten' });
    await garden.getByRole('button', { name: 'Umbenennen' }).click();
    await garden.getByLabel('Neuer Name für „Mein Garten“').fill('Voll');
    await garden.getByRole('button', { name: 'Speichern' }).click();
    // Der automatische Abgleich (2 s nach der Änderung) trifft auf den simulierten Fehler.
    await page.goto('./#/abgleich');
    await expect(page.getByTestId('sync-issue')).toContainText('Deine Dropbox ist voll');
    await expect(page.getByTestId('sync-workspace').first()).toContainText(
      '1 Änderungen noch nicht gesendet',
    );
    // Simulierter Fehler wirkt nur einmal: der nächste Versuch gelingt.
    await page.getByRole('button', { name: 'Jetzt abgleichen' }).click();
    await expect(page.getByTestId('sync-issue')).toHaveCount(0);
    await expect(page.getByTestId('sync-workspace').first()).not.toContainText(
      'noch nicht gesendet',
    );
  } finally {
    await context.close();
  }
});
