import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import jsQR from 'jsqr';
import { expect, test } from './fixtures';

// 0.4 Schritt 4: Etiketten offline – von der Gruppe aus (Gruppe und Einzelpflanzen vorgewählt),
// Druckansicht in Millimetern ohne Überläufe, Seitenumbrüche und nur Bögen im Druck, QR-Code
// mit einem Decoder lesbar, `#/q/<ID>` führt zur Gruppe, unbekannte ID „nicht vorhanden“,
// gewählte Vorlage bleibt nach dem Neuladen.
test.use({ locale: 'de-DE' });
test.describe.configure({ timeout: 150_000 });

const pxPerMm = 96 / 25.4;

async function goOffline(page: Page, context: BrowserContext) {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  await expect(page.getByTestId('home-workspace')).toBeVisible();
  await context.setOffline(true);
}

async function noAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
}

/** Zeichnet das erste QR-SVG auf eine Leinwand und liefert die Pixel (RGBA). */
async function qrPixels(page: Page, size: number): Promise<number[]> {
  return page.evaluate(async (edge) => {
    const svg = document.querySelector('[data-testid="label-qr"]');
    if (!svg) throw new Error('kein QR-Code');
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.setAttribute('width', String(edge));
    copy.setAttribute('height', String(edge));
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(copy.outerHTML)}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = edge;
    canvas.height = edge;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('kein 2D-Kontext');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, edge, edge);
    context.drawImage(image, 0, 0, edge, edge);
    return Array.from(context.getImageData(0, 0, edge, edge).data);
  }, size);
}

test('Etiketten offline: Druckansicht, QR-Code lesbar, Weiterleitung', async ({
  page,
  context,
  baseURL,
}) => {
  await goOffline(page, context);

  // Tomaten aus einer Charge, 2 Pflanzen einzeln geführt
  await page.goto('./#/bestand');
  const create = page.getByTestId('lot-create');
  await create.getByTestId('lot-plant').selectOption({ label: 'Tomate' });
  await create.getByLabel('Anfangsbestand (optional)').fill('10');
  await create.getByRole('button', { name: 'Charge anlegen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await page.getByRole('link', { name: 'Aus dieser Charge aussäen' }).click();
  const start = page.getByTestId('group-start');
  await start.getByLabel('Anzahl (Samen/Pflanzen)').fill('2');
  await start.getByLabel('Datum').fill('2026-03-01');
  await start.getByRole('button', { name: 'Anbau anlegen' }).click();
  await page.getByRole('link', { name: '„Tomate“ öffnen' }).click();
  await expect(page.locator('main h1')).toHaveText('Tomate');
  const groupId = /anbau\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
  expect(groupId).not.toBe('');
  await page.getByTestId('plants-add').getByRole('button', { name: 'Einzeln führen' }).click();
  await expect(page.getByTestId('plant')).toHaveCount(2);

  // Von der Gruppe aus: Gruppe und beide Pflanzen sind vorgewählt
  await page.getByRole('link', { name: 'Etikett drucken' }).click();
  await expect(page.locator('main h1')).toHaveText('Etiketten');
  await expect(page.getByTestId('labels-summary')).toHaveText('3 Etiketten auf 1 Bögen.');
  await expect(page.getByLabel('Etikettenbogen 70 × 37 mm (3 × 8, 24 je A4-Bogen)')).toBeChecked();
  const labels = page.getByTestId('label');
  await expect(labels).toHaveCount(3);
  await expect(labels.first()).toContainText('Tomate');
  await expect(labels.first()).toContainText('01.03.2026');
  await expect(labels.nth(1)).toContainText('Tomate · Nr. 1');
  await expect(page.getByTestId('label-qr')).toHaveCount(3);

  // Maße in Millimetern, keine Überläufe
  const box = await labels.first().boundingBox();
  expect(box?.width).toBeCloseTo(70 * pxPerMm, 0);
  expect(box?.height).toBeCloseTo(37 * pxPerMm, 0);
  const sheet = await page.getByTestId('label-sheet').first().boundingBox();
  expect(sheet?.width).toBeCloseTo(210 * pxPerMm, 0);
  expect(sheet?.height).toBeCloseTo(297 * pxPerMm, 0);
  const overflowing = await labels.evaluateAll(
    (elements) =>
      elements.filter(
        (element) =>
          element.scrollWidth > element.clientWidth + 1 ||
          element.scrollHeight > element.clientHeight + 1,
      ).length,
  );
  expect(overflowing).toBe(0);
  await noAxeViolations(page);

  // QR-Code: mit jsQR gelesen, nur die Adresse mit der ID
  const edge = 400;
  const decoded = jsQR(new Uint8ClampedArray(await qrPixels(page, edge)), edge, edge);
  expect(decoded?.data).toBe(`${baseURL}#/q/${groupId}`);

  // Druck: nur die Bögen, jeder Bogen auf eigener Seite
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.app-header')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Drucken' })).toBeHidden();
  await expect(labels.first()).toBeVisible();
  const breaks = await page
    .getByTestId('label-sheet')
    .evaluateAll((elements) => elements.map((element) => getComputedStyle(element).breakAfter));
  expect(breaks).toEqual(['auto']);
  await page.emulateMedia({ media: 'screen' });

  // Andere Vorlage: Maße folgen; eine Angabe abwählen
  await page.getByLabel('Topfetikett 50 × 30 mm (36 je A4-Bogen)').check();
  await expect
    .poll(async () => (await labels.first().boundingBox())?.width)
    .toBeCloseTo(50 * pxPerMm, 0);
  await page.getByLabel('Sorte', { exact: true }).uncheck();
  // Vorlage und Angaben bleiben nach dem Neuladen (Geräteeinstellung)
  await page.reload();
  await expect(page.getByLabel('Topfetikett 50 × 30 mm (36 je A4-Bogen)')).toBeChecked();
  await expect(page.getByLabel('Sorte', { exact: true })).not.toBeChecked();
  await expect(labels).toHaveCount(3);

  // QR-Adresse führt zur Gruppe; unbekannte ID
  await page.goto(`./#/q/${groupId}`);
  await expect(page).toHaveURL(new RegExp(`#/garten/anbau/${groupId}$`));
  await expect(page.locator('main h1')).toHaveText('Tomate');
  await page.goto('./#/q/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b');
  await expect(page.locator('main h1')).toHaveText('Auf diesem Gerät nicht vorhanden');
  await noAxeViolations(page);
});
