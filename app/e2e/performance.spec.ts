import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from './fixtures';

// 0.2 Schritt 4: Leistung im echten Browser mit realistischen Datenmengen (500 Chargen,
// 5 000 Bewegungen, 200 Fotos). Läuft nur auf Anforderung: Die Sicherungsdatei erzeugt vorher
// der Messlauf in src/perf/performance.test.ts (SEEDLY_PERF=1, SEEDLY_PERF_OUT=<Ordner>):
//   SEEDLY_PERF_OUT=<Ordner> npx playwright test performance
// Im Projekt „mobile“ wird die CPU per DevTools vierfach gedrosselt (Näherung an ein
// Mittelklasse-Telefon). Die Zeiten enthalten den Aufwand von Playwright und sind Richtwerte.
const outDir = process.env.SEEDLY_PERF_OUT;
test.skip(!outDir, 'nur mit SEEDLY_PERF_OUT (Leistungsmessung)');
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 600_000 });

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
  await expect(page.getByTestId('import-backup')).toBeAttached();
  const preview = page.getByTestId('backup-preview');
  await measure('restore.check.ms', async () => {
    await page.getByTestId('import-backup').setInputFiles(join(outDir, 'perf.seedly'));
    await expect(preview).toContainText('Garten', { timeout: 300_000 });
  });
  await expect(preview).toContainText('200');
  await measure('restore.apply.ms', async () => {
    await preview.getByTestId('restore-backup').click();
    await expect(page.getByTestId('restore-done')).toBeVisible({ timeout: 300_000 });
  });

  await measure('start.overview.ms', async () => {
    await page.goto('./');
    await page.reload();
    await expect(page.getByTestId('overview')).toBeVisible();
    await expect(page.getByTestId('overview-recent')).toBeVisible();
  });
  await measure('inventory.list.ms', async () => {
    await page.goto('./#/bestand');
    await expect(page.getByTestId('lot')).toHaveCount(500);
  });
  await measure('inventory.filter.ms', async () => {
    await page.getByTestId('lot-search').fill('Sorte 49');
    await expect(page.getByTestId('lot')).not.toHaveCount(500);
    await expect(page.getByTestId('lot').first()).toContainText('Sorte 49');
  });
  await measure('lot.page.ms', async () => {
    await page.getByTestId('lot').first().getByRole('link').first().click();
    await expect(page.getByTestId('movement').first()).toBeVisible();
  });
  await measure('lot.photos.ms', async () => {
    await page.goto('./#/bestand');
    await page.getByTestId('lot-search').fill('Sorte 8');
    // „Sorte 8“ ist Charge 8 (Index 7) und trägt Fotos (Foto i gehört zu Charge 7·i mod 500).
    await page
      .getByTestId('lots')
      .getByRole('link', { name: /Sorte 8$/ })
      .click();
    await expect(page.getByTestId('photo').first().getByRole('img')).toBeVisible();
  });
  await measure('garden.list.ms', async () => {
    await page.goto('./#/garten');
    await expect(page.getByTestId('group')).toHaveCount(300);
  });
  await measure('group.page.ms', async () => {
    await page.getByTestId('group').first().getByRole('link').click();
    await expect(page.getByTestId('event')).toHaveCount(10);
  });
  await measure('calendar.ms', async () => {
    await page.goto('./#/kalender');
    await expect(page.locator('#calendar-agenda')).toBeVisible();
    await expect(page.getByTestId('task').first()).toBeVisible();
  });
  await measure('search.ms', async () => {
    await page.goto('./#/suche');
    await page.getByTestId('global-search').fill('tomate');
    await expect(page.getByTestId('search-lots').locator('li').first()).toBeVisible();
  });
  await page.goto('./#/einstellungen');
  await measure('backup.export.ms', async () => {
    const download = page.waitForEvent('download', { timeout: 300_000 });
    await page.getByTestId('export-backup').click();
    await download;
    await expect(page.getByTestId('export-done')).toBeVisible({ timeout: 300_000 });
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
