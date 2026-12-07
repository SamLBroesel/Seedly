import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// P03: Lokale Datenbank mit Outbox – Erstellen, Bearbeiten, Löschen, auch offline; Neustart.
test.use({ locale: 'de-DE' });

function lotCard(page: Page, name: string): Locator {
  return page.getByTestId('lot').filter({ has: page.getByRole('heading', { name, exact: true }) });
}

function open(lot: Locator, section: string) {
  return lot.locator('summary', { hasText: section }).click();
}

async function createLot(page: Page, name: string, initial: string) {
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Anfangsbestand (optional)').fill(initial);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(lotCard(page, name)).toBeVisible();
}

test('Charge, Bewegung, Aufgabe und Notiz bleiben nach Neuladen erhalten', async ({ page }) => {
  await page.goto('./#/bestand');
  await expect(page.getByText('Arbeitsbereich: Mein Garten')).toBeVisible();

  await createLot(page, 'Tomate Testsorte', '100');
  const lot = lotCard(page, 'Tomate Testsorte');
  await expect(lot.getByTestId('stock')).toHaveText('100 Stück');

  await open(lot, 'Bewegung buchen');
  await lot.getByLabel('Art').selectOption('outbound');
  await lot.getByLabel(/^Menge/).fill('20');
  await lot.getByRole('button', { name: 'Buchen' }).click();
  await expect(lot.getByTestId('stock')).toHaveText('80 Stück');

  await open(lot, 'Aufgaben');
  await lot.getByLabel('Aufgabe', { exact: true }).fill('Aussaat Beet 1');
  await lot.getByLabel(/^Entnahme bei Abschluss/).fill('12');
  await lot.getByRole('button', { name: 'Aufgabe anlegen' }).click();
  await lot.getByRole('button', { name: /^Erledigen/ }).click();
  await expect(lot.getByTestId('stock')).toHaveText('68 Stück');
  await expect(lot.getByRole('button', { name: /^Erledigen/ })).toHaveCount(0);

  await open(lot, 'Notizen');
  await lot.getByLabel('Notiz', { exact: true }).fill('Keimtest nächste Woche');
  await lot.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(lot.getByText('Keimtest nächste Woche')).toBeVisible();

  // Arbeitsbereich, Charge, 3 Bewegungen, Aufgabe anlegen + abschließen, Notiz.
  await expect(page.getByTestId('outbox-pending')).toHaveText('8');

  await page.reload();
  const reloaded = lotCard(page, 'Tomate Testsorte');
  await expect(reloaded.getByTestId('stock')).toHaveText('68 Stück');
  await open(reloaded, 'Notizen');
  await expect(reloaded.getByText('Keimtest nächste Woche')).toBeVisible();
  await expect(page.getByTestId('outbox-pending')).toHaveText('8');
  await expect(page.getByTestId('lot')).toHaveCount(1);
});

test('Ungültige Eingaben werden gemeldet und nicht gespeichert', async ({ page }) => {
  await page.goto('./#/bestand');
  await createLot(page, 'Bohne', '10');
  const lot = lotCard(page, 'Bohne');
  await expect(page.getByTestId('outbox-pending')).toHaveText('3');

  await open(lot, 'Bewegung buchen');
  await lot.getByLabel(/^Menge/).fill('1,5');
  await lot.getByRole('button', { name: 'Buchen' }).click();
  await expect(page.getByRole('alert')).toContainText('Ungültige Menge');
  await expect(lot.getByTestId('stock')).toHaveText('10 Stück');
  await expect(page.getByTestId('outbox-pending')).toHaveText('3');
});

test('Erstellen, Bearbeiten und Löschen funktionieren offline (P03)', async ({ page, context }) => {
  await page.goto('./#/bestand');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);

  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: 'Offline' })).toBeVisible();

    await createLot(page, 'Offline-Charge', '5');
    const lot = lotCard(page, 'Offline-Charge');
    await open(lot, 'Umbenennen');
    await lot.getByLabel('Neuer Name').fill('Offline umbenannt');
    await lot.getByRole('button', { name: 'Umbenennen', exact: true }).click();
    const renamed = lotCard(page, 'Offline umbenannt');
    await expect(renamed.getByTestId('stock')).toHaveText('5 Stück');

    await createLot(page, 'Zu löschen', '1');
    page.once('dialog', (dialog) => void dialog.accept());
    const doomed = lotCard(page, 'Zu löschen');
    await open(doomed, 'Umbenennen');
    await doomed.getByRole('button', { name: 'Charge löschen' }).click();
    await expect(doomed).toHaveCount(0);

    // Neustart ohne Netz: Änderungen sind dauerhaft gespeichert.
    await page.reload();
    await expect(lotCard(page, 'Offline umbenannt').getByTestId('stock')).toHaveText('5 Stück');
    await expect(lotCard(page, 'Zu löschen')).toHaveCount(0);
    await expect(lotCard(page, 'Offline-Charge')).toHaveCount(0);
    // Arbeitsbereich, 2× (Charge + Anfangsbestand), Umbenennen, Löschen.
    await expect(page.getByTestId('outbox-pending')).toHaveText('7');
  } finally {
    await context.setOffline(false);
  }
});

test('Konflikte werden angezeigt und lassen sich quittieren', async ({ page }) => {
  await page.goto('./#/bestand');
  await expect(page.getByText('Arbeitsbereich: Mein Garten')).toBeVisible();
  await expect(page.getByTestId('conflicts')).toHaveCount(0);

  // Konflikte entstehen erst durch echten Sync (Schritt 7); hier direkt in die lokale DB schreiben.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('seedly-prototype');
        request.onerror = () => reject(request.error ?? new Error('open'));
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(['workspaces', 'conflicts'], 'readwrite');
          const all = tx.objectStore('workspaces').getAll();
          all.onsuccess = () => {
            const [workspace] = all.result as { id: string }[];
            tx.objectStore('conflicts').put({
              id: 'test-conflict',
              workspaceId: workspace?.id,
              entityType: 'lot',
              entityId: '019af7a0-0000-7000-8000-000000000002',
              kind: 'field',
              field: 'name',
              localValue: 'Tomate rot',
              remoteValue: 'Tomate gelb',
              outcome: 'remote',
              operationId: '019af7a0-0000-7000-8000-0000000000b1',
              createdAt: Date.now(),
              acknowledgedAt: null,
            });
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error ?? new Error('tx'));
        };
      }),
  );
  await page.reload();
  const panel = page.getByTestId('conflicts');
  await expect(panel).toContainText('„Name“ gleichzeitig geändert');
  await expect(panel).toContainText('„Tomate gelb“');
  await expect(panel).toContainText('Es gilt der Wert des anderen Geräts.');
  await panel.getByRole('button', { name: 'Zur Kenntnis genommen' }).click();
  await expect(page.getByTestId('conflicts')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Arbeitsbereich: Mein Garten')).toBeVisible();
  await expect(page.getByTestId('conflicts')).toHaveCount(0);
});
