import jsQR from 'jsqr';
import { afterEach, describe, expect, it } from 'vitest';
import type { SeedlyDatabase } from '../data/db';
import { startCultivation } from '../cultivation/actions';
import { addPlants } from '../cultivation/plants';
import { createLocation, createLot } from '../inventory/actions';
import type { ResolvedLibrary, ResolvedPlant } from '../library/resolve';
import { newDatabase, TestRepository } from '../sync/testing';
import { namesOf } from './content';
import {
  labelTemplates,
  paginate,
  perSheet,
  qrLink,
  sheet,
  sheetMargins,
  templateIds,
} from './model';
import { parseLabelPreferences, defaultLabelPreferences } from './preferences';
import { loadQr, qrMatrix, type QrMatrix } from './qr';
import { resolveTarget } from './resolve';

// 0.4 Schritt 4: Etiketten (E4/E5) – QR-Inhalt nur Link mit ID und lesbar, Vorlagen passen auf A4,
// Weiterleitung von `#/q/<ID>` für jede Art, unbekannte ID, anderer Arbeitsbereich.

const databases: SeedlyDatabase[] = [];
afterEach(async () => {
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

/** Matrix als Graustufenbild (4 Pixel je Modul, 4 Module Ruhezone) und mit jsQR lesen. */
function decode(matrix: QrMatrix): string | null {
  const scale = 4;
  const quiet = 4;
  const size = (matrix.length + quiet * 2) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  matrix.forEach((line, row) =>
    line.forEach((dark, col) => {
      if (!dark) return;
      for (let y = 0; y < scale; y += 1) {
        for (let x = 0; x < scale; x += 1) {
          const offset = (((row + quiet) * scale + y) * size + (col + quiet) * scale + x) * 4;
          pixels.fill(0, offset, offset + 3);
        }
      }
    }),
  );
  return jsQR(pixels, size, size)?.data ?? null;
}

const id = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

describe('QR-Inhalt', () => {
  it('nur die Adresse der App mit der ID, ohne Suchparameter und alten Hash', () => {
    expect(qrLink('https://example.org/Seedly/', id)).toBe(`https://example.org/Seedly/#/q/${id}`);
    expect(qrLink('https://example.org/Seedly/?x=1#/etiketten?ids=a,b', id)).toBe(
      `https://example.org/Seedly/#/q/${id}`,
    );
  });

  it('der erzeugte Code ist mit einem Decoder lesbar', async () => {
    const factory = await loadQr();
    const link = qrLink('https://user.github.io/Seedly/', id);
    const matrix = qrMatrix(factory, link);
    expect(matrix.length).toBeLessThanOrEqual(41); // höchstens Version 6
    expect(decode(matrix)).toBe(link);
  });
});

describe('Vorlagen', () => {
  it('jede Vorlage passt auf einen A4-Bogen, QR-Code passt ins Etikett', () => {
    for (const templateId of templateIds) {
      const template = labelTemplates[templateId];
      const margins = sheetMargins(template);
      expect(margins.top).toBeGreaterThanOrEqual(0);
      expect(margins.left).toBeGreaterThanOrEqual(0);
      expect(template.columns * template.width).toBeLessThanOrEqual(sheet.width);
      expect(template.rows * template.height).toBeLessThanOrEqual(sheet.height);
      expect(template.qr).toBeLessThanOrEqual(template.height - 2);
    }
    expect(perSheet(labelTemplates['sheet-3x8'])).toBe(24);
  });

  it('teilt auf Bögen auf', () => {
    const items = Array.from({ length: 30 }, (_, index) => index);
    const pages = paginate(items, labelTemplates['sheet-3x8']);
    expect(pages.map((page) => page.length)).toEqual([24, 6]);
    expect(paginate([], labelTemplates.pot)).toEqual([]);
  });

  it('gemerkte Einstellungen: Unbekanntes entfällt, Fehler ergeben Vorgaben', () => {
    expect(parseLabelPreferences(null)).toEqual(defaultLabelPreferences);
    expect(parseLabelPreferences('{kaputt')).toEqual(defaultLabelPreferences);
    expect(
      parseLabelPreferences(JSON.stringify({ template: 'pot', fields: ['qr', 'neu', 'name'] })),
    ).toEqual({ template: 'pot', fields: ['name', 'qr'] });
    expect(parseLabelPreferences(JSON.stringify({ template: 'riesig' })).template).toBe(
      defaultLabelPreferences.template,
    );
  });

  it('Name und Sorte: Sorte unter ihrer Art, eigene Bezeichnung ergänzt', () => {
    const plant = (ref: string, name: string, parentRef: string | null) =>
      ({ ref, parentRef, values: { name } }) as unknown as ResolvedPlant;
    const library = {
      byRef: new Map([
        ['system:tomato', plant('system:tomato', 'Tomate', null)],
        ['own', plant('own', 'Ochsenherz', 'system:tomato')],
      ]),
    } as unknown as ResolvedLibrary;
    expect(namesOf(library, 'own', null)).toEqual({ name: 'Tomate', variety: 'Ochsenherz' });
    expect(namesOf(library, 'own', 'Beet 2')).toEqual({
      name: 'Tomate',
      variety: 'Ochsenherz – Beet 2',
    });
    expect(namesOf(library, 'system:tomato', null)).toEqual({ name: 'Tomate', variety: null });
    expect(namesOf(library, null, 'Dahlien')).toEqual({ name: 'Dahlien', variety: null });
  });
});

describe('Weiterleitung #/q/<ID>', () => {
  it('findet Anbaugruppe, Einzelpflanze, Charge und Lagerort; unbekannt ergibt null', async () => {
    const db = newDatabase('labels-resolve');
    databases.push(db);
    const repo = new TestRepository(db);
    const ws = (await repo.createWorkspace('Garten')).id;
    const other = (await repo.createWorkspace('Balkon')).id;
    const group = await startCultivation(repo, ws, {
      plantRef: 'system:tomato',
      label: null,
      areaId: null,
      start: 'planned',
      occurredOn: '2026-03-01',
      count: null,
      approximate: false,
      lotId: null,
      lotAmount: null,
      note: null,
    });
    const [plant] = await addPlants(repo, ws, group.id, 1);
    const lot = await createLot(repo, ws, {
      plantRef: 'system:bean',
      materialType: 'seed',
      unit: 'piece',
    });
    const location = await createLocation(repo, other, { name: 'Keller', parentId: null });

    expect(await resolveTarget(db, group.id)).toEqual({
      kind: 'group',
      workspaceId: ws,
      href: `#/garten/anbau/${group.id}`,
      deleted: false,
    });
    expect(await resolveTarget(db, plant?.id ?? '')).toMatchObject({
      kind: 'plant',
      href: `#/garten/pflanze/${plant?.id}`,
    });
    expect(await resolveTarget(db, lot.id)).toMatchObject({
      kind: 'lot',
      href: `#/bestand/charge/${lot.id}`,
    });
    // Lagerort in einem anderen Arbeitsbereich auf diesem Gerät: dessen ID wird genannt.
    expect(await resolveTarget(db, location.id)).toEqual({
      kind: 'location',
      workspaceId: other,
      href: `#/bestand?ort=${location.id}`,
      deleted: false,
    });
    expect(await resolveTarget(db, id)).toBeNull();
  });
});
