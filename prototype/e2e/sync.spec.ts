import { expect, test } from './fixtures';

// Schritt 7: Cloud-Abgleich ist optional. Ohne Verbindung darf kein Aufruf an Dropbox gehen.
// Echte Konten werden hier nicht verwendet; P07–P10/P13/P15 prüft der Auftraggeber auf Geräten.
test.use({ locale: 'de-DE' });

const dropboxHosts = /dropbox(api)?\.com/;

test('ohne Verbindung: Sync-Karte sichtbar, keine Anfragen an Dropbox', async ({ page }) => {
  const cloudRequests: string[] = [];
  page.on('request', (request) => {
    if (dropboxHosts.test(new URL(request.url()).hostname)) cloudRequests.push(request.url());
  });
  await page.goto('./#/bestand');
  const card = page.getByTestId('sync-card');
  await expect(card.getByRole('heading', { name: 'Cloud-Abgleich' })).toBeVisible();
  await expect(page.getByText('Arbeitsbereich: Mein Garten')).toBeVisible();

  await page.getByLabel('Name', { exact: true }).fill('Lokal bleibt lokal');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByTestId('outbox-pending')).toHaveText('2');
  await page.reload();
  await expect(page.getByTestId('outbox-pending')).toHaveText('2');
  expect(cloudRequests).toEqual([]);
});

test('abgebrochene Dropbox-Anmeldung kehrt zum Bestand zurück', async ({ page }) => {
  await page.goto('./#/bestand');
  await page.evaluate(() => sessionStorage.setItem('seedly.dropbox.return', '#/bestand'));
  await page.goto('./?error=access_denied&error_description=abgebrochen&state=x');
  await expect(page).toHaveURL(/#\/bestand$/);
  expect(new URL(page.url()).search).toBe('');
  await expect(page.getByTestId('sync-card')).toBeVisible();
  // Mit App-Key im Build wird der Abbruch erklärt.
  const configured = await page.getByTestId('sync-status').count();
  if (configured > 0) {
    await expect(page.getByTestId('sync-error')).toContainText('Anmeldung abgebrochen');
  }
  // Ohne App-Key im Build (z. B. CI) erscheint stattdessen der Hinweis „nicht eingerichtet“.
  await expect(
    page.getByTestId('sync-card').getByText(/^Nicht verbunden$|nicht eingerichtet/),
  ).toBeVisible();
});
