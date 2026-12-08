import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 0.1 Schritt 4: Arbeitsbereiche im Local Mode – alles offline, nach Neuladen erhalten,
// Löschen nur mit Bestätigung und vorheriger Sicherung.
test.use({ locale: 'de-DE' });

async function openBlank(page: Page) {
  await page.route('**/__blank.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>blank</title><link rel="icon" href="data:,">',
    }),
  );
  await page.goto('./__blank.html');
}

test('erster Start legt „Mein Garten“ an; anlegen, umbenennen, wechseln, löschen offline', async ({
  page,
  context,
}) => {
  await page.goto('./');
  // Offline neu laden geht erst, wenn der Service Worker die Seite kontrolliert.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  await expect(page.getByTestId('active-workspace')).toHaveText(/Mein Garten/);
  await expect(page.getByTestId('home-workspace')).toContainText('Mein Garten');

  await page.getByTestId('active-workspace').click();
  await expect(page).toHaveURL(/#\/arbeitsbereiche$/);
  await context.setOffline(true);

  // Leerer Name wird abgewiesen.
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('workspace-error')).toContainText('Bitte einen Namen eingeben');

  await page.getByLabel('Name für neuen Arbeitsbereich').fill('Balkon');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('workspace-message')).toContainText('„Balkon“ angelegt');
  await expect(page.getByTestId('active-workspace')).toHaveText(/Balkon/);
  await expect(page.getByTestId('workspace')).toHaveCount(2);

  const balkon = page.getByTestId('workspace').filter({ hasText: 'Balkon' });
  await balkon.getByRole('button', { name: 'Umbenennen' }).click();
  await balkon.getByLabel('Neuer Name für „Balkon“').fill('Balkon Süd');
  await balkon.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('active-workspace')).toHaveText(/Balkon Süd/);

  await page.getByRole('button', { name: 'Zu „Mein Garten“ wechseln' }).click();
  await expect(page.getByTestId('active-workspace')).toHaveText(/Mein Garten/);
  await page.reload();
  await expect(page.getByTestId('active-workspace')).toHaveText(/Mein Garten/);
  await expect(page.getByTestId('workspace')).toHaveCount(2);

  const sued = page.getByTestId('workspace').filter({ hasText: 'Balkon Süd' });
  await sued.getByRole('button', { name: 'Löschen' }).click();
  await sued.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.getByTestId('workspace')).toHaveCount(2);
  await sued.getByRole('button', { name: 'Löschen' }).click();
  await sued.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByTestId('workspace-message')).toContainText('„Balkon Süd“ gelöscht');
  await expect(page.getByTestId('workspace')).toHaveCount(1);

  // Der letzte bleibt; vor dem Löschen wurde gesichert.
  await expect(page.getByRole('button', { name: 'Löschen' })).toBeDisabled();
  await page.goto('./#/einstellungen');
  await expect(page.getByTestId('backups')).toContainText('vor dem Löschen eines Arbeitsbereichs');
  await context.setOffline(false);
});

test('aktiven Arbeitsbereich löschen wählt den verbleibenden', async ({ page }) => {
  await page.goto('./#/arbeitsbereiche');
  await expect(page.getByTestId('workspace')).toHaveCount(1);
  await page.getByLabel('Name für neuen Arbeitsbereich').fill('Schrebergarten');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('active-workspace')).toHaveText(/Schrebergarten/);
  const item = page.getByTestId('workspace').filter({ hasText: 'Schrebergarten' });
  await item.getByRole('button', { name: 'Löschen' }).click();
  await item.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByTestId('active-workspace')).toHaveText(/Mein Garten/);
});

test('zwei Fenster starten gleichzeitig: genau ein Arbeitsbereich', async ({ context }) => {
  const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
  await Promise.all([a.goto('./#/arbeitsbereiche'), b.goto('./#/arbeitsbereiche')]);
  await expect(a.getByTestId('workspace')).toHaveCount(1);
  await expect(b.getByTestId('workspace')).toHaveCount(1);
  // Änderungen im einen Fenster erscheinen im anderen (Live-Abfrage).
  await a.getByLabel('Name für neuen Arbeitsbereich').fill('Gewächshaus');
  await a.getByRole('button', { name: 'Anlegen' }).click();
  await expect(b.getByTestId('workspace')).toHaveCount(2);
});

test('Prototyp-Reste werden angezeigt und auf Wunsch entfernt', async ({ page }) => {
  await openBlank(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        localStorage.setItem('seedly.sync.link', '{}');
        const request = indexedDB.open('seedly-prototype', 50);
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
        request.onerror = () => reject(request.error ?? new Error('open'));
      }),
  );
  await page.goto('./#/einstellungen');
  const leftovers = page.getByTestId('leftovers');
  await expect(leftovers).toContainText('Reste des Prototyps');
  await leftovers.getByRole('button', { name: 'Prototyp-Daten entfernen' }).click();
  await leftovers.getByRole('button', { name: 'Endgültig entfernen' }).click();
  await expect(leftovers).toHaveText('Prototyp-Daten entfernt.');

  const remaining = await page.evaluate(async () => ({
    databases: (await indexedDB.databases()).map((info) => info.name),
    key: localStorage.getItem('seedly.sync.link'),
  }));
  expect(remaining.databases).not.toContain('seedly-prototype');
  expect(remaining.databases).toContain('seedly');
  expect(remaining.key).toBeNull();
  await page.reload();
  await expect(page.getByTestId('leftovers')).toHaveCount(0);
  await expect(page.getByTestId('active-workspace')).toHaveText(/Mein Garten/);
});

test('Kopfzeile bleibt einzeilig: langer Name gekürzt, Status kompakt daneben', async ({
  page,
  isMobile,
}) => {
  await page.goto('./#/arbeitsbereiche');
  await page
    .getByLabel('Name für neuen Arbeitsbereich')
    .fill('Gemeinschaftsgarten am alten Bahndamm hinter der Kleingartenanlage');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByTestId('active-workspace')).toHaveText(/Gemeinschaftsgarten/);

  const viewport = page.viewportSize();
  if (!viewport) throw new Error('kein Viewport');
  const link = await page.getByTestId('active-workspace').boundingBox();
  const status = await page.locator('.connection').boundingBox();
  const header = await page.locator('.app-header').boundingBox();
  if (!link || !status || !header) throw new Error('Kopfzeile nicht gefunden');

  // Nichts ragt über den Rand, Status in derselben Zeile wie der Arbeitsbereich.
  expect(link.x + link.width).toBeLessThanOrEqual(status.x);
  expect(status.x + status.width).toBeLessThanOrEqual(viewport.width);
  expect(Math.abs(link.y + link.height / 2 - (status.y + status.height / 2))).toBeLessThan(4);
  expect(header.height).toBeLessThan(80);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    viewport.width,
  );

  // Status nicht nur über Farbe: Text für Screenreader, auf dem Handy nur das Symbol sichtbar.
  await expect(page.getByRole('status').filter({ hasText: 'Verbindung: Online' })).toBeVisible();
  await expect(page.locator('.connection-text')).toHaveCSS(
    'position',
    isMobile ? 'absolute' : 'static',
  );
});
