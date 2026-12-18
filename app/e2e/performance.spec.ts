import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from './fixtures';

// 0.2 Schritt 4: Leistung im echten Browser mit realistischen Datenmengen (500 Chargen,
// 5 000 Bewegungen, 200 Fotos; ab 0.3 Anbau und Kalender, ab 0.4 Planung, Einzelpflanzen, Regeln,
// Etiketten, ab 0.5 Tagebuch, Statistik und Rückblick). Läuft nur auf Anforderung: Die Sicherungsdatei erzeugt vorher
// der Messlauf in src/perf/performance.test.ts (SEEDLY_PERF=1, SEEDLY_PERF_OUT=<Ordner>):
//   SEEDLY_PERF_OUT=<Ordner> npx playwright test performance
// Im Projekt „mobile“ wird die CPU per DevTools vierfach gedrosselt (Näherung an ein
// Mittelklasse-Telefon). Die Zeiten enthalten den Aufwand von Playwright und sind Richtwerte.
const outDir = process.env.SEEDLY_PERF_OUT;
test.skip(!outDir, 'nur mit SEEDLY_PERF_OUT (Leistungsmessung)');
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 600_000 });
// Gemessen wird, nicht bewertet: großzügige Wartezeit, damit ein langsamer Lauf eine Zahl ergibt.
const slow = expect.configure({ timeout: 60_000 });

test('Wiederherstellen und Seiten mit großem Datenbestand', async ({ page }, testInfo) => {
  if (!outDir) return;
  const results: Record<string, number> = {};
  const measure = async (name: string, run: () => Promise<void>) => {
    const start = Date.now();
    await run();
    results[name] = Date.now() - start;
  };
  if (testInfo.project.name === 'mobile') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }

  await page.goto('./#/einstellungen');
  await slow(page.getByTestId('import-backup')).toBeAttached();
  const preview = page.getByTestId('backup-preview');
  await measure('restore.check.ms', async () => {
    await page.getByTestId('import-backup').setInputFiles(join(outDir, 'perf.seedly'));
    await slow(preview).toContainText('Garten', { timeout: 300_000 });
  });
  await slow(preview).toContainText('500 Fotos');
  await measure('restore.apply.ms', async () => {
    await preview.getByTestId('restore-backup').click();
    await slow(page.getByTestId('restore-done')).toBeVisible({ timeout: 300_000 });
  });

  await measure('start.overview.ms', async () => {
    await page.goto('./');
    await page.reload();
    await slow(page.getByTestId('overview')).toBeVisible();
    await slow(page.getByTestId('overview-recent')).toBeVisible();
  });
  await measure('inventory.list.ms', async () => {
    await page.goto('./#/bestand');
    // Zuerst 50 Chargen (0.5, E9); die Überschrift nennt alle 500.
    await slow(page.getByTestId('lot')).toHaveCount(50);
    await slow(page.getByRole('heading', { name: /500/ })).toBeVisible();
  });
  await measure('inventory.filter.ms', async () => {
    await page.getByTestId('lot-search').fill('Sorte 49');
    await slow(page.getByRole('heading', { name: /500/ })).toBeHidden();
    await slow(page.getByTestId('lot').first()).toContainText('Sorte 49');
  });
  await measure('lot.page.ms', async () => {
    await page.getByTestId('lot').first().getByRole('link').first().click();
    await slow(page.getByTestId('movement').first()).toBeVisible();
  });
  await measure('lot.photos.ms', async () => {
    await page.goto('./#/bestand');
    await page.getByTestId('lot-search').fill('Sorte 8');
    // „Sorte 8“ ist Charge 8 (Index 7) und trägt Fotos (Foto i gehört zu Charge 7·i mod 500).
    await page
      .getByTestId('lots')
      .getByRole('link', { name: /Sorte 8$/ })
      .click();
    await slow(page.getByTestId('photo').first().getByRole('img')).toBeVisible();
  });
  await measure('garden.list.ms', async () => {
    await page.goto('./#/garten');
    await slow(page.getByTestId('group')).toHaveCount(300);
  });
  await measure('group.page.ms', async () => {
    await page.getByTestId('group').first().getByRole('link').click();
    // 10 Ereignisse aus 0.3, bei geernteten Gruppen 3 Ernten aus 0.5.
    await slow(page.getByTestId('event').first()).toBeVisible();
    results['group.events'] = await page.getByTestId('event').count();
  });
  // 0.4: Eine einzeln geführte Gruppe und ihre Pflanzen (IDs direkt aus IndexedDB).
  const plants = await page.evaluate(
    () =>
      new Promise<{ id: string; groupId: string; number: number }[]>((resolve, reject) => {
        const open = indexedDB.open('seedly');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result
            .transaction('individualPlants')
            .objectStore('individualPlants')
            .getAll();
          request.onsuccess = () => {
            resolve(
              (request.result as { id: string; groupId: string; number: number }[]).map(
                ({ id, groupId, number }) => ({ id, groupId, number }),
              ),
            );
            open.result.close();
          };
          request.onerror = () => reject(request.error);
        };
      }),
  );
  expect(plants).toHaveLength(500);
  const first = plants[0] as { id: string; groupId: string; number: number };
  await measure('group.plants.ms', async () => {
    await page.goto(`./#/garten/anbau/${first.groupId}`);
    await slow(page.getByTestId('plant')).toHaveCount(10);
  });
  await measure('plant.page.ms', async () => {
    await page.goto(`./#/garten/pflanze/${first.id}`);
    await slow(page.getByTestId('plant-event').first()).toBeVisible();
  });
  await measure('planning.ms', async () => {
    await page.goto('./#/garten/planung');
    await slow(page.getByTestId('plan-entry')).toHaveCount(200);
  });
  await measure('rules.ms', async () => {
    await page.goto('./#/kalender/regeln');
    await slow(page.getByTestId('rule-item')).toHaveCount(30);
  });
  await measure('labels.100.ms', async () => {
    // Nr. 1 jeder Gruppe ist als verloren gebucht; die Etikettenseite bietet nur lebende an.
    const ids = plants
      .filter((plant) => plant.number !== 1)
      .slice(0, 100)
      .map((plant) => plant.id);
    await page.goto(`./#/etiketten?ids=${ids.join(',')}`);
    await slow(page.getByTestId('label-qr')).toHaveCount(100);
  });
  await measure('calendar.ms', async () => {
    await page.goto('./#/kalender');
    await slow(page.locator('#calendar-agenda')).toBeVisible();
    await slow(page.getByTestId('task').first()).toBeVisible();
  });
  await measure('search.ms', async () => {
    await page.goto('./#/suche');
    await page.getByTestId('global-search').fill('tomate');
    await slow(page.getByTestId('search-lots').locator('li').first()).toBeVisible();
  });
  // 0.5: Zeitleiste (1 000 Einträge und 3 600 Ereignisse, zuerst 50), weitere 50, Statistik und
  // Rückblick der laufenden Saison (600 Ernten, Fotos aus dem Tagebuch).
  await measure('journal.ms', async () => {
    await page.goto('./#/garten/tagebuch');
    await slow(page.getByTestId('journal-items').locator(':scope > li')).toHaveCount(50);
    await slow(page.getByTestId('journal-more')).toBeVisible();
  });
  await measure('journal.more.ms', async () => {
    await page.getByTestId('journal-more').click();
    await slow(page.getByTestId('journal-items').locator(':scope > li')).toHaveCount(100);
  });
  await measure('statistics.ms', async () => {
    await page.goto('./#/garten/statistik');
    await slow(page.getByTestId('stats-overview')).toBeVisible();
    await slow(page.getByTestId('stats-yield-plant')).toBeVisible();
  });
  const season = new Date().getFullYear();
  await measure('review.ms', async () => {
    await page.goto(`./#/garten/rueckblick?saison=${season}`);
    await slow(page.getByTestId('review-summary')).toBeVisible();
    await slow(page.getByTestId('review-photos').getByRole('img').first()).toBeVisible();
  });
  await page.goto('./#/einstellungen');
  await measure('backup.export.ms', async () => {
    const download = page.waitForEvent('download', { timeout: 300_000 });
    await page.getByTestId('export-backup').click();
    await download;
    await slow(page.getByTestId('export-done')).toBeVisible({ timeout: 300_000 });
  });
  const usage = await page.evaluate(async () => (await navigator.storage.estimate()).usage ?? 0);
  results['storage.usage.bytes'] = usage;

  await mkdir(outDir, { recursive: true });
  await writeFile(
    join(outDir, `perf-browser-${testInfo.project.name}.json`),
    JSON.stringify(results, null, 2),
  );
  console.log(testInfo.project.name, JSON.stringify(results, null, 2));
});
