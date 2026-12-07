import { expect, test } from './fixtures';

// P12 (lokaler Teil): Foto offline ablegen (verkleinert als JPEG), Vorschau, Hash, bleibt nach
// Neuladen erhalten.
// Upload und Hash auf Gerät B prüfen Unit-Tests und der Gerätetest des Auftraggebers.
test.use({ locale: 'de-DE' });

// Kleinstes gültiges PNG (1×1 Pixel).
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('Foto offline speichern, Vorschau und Hash, nach Neuladen vorhanden', async ({
  page,
  context,
}) => {
  await page.goto('./#/bestand');
  await page.getByLabel('Name', { exact: true }).fill('Fotobohne');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  const lot = page.getByTestId('lot').filter({ hasText: 'Fotobohne' });
  await expect(lot).toBeVisible();

  await context.setOffline(true);
  await lot.locator('summary', { hasText: 'Fotos' }).click();
  await lot.getByLabel('Bild auswählen').setInputFiles({
    name: 'beet.png',
    mimeType: 'image/png',
    buffer: png,
  });
  const photo = lot.getByTestId('photo');
  await expect(photo).toHaveCount(1);
  await expect(photo.getByTestId('photo-status')).toHaveText(/Wartet auf Upload/);
  // Hash des verkleinerten JPEG (nicht der Originaldatei).
  const hash = (await photo.locator('code').textContent())?.replace('…', '') ?? '';
  expect(hash).toMatch(/^[0-9a-f]{16}$/);
  await expect(photo.getByRole('img', { name: 'beet.jpg' })).toBeVisible();

  await context.setOffline(false);
  await page.reload();
  await lot.locator('summary', { hasText: 'Fotos' }).click();
  await expect(lot.getByTestId('photo')).toContainText(hash);
  await expect(lot.getByRole('img', { name: 'beet.jpg' })).toBeVisible();

  await lot.getByRole('button', { name: 'Foto löschen' }).click();
  await expect(lot.getByTestId('photo')).toHaveCount(0);
});

test('großes Foto wird vor dem Speichern verkleinert (JPEG, höchstens 2048 px)', async ({
  page,
}) => {
  await page.goto('./#/bestand');
  await page.getByLabel('Name', { exact: true }).fill('Großbild');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  const lot = page.getByTestId('lot').filter({ hasText: 'Großbild' });
  // 4000 × 3000 px wie eine Handykamera, im Browser erzeugt.
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 3000;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('kein Canvas');
    const gradient = context.createLinearGradient(0, 0, 4000, 3000);
    gradient.addColorStop(0, '#2e7d32');
    gradient.addColorStop(1, '#f9a825');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 4000, 3000);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    const bytes = new Uint8Array(await (blob ?? new Blob()).arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  });
  await lot.locator('summary', { hasText: 'Fotos' }).click();
  await lot.getByLabel('Bild auswählen').setInputFiles({
    name: 'kamera.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  });
  const image = lot.getByRole('img', { name: 'kamera.jpg' });
  await expect(image).toBeVisible();
  const size = await image.evaluate((img: HTMLImageElement) => [
    img.naturalWidth,
    img.naturalHeight,
  ]);
  expect(size).toEqual([2048, 1536]);
  const bytes = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const request = indexedDB.open('seedly-prototype');
        request.onsuccess = () => {
          const read = request.result
            .transaction('attachments')
            .objectStore('attachments')
            .getAll();
          read.onsuccess = () =>
            resolve((read.result as { size: number; mimeType: string }[]).map((a) => a.size));
        };
      }),
  );
  expect(bytes).toHaveLength(1);
  expect(bytes[0]).toBeLessThanOrEqual(2 * 1024 * 1024);
});

test('Kamera öffnet sich nicht: Hinweis statt Stille', async ({ page }) => {
  await page.goto('./#/bestand');
  await page.getByLabel('Name', { exact: true }).fill('Kamerabohne');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  const lot = page.getByTestId('lot').filter({ hasText: 'Kamerabohne' });
  await lot.locator('summary', { hasText: 'Fotos' }).click();
  // Ohne Dateiauswahl-Dialog bleibt die Seite im Fokus – wie bei verweigerter Kamera.
  await lot.getByText('Foto aufnehmen').click();
  await expect(lot.getByTestId('camera-hint')).toContainText('Kamera-Berechtigung');
});
