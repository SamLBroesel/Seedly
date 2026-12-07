import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { currentDatabaseVersion as target } from '../src/data/db';
import { buildV1Fixture, seedV1Database } from '../src/data/testing/seedV1';
import { expect, test } from './fixtures';

// P04: Eine von Build 9264c9f (Schema v1) hinterlassene Datenbank wird beim Start auf die aktuelle Version gehoben.
test.use({ locale: 'de-DE' });
// Lange Abläufe (Seed, Migration, Download, mehrfaches Neuladen); unter paralleler Last > 30 s möglich.
test.describe.configure({ timeout: 90_000 });

const databaseName = 'seedly-prototype';

async function seedV1(page: Page, corrupt = false) {
  // Gleicher Origin, aber ohne App-Code: Die App darf die Datenbank vorher nicht öffnen.
  await page.route('**/__seed.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>seed</title><link rel="icon" href="data:,">',
    }),
  );
  await page.goto('./__seed.html');
  await page.evaluate(seedV1Database, { name: databaseName, rows: buildV1Fixture({ corrupt }) });
}

/** Liest die Datenbank roh in der gespeicherten Version (ohne Schema, ohne Migration). */
function readRaw(page: Page) {
  return page.evaluate(
    (name) =>
      new Promise<{ version: number; movements: Record<string, unknown>[] }>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onerror = () => reject(request.error ?? new Error('open'));
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction('movements').objectStore('movements').getAll();
          all.onsuccess = () => {
            resolve({ version: db.version, movements: all.result as Record<string, unknown>[] });
            db.close();
          };
          all.onerror = () => reject(all.error ?? new Error('getAll'));
        };
      }),
    databaseName,
  );
}

test('v1-Daten werden nach Sicherung verlustfrei auf die aktuelle Version aktualisiert', async ({
  page,
}) => {
  await seedV1(page);
  await page.goto('./#/bestand');

  await expect(page.getByTestId('migration-notice')).toContainText(`von Schema v1 auf v${target}`);
  const lot = page.getByTestId('lot').filter({ hasText: 'Migrationstest' });
  await expect(lot.getByTestId('stock')).toHaveText('70 Stück');
  await expect(page.getByTestId('outbox-pending')).toHaveText('4');
  await expect(page.getByTestId('backups')).toContainText(`v1 → v${target}, 9 Datensätze`);

  // Sicherung herunterladen und Inhalt prüfen: unveränderter v1-Stand.
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Herunterladen (JSON)' }).click();
  const download = await downloadPromise;
  const json = JSON.parse(await readFile(await download.path(), 'utf8')) as {
    format: string;
    fromVersion: number;
    tables: { movements: { quantity: number }[] };
  };
  expect(json.format).toBe('seedly-prototype-snapshot');
  expect(json.fromVersion).toBe(1);
  expect(json.tables.movements.map((m) => m.quantity).sort()).toEqual([-30, 100]);

  const raw = await readRaw(page);
  expect(raw.version).toBe(target * 10); // Dexie-Version × 10
  expect(raw.movements.every((m) => !('quantity' in m) && 'direction' in m)).toBe(true);

  // Zweiter Start: keine erneute Migration, keine neue Sicherung.
  await page.reload();
  await expect(lot.getByTestId('stock')).toHaveText('70 Stück');
  await expect(page.getByTestId('migration-notice')).toHaveCount(0);
  await expect(page.getByTestId('backups').getByRole('listitem')).toHaveCount(1);

  await page.goto('./#/diagnose');
  await expect(page.getByTestId('diagnostics')).toContainText(`Schema v${target}`);
});

test('fehlschlagende Migration verliert nichts und bietet die Sicherung an', async ({ page }) => {
  await seedV1(page, true);
  await page.goto('./#/bestand');

  await expect(page.getByRole('alert')).toContainText('Es ging nichts verloren');
  await expect(page.getByText('Erhalten: Daten in Schema-Version v1.')).toBeVisible();
  await expect(page.getByTestId('backups')).toContainText(`v1 → v${target}, 9 Datensätze`);

  const raw = await readRaw(page);
  expect(raw.version).toBe(10); // weiterhin Dexie-Version 1
  expect(raw.movements.map((m) => m.quantity).sort()).toEqual([0, 100]);

  await page.goto('./#/diagnose');
  await expect(page.getByTestId('diagnostics')).toContainText('Fehler (migration)');
});
