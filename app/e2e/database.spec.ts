import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.1 Schritt 3: lokale Datenbank im echten Browser. Migration, Abbruch und Sicherungsfehler
// prüfen Unit-Tests mit einer künstlichen v2 (src/data/migration.test.ts).
test.use({ locale: 'de-DE' });

/** Leere Seite auf demselben Origin, ohne App-Code: die App öffnet die Datenbank nicht vorher. */
async function openBlank(page: Page) {
  await page.route('**/__blank.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>blank</title><link rel="icon" href="data:,">',
    }),
  );
  await page.goto('./__blank.html');
}

test('Datenbank öffnet beim Start; Diagnose zeigt Version, Gerät und Ausstand', async ({
  page,
}) => {
  await page.goto('./#/diagnose');
  const facts = page.getByTestId('diagnostics');
  await expect(facts).toContainText('Version 5');
  await expect(facts).toContainText('Nicht übertragene Änderungen');
  await expect(page.getByTestId('database-notice')).toHaveCount(0);
  await page.goto('./#/einstellungen');
  await expect(page.getByText('Keine lokalen Sicherungen vorhanden.')).toBeVisible();
});

test('Daten aus einer neueren Seedly-Version werden nicht geöffnet', async ({
  page,
  pageErrors,
}) => {
  await openBlank(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        // Dexie speichert Version n als IndexedDB-Version n × 10.
        const request = indexedDB.open('seedly', 990);
        request.onupgradeneeded = () => request.result.createObjectStore('workspaces');
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
        request.onerror = () => reject(request.error ?? new Error('open'));
      }),
  );
  await page.goto('./#/diagnose');
  const notice = page.getByTestId('database-notice');
  await expect(notice).toContainText('aus einer neueren Seedly-Version');
  await expect(page.getByTestId('diagnostics')).toContainText('Fehler (newer-version)');
  // Die App bleibt bedienbar (Einstellungen, Diagnose) und meldet keine Konsolenfehler.
  await page.getByRole('navigation').getByRole('link', { name: 'Einstellungen' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
  expect(pageErrors).toEqual([]);
});

test('anderes Fenster aktualisiert die Datenbank: dieses Fenster bittet um Neuladen', async ({
  page,
  context,
}) => {
  await page.goto('./#/diagnose');
  await expect(page.getByTestId('diagnostics')).toContainText('Version 5');
  const other = await context.newPage();
  await openBlank(other);
  await other.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('seedly', 60);
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
        request.onerror = () => reject(request.error ?? new Error('open'));
      }),
  );
  await expect(page.getByTestId('database-notice')).toContainText('in einem anderen Fenster');
  await expect(page.getByRole('button', { name: 'Neu laden' })).toBeVisible();
  await other.close();
});
