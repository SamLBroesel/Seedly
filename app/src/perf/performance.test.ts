import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { exportBackup, readBackup } from '../data/backupFile';
import { createSnapshot } from '../data/backup';
import { currentDatabaseVersion, type SeedlyDatabase } from '../data/db';
import { Repository } from '../data/repository';
import {
  addShoppingItem,
  bookMovement,
  createGerminationTest,
  createLocation,
  createLot,
  setStockRule,
} from '../inventory/actions';
import type { Unit } from '../inventory/model';
import { globalSearch } from '../inventory/search';
import { buildLocationTree, computeStock, effectiveLocation } from '../inventory/stock';
import { findShortages } from '../inventory/supply';
import { resolveLibrary } from '../library/resolve';
import { systemRef } from '../library/resolve';
import { loadSystemLibrary } from '../library/system';
import { addPhoto } from '../photos/actions';
import { FakeProvider } from '../sync/fakeProvider';
import { closeAll, createDevice, link, newDatabase, type VirtualDevice } from '../sync/testing';

// 0.2 Schritt 4: Leistungsmessung mit realistischen Datenmengen (Plan: 500 Chargen, 5 000
// Bewegungen, 200 Fotos). Läuft nur auf Anforderung (SEEDLY_PERF=1), nicht in CI: Die Werte
// hängen vom Rechner ab und sind kein Bestehenskriterium, nur Beleg für RESULTS-0.2.md.
// Hinweis: IndexedDB ist hier fake-indexeddb (in Node, deutlich langsamer als im Browser); die
// Zeiten der Datenbankzugriffe sind deshalb nur Obergrenzen. Rechenlogik läuft unverändert.
// Mit SEEDLY_PERF_OUT=<Ordner> werden Messwerte (JSON) und die Sicherungsdatei für die
// Browsermessung (e2e/performance.spec.ts) geschrieben.

const enabled = process.env.SEEDLY_PERF === '1';
const outDir = process.env.SEEDLY_PERF_OUT;

const counts = { locations: 30, lots: 500, movementsPerLot: 10, photos: 200, photoBytes: 400_000 };
const day = '2026-12-08';

// Kleinstes gültiges PNG; dahinter eindeutige Füllbytes, damit jedes Foto realistisch groß ist
// und einen eigenen Hash hat (Decoder ignorieren Daten nach dem Bildende).
const png = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
);

function photoBytes(index: number): ArrayBuffer {
  const data = new Uint8Array(counts.photoBytes);
  data.set(png, 0);
  let seed = index + 1;
  for (let i = png.length; i < data.length; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    data[i] = seed >>> 24;
  }
  return data.buffer;
}

const results: Record<string, number | string> = {};
async function measure<T>(name: string, run: () => Promise<T> | T): Promise<T> {
  const start = performance.now();
  const value = await run();
  results[name] = Math.round(performance.now() - start);
  return value;
}

describe.skipIf(!enabled)('Leistung mit realistischen Datenmengen', () => {
  const databases: SeedlyDatabase[] = [];
  const devices: VirtualDevice[] = [];
  afterAll(async () => {
    await closeAll(devices);
    for (const db of databases) {
      db.close();
      await db.delete();
    }
    console.log(JSON.stringify(results, null, 2));
    if (outDir) {
      await mkdir(outDir, { recursive: true });
      await writeFile(join(outDir, 'perf-unit.json'), JSON.stringify(results, null, 2));
    }
  });

  it(
    'Datenbestand anlegen, rechnen, sichern, Snapshot-Beitritt',
    { timeout: 1_800_000 },
    async () => {
      const db = newDatabase('perf');
      databases.push(db);
      let clock = Date.UTC(2026, 0, 1);
      const repo = new Repository(db, { now: () => (clock += 1000) });
      const system = await loadSystemLibrary();
      const plantRefs = system.plants.map((plant) => systemRef(plant.key));
      const garden = await repo.createWorkspace('Garten');
      const ws = garden.id;

      await measure('seed.ms', async () => {
        const locations: string[] = [];
        for (let i = 0; i < counts.locations; i++) {
          const parentId = i < 6 ? null : (locations[i % 6] ?? null);
          locations.push((await createLocation(repo, ws, { name: `Ort ${i + 1}`, parentId })).id);
        }
        const units: Unit[] = ['piece', 'packet', 'gram'];
        const created = [];
        for (let i = 0; i < counts.lots; i++) {
          const unit = units[i % units.length] ?? 'piece';
          const lot = await createLot(
            repo,
            ws,
            {
              plantRef: i % 10 < 7 ? (plantRefs[i % plantRefs.length] ?? null) : null,
              label: i % 10 < 4 ? null : `Sorte ${i + 1}`,
              materialType: 'seed',
              unit,
              locationId: locations[i % locations.length] ?? null,
              supplier: i % 3 === 0 ? 'Saatgut Nord' : null,
              purchaseYear: 2020 + (i % 6),
            },
            { amount: 100, approximate: false, occurredOn: day },
          );
          for (let m = 1; m < counts.movementsPerLot; m++) {
            await bookMovement(repo, ws, lot.id, {
              kind: m % 4 === 0 ? 'in' : 'out',
              amount: m % 4 === 0 ? 5 : 3,
              approximate: m % 7 === 0,
              occurredOn: day,
            });
          }
          if (i % 5 === 0) {
            await createGerminationTest(repo, ws, lot.id, {
              startedOn: day,
              tested: 20,
              germinated: 15,
              days: 10,
              conditions: null,
            });
          }
          created.push(lot);
        }
        for (let i = 0; i < 60; i++) {
          await setStockRule(
            repo,
            ws,
            { plantRef: plantRefs[i % plantRefs.length] ?? '' },
            'piece',
            50,
          );
        }
        for (let i = 0; i < 40; i++) {
          await addShoppingItem(repo, ws, { title: `Einkauf ${i + 1}` });
        }
        for (let i = 0; i < counts.photos; i++) {
          const lot = created[(i * 7) % created.length];
          if (!lot) throw new Error('Charge fehlt');
          await addPhoto(repo, ws, lot.id, {
            name: `foto-${i + 1}.png`,
            mimeType: 'image/png',
            data: photoBytes(i),
          });
        }
        return created;
      });
      expect(await db.movements.count()).toBe(counts.lots * counts.movementsPerLot);
      expect(await db.attachments.count()).toBe(counts.photos);
      results['outbox.entries'] = await db.outbox.count();

      // Was useInventory beim Öffnen des Bestands lädt und berechnet.
      const loaded = await measure('inventory.load.ms', async () => ({
        locations: await db.storageLocations.where('workspaceId').equals(ws).toArray(),
        lots: await db.lots.where('workspaceId').equals(ws).toArray(),
        movements: await db.movements.where('workspaceId').equals(ws).toArray(),
        rules: await db.stockRules.where('workspaceId').equals(ws).toArray(),
      }));
      const library = resolveLibrary({ system, overrides: [], plants: [], locale: 'de' });
      const views = await measure('inventory.compute.ms', () => {
        const tree = buildLocationTree(loaded.locations, 'de');
        const all = new Map(loaded.locations.map((location) => [location.id, location]));
        const byLot = new Map<string, typeof loaded.movements>();
        for (const movement of loaded.movements) {
          const list = byLot.get(movement.lotId) ?? [];
          list.push(movement);
          byLot.set(movement.lotId, list);
        }
        findShortages(loaded.rules, loaded.lots, loaded.movements);
        return {
          tree,
          lots: loaded.lots.map((lot) => ({
            lot,
            name: lot.label ?? library.byRef.get(lot.plantRef ?? '')?.values.name ?? '?',
            stock: computeStock(lot, byLot.get(lot.id) ?? []),
            location: effectiveLocation(lot.locationId, all, tree),
          })),
        };
      });
      expect(views.lots).toHaveLength(counts.lots);
      await measure('search.ms', () =>
        globalSearch({ library, lots: views.lots, tree: views.tree }, 'tomate nord'),
      );

      // Sicherung mit allen Fotos: Export, vollständige Prüfung beim Einlesen.
      const exported = await measure('backup.export.ms', () =>
        exportBackup(db, { appVersion: '0.2.0-perf' }),
      );
      results['backup.bytes'] = exported.blob.size;
      const bytes = await exported.blob.arrayBuffer();
      await measure('backup.read.ms', () => readBackup(exported.blob, repo.entities));
      if (outDir) {
        await mkdir(outDir, { recursive: true });
        await writeFile(join(outDir, 'perf.seedly'), new Uint8Array(bytes));
      }

      // Lokale Sicherung vor einer Migration: kopiert alle Tabellen (ab v5 auch Fotoinhalte).
      const snapshot = await measure('migrationSnapshot.ms', () =>
        createSnapshot({
          databaseName: db.name,
          toVersion: currentDatabaseVersion + 10,
          appVersion: '0.2.0-perf',
          options: { indexedDB, IDBKeyRange },
          reason: 'before-migration',
        }),
      );
      results['migrationSnapshot.rows'] = snapshot.rowCount;

      // Abgleich: erster Upload aller Operationen, Snapshot, Beitritt weiterer Geräte.
      const provider = new FakeProvider();
      const a = createDevice({ name: 'perf-a', provider, workspaceId: ws, db });
      await link(db, ws);
      const first = await measure('sync.initialUpload.ms', () => a.engine.sync());
      expect(first.status).toBe('ok');
      expect(await db.outbox.where('status').equals('pending').count()).toBe(0);
      expect(await measure('sync.writeSnapshot.ms', () => a.engine.writeSnapshot())).toBe(
        'written',
      );
      results['sync.packs'] = provider.calls.filter(
        (call) => call.method === 'createIfAbsent',
      ).length;
      const b = createDevice({ name: 'perf-b', provider, workspaceId: ws });
      devices.push(b);
      await link(b.db, ws);
      expect(
        await measure('sync.joinFromSnapshot.ms', () => b.engine.bootstrapFromSnapshot()),
      ).toBe('loaded');
      expect((await measure('sync.joinCatchUp.ms', () => b.engine.sync())).status).toBe('ok');
      expect(await b.db.movements.count()).toBe(counts.lots * counts.movementsPerLot);
      // Ohne Snapshot: Beitritt über alle Operationen (Fall „Snapshot fehlt oder ungültig“).
      const c = createDevice({ name: 'perf-c', provider, workspaceId: ws });
      devices.push(c);
      await link(c.db, ws);
      expect((await measure('sync.joinWithoutSnapshot.ms', () => c.engine.sync())).status).toBe(
        'ok',
      );
      expect(await c.db.movements.count()).toBe(counts.lots * counts.movementsPerLot);
      // Unveränderter zweiter Lauf: Kosten eines Abgleichs ohne neue Daten.
      expect((await measure('sync.idle.ms', () => a.engine.sync())).status).toBe('ok');
      const up = await measure('sync.photoUpload.ms', () => a.engine.transferAttachments());
      results['sync.photoUpload.result'] = JSON.stringify(up);
      const down = await measure('sync.photoDownload.ms', () => b.engine.transferAttachments());
      results['sync.photoDownload.result'] = JSON.stringify(down);
      expect(await b.db.blobs.count()).toBe(counts.photos);
    },
  );
});
