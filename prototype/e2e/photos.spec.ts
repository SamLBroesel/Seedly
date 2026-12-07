import { createHash } from 'node:crypto';
import { expect, test } from './fixtures';

// P12 (lokaler Teil): Foto offline ablegen, Vorschau, Hash, bleibt nach Neuladen erhalten.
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
  const hash = createHash('sha256').update(png).digest('hex');
  await expect(photo).toContainText(hash.slice(0, 16));
  await expect(photo.getByRole('img', { name: 'beet.png' })).toBeVisible();

  await context.setOffline(false);
  await page.reload();
  await lot.locator('summary', { hasText: 'Fotos' }).click();
  await expect(lot.getByTestId('photo')).toContainText(hash.slice(0, 16));
  await expect(lot.getByRole('img', { name: 'beet.png' })).toBeVisible();

  await lot.getByRole('button', { name: 'Foto löschen' }).click();
  await expect(lot.getByTestId('photo')).toHaveCount(0);
});
