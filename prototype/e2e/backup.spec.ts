import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';

// P14 (automatisierter Teil): Sicherung exportieren, lokale Datenbank löschen, Sicherung
// einlesen; Daten und Foto (gleicher Hash) sind vollständig wiederhergestellt.
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 90_000 });

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('Sicherung exportieren, Datenbank löschen, einlesen: alles wiederhergestellt (P14)', async ({
  page,
}) => {
  await page.goto('./#/bestand');
  await page.getByLabel('Name', { exact: true }).fill('Sicherungsbohne');
  await page.getByLabel('Anfangsbestand (optional)').fill('42');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  const lot = page.getByTestId('lot').filter({ hasText: 'Sicherungsbohne' });
  await expect(lot.getByTestId('stock')).toHaveText('42 Stück');
  await lot.locator('summary', { hasText: 'Fotos' }).click();
  await lot.getByLabel('Bild auswählen').setInputFiles({
    name: 'beet.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(lot.getByTestId('photo')).toHaveCount(1);
  const hash = (await lot.getByTestId('photo').locator('code').textContent()) ?? '';

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-backup').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^seedly-sicherung-.*\.seedly$/);
  await expect(page.getByTestId('export-done')).toContainText('Sicherung erstellt');
  const file = await readFile(await download.path());
  expect(file.subarray(0, 8).toString('latin1')).toBe('SEEDLYBK');

  // Lokale Datenbank löschen, ohne dass die App sie offen hält.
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
        const request = indexedDB.deleteDatabase('seedly-prototype');
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error ?? new Error('delete'));
        request.onblocked = () => reject(new Error('blocked'));
      }),
  );
  await page.goto('./#/bestand');
  await expect(page.getByTestId('lot')).toHaveCount(0);

  // Beschädigte Datei wird abgelehnt, ohne etwas zu ändern.
  await page.getByTestId('import-backup').setInputFiles({
    name: 'kaputt.seedly',
    mimeType: 'application/octet-stream',
    buffer: Buffer.concat([file.subarray(0, file.length - 10), Buffer.alloc(10)]),
  });
  await expect(page.getByTestId('backup-error')).toContainText('kann nicht wiederhergestellt');

  await page.getByTestId('import-backup').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'application/octet-stream',
    buffer: file,
  });
  const preview = page.getByTestId('backup-preview');
  await expect(preview).toContainText('1 Chargen');
  await expect(preview).toContainText('1 Fotos');
  await preview.getByTestId('restore-backup').click();

  await expect(page.getByTestId('restore-done')).toBeVisible();
  const restored = page.getByTestId('lot').filter({ hasText: 'Sicherungsbohne' });
  await expect(restored.getByTestId('stock')).toHaveText('42 Stück');
  await restored.locator('summary', { hasText: 'Fotos' }).click();
  await expect(restored.getByTestId('photo')).toContainText(hash.replace('…', ''));
  await expect(restored.getByRole('img', { name: 'beet.jpg' })).toBeVisible();
  // Vor dem Ersetzen wurde eine lokale Sicherung angelegt.
  await expect(page.getByTestId('backups')).toContainText('vor dem Wiederherstellen');
});
