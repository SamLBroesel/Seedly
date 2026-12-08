import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.2 Schritt 3c: Foto an einer Charge offline speichern (verkleinert als JPEG), Vorschau,
// Status, bleibt nach Neuladen; Sicherung mit Foto im Rundlauf (Formatversion 3).
// Upload und Hash auf einem zweiten Gerät prüfen Unit-Tests und der Gerätetest B.
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 120_000 });

// Kleinstes gültiges PNG (1×1 Pixel).
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function lotWithPhoto(page: Page) {
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByLabel('Eigene Bezeichnung (optional mit Pflanze)').fill('Fotobohne');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Fotobohne');
  await page.getByTestId('photo-file').setInputFiles({
    name: 'tuete vorn.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(page.getByTestId('photos-message')).toContainText('Foto gespeichert');
  await expect(page.getByTestId('photo')).toHaveCount(1);
}

test('Foto offline speichern: verkleinert als JPEG, Vorschau, Status, nach Neuladen da', async ({
  page,
  context,
}) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  await context.setOffline(true);
  await lotWithPhoto(page);
  const photo = page.getByTestId('photo');
  await expect(photo).toContainText('tuete vorn.jpg');
  await expect(photo.getByRole('img', { name: 'tuete vorn.jpg' })).toBeVisible();
  await expect(photo.getByTestId('photo-status')).toHaveText(
    'Auf diesem Gerät; wird beim nächsten Abgleich gesendet',
  );
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);

  await page.reload();
  await expect(page.getByRole('img', { name: 'tuete vorn.jpg' })).toBeVisible();

  // Nicht lesbares Format: verständliche Meldung, nichts gespeichert.
  await page.getByTestId('photo-file').setInputFiles({
    name: 'kaputt.heic',
    mimeType: 'image/heic',
    buffer: Buffer.from('kein Bild'),
  });
  await expect(page.getByTestId('photos-error')).toContainText('kann der Browser nicht lesen');
  await expect(page.getByTestId('photo')).toHaveCount(1);

  await page.getByRole('button', { name: 'Foto tuete vorn.jpg löschen' }).click();
  await expect(page.getByTestId('photo')).toHaveCount(0);
  await context.setOffline(false);
});

test('Sicherung mit Foto: exportieren, Datenbank löschen, einlesen – Foto wieder da', async ({
  page,
}) => {
  await lotWithPhoto(page);
  await page.goto('./#/einstellungen');
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-backup').click();
  const download = await downloadPromise;
  const file = await readFile(await download.path());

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

  await page.goto('./#/einstellungen');
  await page.getByTestId('import-backup').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'application/octet-stream',
    buffer: file,
  });
  const preview = page.getByTestId('backup-preview');
  await expect(preview).toContainText('1 Fotos');
  await expect(preview).toContainText('Fotoinhalte:');
  await preview.getByTestId('restore-backup').click();
  await expect(page.getByTestId('restore-done')).toBeVisible();

  await page.goto('./#/bestand');
  await page.getByRole('link', { name: 'Fotobohne' }).click();
  await expect(page.getByRole('img', { name: 'tuete vorn.jpg' })).toBeVisible();
});
