import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.1 Schritt 6: Sicherung exportieren, lokale Datenbank löschen, Sicherung einlesen; alle
// Arbeitsbereiche sind wieder da. Beschädigte und Prototyp-Dateien ändern nichts.
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 90_000 });

async function deleteDatabase(page: Page) {
  // Ohne geöffnete App, damit niemand die Datenbank offen hält.
  await page.route('**/__blank.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>blank</title><link rel="icon" href="data:,">',
    }),
  );
  await page.goto('./__blank.html');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase('seedly');
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error ?? new Error('delete'));
        request.onblocked = () => reject(new Error('blocked'));
      }),
  );
}

test('Sicherung exportieren, Datenbank löschen, einlesen: alles wiederhergestellt', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page.getByTestId('home-workspace')).toContainText('Mein Garten');
  // Noch keine Sicherung und nichts in Dropbox: Hinweis auf der Übersicht.
  await expect(page.getByTestId('backup-reminder')).toContainText('noch keine Sicherung');

  await page.goto('./#/arbeitsbereiche');
  await page.getByLabel('Name für neuen Arbeitsbereich').fill('Balkon');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('workspace')).toHaveCount(2);

  await page.goto('./#/einstellungen');
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-backup').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^seedly-sicherung-.*\.seedly$/);
  await expect(page.getByTestId('export-done')).toContainText('Sicherung erstellt');
  const file = await readFile(await download.path());
  expect(file.subarray(0, 8).toString('latin1')).toBe('SEEDLYBK');
  expect(file.readUInt32LE(8)).toBe(2);

  await page.goto('./');
  await expect(page.getByTestId('home-workspace')).toBeVisible();
  await expect(page.getByTestId('backup-reminder')).toHaveCount(0);

  await deleteDatabase(page);
  await page.goto('./#/arbeitsbereiche');
  await expect(page.getByTestId('workspace')).toHaveCount(1);
  await expect(page.getByTestId('workspace').filter({ hasText: 'Balkon' })).toHaveCount(0);

  await page.goto('./#/einstellungen');
  // Beschädigte Datei: abgelehnt, nichts geändert.
  await page.getByTestId('import-backup').setInputFiles({
    name: 'kaputt.seedly',
    mimeType: 'application/octet-stream',
    buffer: Buffer.concat([file.subarray(0, file.length - 10), Buffer.alloc(10)]),
  });
  await expect(page.getByTestId('backup-error')).toContainText('beschädigt oder verändert');
  // Sicherung des Prototyps (Formatversion 1): abgelehnt.
  const prototype = Buffer.from(file);
  prototype.writeUInt32LE(1, 8);
  await page.getByTestId('import-backup').setInputFiles({
    name: 'prototyp.seedly',
    mimeType: 'application/octet-stream',
    buffer: prototype,
  });
  await expect(page.getByTestId('backup-error')).toContainText('Prototyp');
  await expect(page.getByTestId('backup-preview')).toHaveCount(0);

  await page.getByTestId('import-backup').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'application/octet-stream',
    buffer: file,
  });
  const preview = page.getByTestId('backup-preview');
  await expect(preview).toContainText('Mein Garten');
  await expect(preview).toContainText('Balkon');
  await preview.getByTestId('restore-backup').click();

  await expect(page.getByTestId('restore-done')).toBeVisible();
  // Vor dem Ersetzen wurde der bisherige Stand lokal gesichert.
  await expect(page.getByTestId('backups')).toContainText('vor dem Wiederherstellen');
  await page.goto('./#/arbeitsbereiche');
  await expect(page.getByTestId('workspace')).toHaveCount(2);
  await expect(page.getByTestId('workspace').filter({ hasText: 'Balkon' })).toHaveCount(1);
  // Nach Neuladen weiterhin da.
  await page.reload();
  await expect(page.getByTestId('workspace')).toHaveCount(2);
});
