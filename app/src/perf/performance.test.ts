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
  gardenDate,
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
import { addEvent, startCultivation } from '../cultivation/actions';
import { summarizeGroups } from '../cultivation/lifecycle';
import { createArea } from '../garden/actions';
import { createTask } from '../tasks/actions';
import { agendaOf } from '../tasks/calendar';
import { addDays } from '../tasks/sequences';
import { FakeProvider } from '../sync/fakeProvider';
import { addPlants } from '../cultivation/plants';
import { createPlanEntry } from '../planning/actions';
import { seasonNeeds, type LotInfo } from '../planning/need';
import { createRule, type RuleInput } from '../rules/actions';
import { plantInfoOf } from '../rules/engine';
import { runRules } from '../rules/runner';
import { closeAll, createDevice, link, newDatabase, type VirtualDevice } from '../sync/testing';

// 0.2 Schritt 4: Leistungsmessung mit realistischen Datenmengen (Plan: 500 Chargen, 5 000
// Bewegungen, 200 Fotos); 0.3 Schritt 4 ergänzt 300 Anbaugruppen, 3 000 Ereignisse, 1 000 Aufgaben;
// 0.4 Schritt 5 ergänzt 200 Planeinträge, 500 Einzelpflanzen (50 Gruppen zu je 10), 30 Regeln. Läuft nur auf Anforderung (SEEDLY_PERF=1), nicht in CI: Die Werte
// hängen vom Rechner ab und sind kein Bestehenskriterium, nur Beleg für RESULTS-0.2.md.
// Hinweis: IndexedDB ist hier fake-indexeddb (in Node, deutlich langsamer als im Browser); die
// Zeiten der Datenbankzugriffe sind deshalb nur Obergrenzen. Rechenlogik läuft unverändert.
// Mit SEEDLY_PERF_OUT=<Ordner> werden Messwerte (JSON) und die Sicherungsdatei für die
// Browsermessung (e2e/performance.spec.ts) geschrieben.

const enabled = process.env.SEEDLY_PERF === '1';
const outDir = process.env.SEEDLY_PERF_OUT;

const counts = {
  locations: 30,
  lots: 500,
  movementsPerLot: 10,
  photos: 200,
  photoBytes: 400_000,
  areas: 20,
  groups: 300,
  eventsPerGroup: 10,
  tasks: 1000,
  planEntries: 200,
  plantGroups: 50,
  plantsPerGroup: 10,
  rules: 30,
};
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
          await addPhoto(
            repo,
            ws,
            { kind: 'lot', id: lot.id },
            {
              name: `foto-${i + 1}.png`,
              mimeType: 'image/png',
              data: photoBytes(i),
            },
          );
        }
        return created;
      });
      // 0.3: Flächen, Anbaugruppen (ein Drittel aus Stück-Chargen gesät, bucht ab), Ereignisse,
      // Aufgaben rund um den Stichtag.
      const sownFromLots = await measure('seed.garden.ms', async () => {
        const lots = await db.lots.where('workspaceId').equals(ws).toArray();
        const pieceLots = lots.filter((lot) => lot.unit === 'piece');
        const areas: string[] = [];
        for (let i = 0; i < counts.areas; i++) {
          const parentId = i < 4 ? null : (areas[i % 4] ?? null);
          const kind = i < 4 ? 'garden' : 'bed';
          areas.push((await createArea(repo, ws, { name: `Fläche ${i + 1}`, parentId, kind })).id);
        }
        let booked = 0;
        const others = [
          'water',
          'fertilize',
          'note',
          'prune',
          'water',
          'fertilize',
          'water',
        ] as const;
        for (let g = 0; g < counts.groups; g++) {
          const lot = g % 3 === 0 ? pieceLots[g % pieceLots.length] : undefined;
          if (lot) booked += 1;
          const group = await startCultivation(repo, ws, {
            plantRef: lot ? null : (plantRefs[g % plantRefs.length] ?? null),
            label: lot ? null : `Satz ${g + 1}`,
            areaId: areas[g % areas.length] ?? null,
            start: g % 2 === 0 ? 'sow-indoor' : 'sow-direct',
            occurredOn: '2026-03-01',
            count: 2,
            approximate: false,
            lotId: lot?.id ?? null,
            lotAmount: null,
            note: null,
          });
          await addEvent(repo, ws, group.id, {
            kind: 'germination',
            occurredOn: '2026-03-10',
            count: 2,
          });
          for (let e = 2; e < counts.eventsPerGroup; e++) {
            await addEvent(repo, ws, group.id, {
              kind: others[e % others.length] ?? 'water',
              occurredOn: addDays('2026-03-10', e * 7),
            });
          }
          for (let t = 0; t < counts.tasks / counts.groups && g * 4 + t < counts.tasks; t++) {
            await createTask(repo, ws, {
              title: null,
              kind: (['water', 'fertilize', 'harvest', 'prune'] as const)[t] ?? 'water',
              groupId: group.id,
              areaId: null,
              due: addDays(day, ((g + t * 37) % 60) - 20),
            });
          }
        }
        return booked;
      });
      expect(await db.cultivationEvents.count()).toBe(counts.groups * counts.eventsPerGroup);
      expect(await db.tasks.count()).toBe(counts.tasks);
      results['garden.sownFromLots'] = sownFromLots;
      expect(await db.movements.count()).toBe(counts.lots * counts.movementsPerLot + sownFromLots);
      expect(await db.attachments.count()).toBe(counts.photos);

      // 0.4: Planeinträge der laufenden Saison (die Planungsseite zeigt sie), Einzelpflanzen mit
      // eigenen Ereignissen, 30 Regeln (20 einmalig, 10 wiederholt) und ihr erster Lauf.
      const season = Number(new Date().toISOString().slice(0, 4));
      const library = resolveLibrary({ system, overrides: [], plants: [], locale: 'de' });
      await measure('seed.v04.ms', async () => {
        const lots = (await db.lots.where('workspaceId').equals(ws).toArray()).filter(
          (lot) => lot.plantRef !== null,
        );
        const areas = await db.gardenAreas.where('workspaceId').equals(ws).toArray();
        const methods = ['sow-indoor', 'sow-direct', 'plant-out'] as const;
        for (let i = 0; i < counts.planEntries; i++) {
          const lot = i % 2 === 0 ? lots[i % lots.length] : undefined;
          const plantRef = lot?.plantRef ?? plantRefs[i % plantRefs.length] ?? '';
          await createPlanEntry(
            repo,
            ws,
            {
              season,
              plantRef,
              label: i % 4 === 1 ? `Plan ${i + 1}` : null,
              targetCount: 5 + (i % 20),
              method: methods[i % methods.length] ?? 'sow-indoor',
              plannedOn: addDays(`${season}-02-15`, (i * 3) % 120),
              areaId: areas[i % areas.length]?.id ?? null,
              lotId: lot?.id ?? null,
              establishmentPercent: null,
              reservePercent: null,
              note: null,
            },
            `Plan ${i + 1}`,
          );
        }
        const groups = await db.cultivationGroups.where('workspaceId').equals(ws).toArray();
        for (let g = 0; g < counts.plantGroups; g++) {
          const group = groups[g * 5];
          if (!group) throw new Error('Gruppe fehlt');
          const plants = await addPlants(repo, ws, group.id, counts.plantsPerGroup);
          const ids = plants.map((plant) => plant.id);
          await addEvent(repo, ws, group.id, {
            kind: 'loss',
            occurredOn: '2026-05-01',
            plantIds: ids.slice(0, 1),
          });
          await addEvent(repo, ws, group.id, {
            kind: 'water',
            occurredOn: '2026-05-02',
            plantIds: ids.slice(1, 4),
          });
        }
        const triggers = ['sow-indoor', 'sow-direct', 'germination', 'plant-out', 'prune'] as const;
        const kinds = ['fertilize', 'prune', 'water', 'harvest'] as const;
        for (let r = 0; r < counts.rules; r++) {
          const repeat = r >= 20;
          const rule: RuleInput = {
            name: `Regel ${r + 1}`,
            enabled: true,
            trigger: triggers[r % triggers.length] ?? 'germination',
            scope: r % 3 === 0 ? 'all' : 'plant',
            scopeRef: r % 3 === 0 ? null : (plantRefs[r % plantRefs.length] ?? null),
            taskKind: repeat ? 'water' : (kinds[r % kinds.length] ?? 'fertilize'),
            title: null,
            mode: repeat ? 'repeat' : 'once',
            offsetDays: 7 + r,
            windowDays: repeat ? null : 14,
            everyDays: repeat ? 7 : null,
            untilKind: repeat ? 'harvest' : null,
          };
          await createRule(repo, ws, rule);
        }
      });
      const info = (ref: string | null) => plantInfoOf(library, ref);
      // Mit dem echten Datum: Die Browsermessung startet dann ohne Nachtrag. Mit
      // SEEDLY_PERF_RULE_DAY=<früherer Tag> muss der Browser beim Start nachtragen (eigene Messung).
      const ruleDay = process.env.SEEDLY_PERF_RULE_DAY ?? gardenDate();
      const firstRun = await measure('rules.run.ms', () => runRules(repo, ws, ruleDay, info));
      results['rules.created'] = firstRun.created;
      results['rules.ended'] = firstRun.ended;
      expect(
        (await measure('rules.idle.ms', () => runRules(repo, ws, ruleDay, info))).created,
      ).toBe(0);
      expect(await db.individualPlants.count()).toBe(counts.plantGroups * counts.plantsPerGroup);
      results['tasks.total'] = await db.tasks.count();
      results['outbox.entries'] = await db.outbox.count();

      // Was useInventory beim Öffnen des Bestands lädt und berechnet.
      const loaded = await measure('inventory.load.ms', async () => ({
        locations: await db.storageLocations.where('workspaceId').equals(ws).toArray(),
        lots: await db.lots.where('workspaceId').equals(ws).toArray(),
        movements: await db.movements.where('workspaceId').equals(ws).toArray(),
        rules: await db.stockRules.where('workspaceId').equals(ws).toArray(),
      }));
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

      // Was useCultivation (Anbau, Kalender, Übersicht „Heute“) lädt und berechnet.
      const cultivation = await measure('garden.load.ms', async () => ({
        groups: await db.cultivationGroups.where('workspaceId').equals(ws).toArray(),
        events: await db.cultivationEvents.where('workspaceId').equals(ws).toArray(),
        tasks: await db.tasks.where('workspaceId').equals(ws).toArray(),
        plants: await db.individualPlants.where('workspaceId').equals(ws).toArray(),
        plans: await db.planEntries.where('workspaceId').equals(ws).toArray(),
      }));
      const agenda = await measure('garden.compute.ms', () => {
        const summaries = summarizeGroups(
          cultivation.groups,
          cultivation.events,
          cultivation.plants,
        );
        expect(summaries.size).toBe(counts.groups);
        return agendaOf(
          cultivation.tasks.filter((task) => task.status === 'planned'),
          day,
          addDays(day, 14),
        );
      });
      results['garden.agenda.due'] = agenda.overdue.length + agenda.today.length;
      const needs = await measure('planning.compute.ms', () => {
        const infos: LotInfo[] = views.lots.map(({ lot, stock }) => ({
          id: lot.id,
          plantRef: lot.plantRef,
          unit: lot.unit,
          quantity: stock.quantity,
          approximate: stock.approximate,
          testPercent: null,
          sowingPercent: null,
          deleted: false,
        }));
        return seasonNeeds(
          cultivation.plans.filter((entry) => entry.season === season),
          infos,
        );
      });
      results['planning.plants'] = needs.length;

      // Sicherung mit allen Fotos: Export, vollständige Prüfung beim Einlesen.
      const exported = await measure('backup.export.ms', () =>
        exportBackup(db, { appVersion: '0.4.0-perf' }),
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
          appVersion: '0.4.0-perf',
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
      expect(await b.db.movements.count()).toBe(
        counts.lots * counts.movementsPerLot + sownFromLots,
      );
      expect(await b.db.tasks.count()).toBe(await db.tasks.count());
      expect(await b.db.individualPlants.count()).toBe(counts.plantGroups * counts.plantsPerGroup);
      // Ohne Snapshot: Beitritt über alle Operationen (Fall „Snapshot fehlt oder ungültig“).
      const c = createDevice({ name: 'perf-c', provider, workspaceId: ws });
      devices.push(c);
      await link(c.db, ws);
      expect((await measure('sync.joinWithoutSnapshot.ms', () => c.engine.sync())).status).toBe(
        'ok',
      );
      expect(await c.db.movements.count()).toBe(
        counts.lots * counts.movementsPerLot + sownFromLots,
      );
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
