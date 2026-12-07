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

test('belegte Datenbank: Speichern zeigt Rückmeldung, Doppelklick legt nur einmal an', async ({
  page,
}) => {
  await page.goto('./#/bestand');
  await expect(page.getByText('Arbeitsbereich: Mein Garten')).toBeVisible();
  // Nachbildung des Gerätebefunds: Eine andere Verbindung (z. B. ein eingefrorenes zweites
  // Seedly-Fenster) hält die Datenbank 3 s mit einer Schreibtransaktion belegt.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('seedly-prototype');
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(['lots'], 'readwrite');
          const until = Date.now() + 3000;
          const spin = () => {
            if (Date.now() < until) tx.objectStore('lots').count().onsuccess = spin;
          };
          spin();
          tx.oncomplete = () => db.close();
          resolve();
        };
      }),
  );
  await page.getByLabel('Name', { exact: true }).fill('Geduldige Bohne');
  const button = page.getByRole('button', { name: 'Anlegen', exact: true });
  await button.click();
  await button.click();
  const status = page.getByTestId('save-status');
  await expect(status).toContainText('Speichern dauert länger');
  await expect(page.getByTestId('lot')).toHaveCount(1, { timeout: 10_000 });
  await expect(status).toBeEmpty();
  await expect(page.getByTestId('outbox-pending')).toHaveText('2');
});
