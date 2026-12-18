import { afterEach, describe, expect, it } from 'vitest';
import type { CultivationEvent, CultivationGroup, IndividualPlant } from '../cultivation/model';
import type { SeedlyDatabase } from '../data/db';
import { DomainError } from '../data/repository';
import { createLot, updateLot } from '../inventory/actions';
import type { GerminationTest, Lot } from '../inventory/model';
import type { PlanEntry } from '../planning/model';
import { needOf, rateOf } from '../planning/need';
import { newDatabase, TestRepository } from '../sync/testing';
import type { Task } from '../tasks/model';
import { csvSeparator, statsCsv } from './csv';
import { noAreaKey, seasonStats, seasonsWithData, type StatsInput } from './season';

// 0.5 Schritt 3: Kennzahlen einer Saison (E4/E7/E8), Grenzfälle, CSV; Hersteller-Keimquote (E9).

let counter = 0;
const id = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
const ws = id();
const base = { workspaceId: ws, createdAt: 1, updatedAt: 1, deletedAt: null };

function groupOf(fields: Partial<CultivationGroup> = {}): CultivationGroup {
  return {
    id: id(),
    plantRef: 'system:tomato',
    label: null,
    areaId: null,
    originLotId: null,
    parentGroupId: null,
    note: null,
    ...base,
    ...fields,
  };
}

function eventOf(
  group: CultivationGroup,
  kind: CultivationEvent['kind'],
  occurredOn: string,
  fields: Partial<CultivationEvent> = {},
): CultivationEvent {
  return {
    id: id(),
    groupId: group.id,
    kind,
    occurredOn,
    count: null,
    approximate: false,
    amount: null,
    unit: null,
    areaId: null,
    lotId: null,
    targetGroupId: null,
    note: null,
    ...base,
    createdAt: ++counter,
    ...fields,
  };
}

function lotOf(fields: Partial<Lot> = {}): Lot {
  return {
    id: id(),
    plantRef: 'system:tomato',
    label: null,
    materialType: 'seed',
    unit: 'piece',
    locationId: null,
    supplier: null,
    productCode: null,
    purchaseYear: null,
    harvestYear: null,
    bestBeforeYear: null,
    organic: null,
    hybrid: null,
    price: null,
    note: null,
    ...base,
    ...fields,
  };
}

function taskOf(fields: Partial<Task>): Task {
  return {
    id: id(),
    title: null,
    kind: 'water',
    groupId: null,
    areaId: null,
    earliest: null,
    due: '2026-06-01',
    latest: null,
    status: 'planned',
    origin: 'manual',
    sourceEventId: null,
    eventId: null,
    completedOn: null,
    note: null,
    ...base,
    ...fields,
  };
}

function planOf(fields: Partial<PlanEntry>): PlanEntry {
  return {
    id: id(),
    season: 2026,
    plantRef: 'system:tomato',
    label: null,
    targetCount: 10,
    method: 'sow-indoor',
    plannedOn: '2026-03-01',
    areaId: null,
    lotId: null,
    establishmentPercent: null,
    reservePercent: null,
    status: 'planned',
    groupId: null,
    note: null,
    ...base,
    ...fields,
  };
}

const names: Record<string, string> = { 'system:tomato': 'Tomate', 'system:bean': 'Bohne' };
const areas: Record<string, string> = {};

function input(fields: Partial<StatsInput>): StatsInput {
  return {
    season: 2026,
    today: '2026-12-18',
    groups: [],
    events: [],
    plants: [],
    plans: [],
    tasks: [],
    lots: [],
    tests: [],
    plantName: (ref) => names[ref] ?? '?',
    lotName: (lot) => lot.label ?? names[lot.plantRef ?? ''] ?? '?',
    areaOf: (areaId) =>
      areaId && areas[areaId] ? { id: areaId, name: areas[areaId] ?? '?' } : null,
    ...fields,
  };
}

describe('Statistik einer Saison', () => {
  it('ohne Daten: leer, alle Listen leer, Aufgaben 0', () => {
    const stats = seasonStats(input({}));
    expect(stats.empty).toBe(true);
    expect(stats.yieldByPlant).toEqual([]);
    expect(stats.germinationByLot).toEqual([]);
    expect(stats.tasks).toEqual({ total: 0, done: 0, onTime: 0, skipped: 0, open: 0, overdue: 0 });
    expect(seasonsWithData({ ...input({}) })).toEqual([2026]);
  });

  it('Ertrag je Pflanze und Fläche: g/kg umgerechnet, Stück getrennt, „ca.“, Saison nach Erntedatum', () => {
    const bed = id();
    areas[bed] = 'Beet 1';
    const tomato = groupOf({ areaId: bed });
    const bean = groupOf({ plantRef: 'system:bean' });
    const events = [
      eventOf(tomato, 'plant-out', '2026-05-01', { count: 3 }),
      eventOf(tomato, 'harvest', '2026-08-01', { amount: 1.5, unit: 'kilogram' }),
      eventOf(tomato, 'harvest', '2026-08-10', { amount: 500, unit: 'gram', approximate: true }),
      eventOf(tomato, 'harvest', '2026-08-12', { amount: 4, unit: 'piece' }),
      eventOf(tomato, 'harvest', '2026-08-20'),
      // Ernte im Folgejahr zählt zur Saison 2027 (E8).
      eventOf(tomato, 'harvest', '2027-01-03', { amount: 9, unit: 'kilogram' }),
      eventOf(bean, 'sow-direct', '2026-05-01', { count: 20 }),
      eventOf(bean, 'harvest', '2026-07-01', { amount: 300, unit: 'gram' }),
    ];
    const stats = seasonStats(input({ groups: [tomato, bean], events }));
    expect(stats.empty).toBe(false);
    expect(stats.groups).toBe(2);
    expect(stats.yieldByPlant.map((row) => row.name)).toEqual(['Tomate', 'Bohne']);
    const [first] = stats.yieldByPlant;
    expect(first?.totals.weight).toEqual({ value: 2000, approximate: true });
    expect(first?.totals.piece).toEqual({ value: 4, approximate: false });
    expect(first?.totals.unmeasured).toBe(1);
    expect(first?.totals.harvests).toBe(4);
    expect(stats.yieldByArea.map((row) => [row.key, row.name])).toEqual([
      [bed, 'Beet 1'],
      [noAreaKey, ''],
    ]);
    expect(stats.harvest.weight?.value).toBe(2300);
    const next = seasonStats(input({ season: 2027, groups: [tomato, bean], events }));
    expect(next.harvest.weight?.value).toBe(9000);
    // Gruppen zählen zur Saison ihres Beginns: 2027 hat keine neue Gruppe.
    expect(next.groups).toBe(0);
    expect(seasonsWithData({ ...input({ groups: [tomato, bean], events }) })).toEqual([2027, 2026]);
  });

  it('nur ungefähre Mengen: Summe bleibt „ca.“; Ernte einer Einzelpflanze zählt auf ihre Fläche', () => {
    const own = id();
    areas[own] = 'Kübel';
    const tomato = groupOf();
    const plant: IndividualPlant = {
      id: id(),
      groupId: tomato.id,
      number: 1,
      name: null,
      areaId: own,
      note: null,
      ...base,
    };
    const events = [
      eventOf(tomato, 'harvest', '2026-08-01', {
        amount: 200,
        unit: 'gram',
        approximate: true,
        plantIds: [plant.id],
      }),
      eventOf(tomato, 'harvest', '2026-08-02', { amount: 100, unit: 'gram', approximate: true }),
    ];
    const stats = seasonStats(input({ groups: [tomato], events, plants: [plant] }));
    expect(stats.harvest.weight).toEqual({ value: 300, approximate: true });
    expect(stats.yieldByArea.map((row) => [row.key, row.totals.weight?.value])).toEqual([
      [own, 200],
      [noAreaKey, 100],
    ]);
  });

  it('gelöschte Gruppen, Ereignisse, Aufgaben und Planeinträge zählen nicht', () => {
    const gone = groupOf({ deletedAt: 5 });
    const kept = groupOf();
    const events = [
      eventOf(gone, 'harvest', '2026-08-01', { amount: 1, unit: 'kilogram' }),
      eventOf(kept, 'harvest', '2026-08-01', { amount: 1, unit: 'kilogram', deletedAt: 5 }),
      eventOf(gone, 'loss', '2026-06-01', { count: 2 }),
    ];
    const stats = seasonStats(
      input({
        groups: [gone, kept],
        events,
        tasks: [taskOf({ deletedAt: 5 })],
        plans: [planOf({ deletedAt: 5 })],
      }),
    );
    expect(stats.harvest.harvests).toBe(0);
    expect(stats.losses).toEqual([]);
    expect(stats.tasks.total).toBe(0);
    expect(stats.plan.rows).toEqual([]);
    expect(stats.empty).toBe(true);
    expect(seasonsWithData({ ...input({ groups: [gone], events: events.slice(0, 1) }) })).toEqual([
      2026,
    ]);
  });

  it('Keimquoten je Pflanze und Charge aus Aussaaten, Keimtests der Saison und Herstellerangabe', () => {
    const lot = lotOf({ manufacturerGermination: 90 });
    const other = lotOf({ label: 'Alte Tüte', plantRef: null });
    const a = groupOf({ originLotId: lot.id });
    const b = groupOf({ originLotId: lot.id });
    const noCount = groupOf({ plantRef: 'system:bean' });
    const events = [
      eventOf(a, 'sow-indoor', '2026-03-01', { count: 10 }),
      eventOf(a, 'germination', '2026-03-10', { count: 8 }),
      eventOf(b, 'sow-indoor', '2026-03-05', { count: 10 }),
      // Mehr gekeimt als gesät zählt höchstens wie gesät.
      eventOf(b, 'germination', '2026-03-12', { count: 12 }),
      eventOf(noCount, 'sow-direct', '2026-04-01', { count: 30 }),
    ];
    const test = (fields: Partial<GerminationTest>): GerminationTest => ({
      id: id(),
      lotId: other.id,
      startedOn: '2026-02-01',
      tested: 20,
      germinated: 15,
      days: 10,
      conditions: null,
      ...base,
      ...fields,
    });
    const tests = [
      test({}),
      test({ germinated: null }),
      test({ startedOn: '2025-02-01', germinated: 1 }),
      test({ deletedAt: 5, germinated: 0 }),
    ];
    const stats = seasonStats(
      input({ groups: [a, b, noCount], events, lots: [lot, other], tests }),
    );
    expect(stats.germinationByPlant).toEqual([
      { key: 'system:tomato', name: 'Tomate', sown: 20, germinated: 18, rate: 90, groups: 2 },
    ]);
    expect(stats.germinationByLot).toEqual([
      {
        lotId: other.id,
        name: 'Alte Tüte',
        sowing: null,
        test: { tested: 20, germinated: 15, rate: 75, tests: 1 },
        manufacturer: null,
      },
      {
        lotId: lot.id,
        name: 'Tomate',
        sowing: { sown: 20, germinated: 18, rate: 90, groups: 2 },
        test: null,
        manufacturer: 90,
      },
    ]);
  });

  it('Verluste je Pflanze, Plan gegen Ergebnis und Aufgaben', () => {
    const started = groupOf();
    const events = [
      eventOf(started, 'sow-indoor', '2026-03-01', { count: 12 }),
      eventOf(started, 'germination', '2026-03-10', { count: 10, approximate: true }),
      eventOf(started, 'loss', '2026-05-01', { count: 3 }),
      eventOf(started, 'loss', '2026-06-01', { count: 1 }),
      // Verlust der nächsten Saison zählt dort, mindert aber die aktuelle Anzahl.
      eventOf(started, 'loss', '2027-01-10', { count: 1 }),
    ];
    const plans = [
      planOf({ status: 'started', groupId: started.id, targetCount: 8 }),
      planOf({ plantRef: 'system:bean', targetCount: 20 }),
      planOf({ plantRef: 'system:bean', label: 'spät', status: 'discarded', targetCount: 5 }),
      planOf({ season: 2025 }),
    ];
    const tasks = [
      taskOf({ status: 'done', due: '2026-04-01', completedOn: '2026-04-01' }),
      taskOf({
        status: 'done',
        due: '2026-04-01',
        latest: '2026-04-05',
        completedOn: '2026-04-04',
      }),
      taskOf({ status: 'done', due: '2026-04-01', completedOn: '2026-04-09' }),
      taskOf({ status: 'skipped', due: '2026-05-01' }),
      taskOf({ status: 'planned', due: '2026-05-01' }),
      taskOf({ status: 'planned', due: '2026-12-30' }),
      taskOf({ status: 'planned', due: '2027-01-02' }),
    ];
    const stats = seasonStats(input({ groups: [started], events, plans, tasks }));
    expect(stats.losses).toEqual([{ key: 'system:tomato', name: 'Tomate', lost: 4, events: 2 }]);
    expect(stats.lostTotal).toBe(4);
    expect(stats.plan).toMatchObject({
      target: 28,
      achieved: 5,
      approximate: true,
      started: 1,
      discarded: 1,
    });
    expect(stats.plan.rows.map((row) => [row.name, row.status, row.achieved])).toEqual([
      ['Bohne', 'planned', null],
      ['Bohne – spät', 'discarded', null],
      ['Tomate', 'started', 5],
    ]);
    expect(stats.tasks).toEqual({ total: 6, done: 3, onTime: 2, skipped: 1, open: 2, overdue: 1 });
  });
});

describe('CSV der Statistik', () => {
  it('Kopfzeile, Dezimalkomma und Semikolon (de), Punkt und Komma (en), ungefähr, entschärfte Namen', () => {
    const tomato = groupOf({ plantRef: null, label: '=Tomate; rot' });
    const events = [
      eventOf(tomato, 'harvest', '2026-08-01', { amount: 1250, unit: 'gram', approximate: true }),
    ];
    const stats = seasonStats(input({ groups: [tomato], events }));
    const de = statsCsv(stats, 'de');
    expect(de.startsWith('\uFEFFBereich;Name;Kennzahl;Wert;Einheit;ungefähr\r\n')).toBe(true);
    expect(de).toContain(`Ertrag je Pflanze;"'=Tomate; rot";Gewicht;1,25;kg;ja\r\n`);
    expect(de).toContain('Ertrag je Fläche;ohne Fläche;Ernten;1;;\r\n');
    expect(de).toContain('Aufgaben;;überfällig;0;;\r\n');
    expect(csvSeparator('de')).toBe(';');
    const en = statsCsv(stats, 'en');
    expect(en).toContain(`Yield per plant,'=Tomate; rot,Weight,1.25,kg,yes\r\n`);
    expect(en.split('\r\n')[0]).toBe('\uFEFFSection,Name,Metric,Value,Unit,approximate');
  });
});

describe('Keimquote laut Hersteller (E9)', () => {
  const databases: SeedlyDatabase[] = [];
  afterEach(async () => {
    for (const db of databases.splice(0)) {
      db.close();
      await db.delete();
    }
  });

  it('wird gespeichert, geprüft (1–100) und geht nach Keimtest und Aussaaten in den Bedarf ein', async () => {
    const db = newDatabase('manufacturer-rate');
    databases.push(db);
    const repo = new TestRepository(db);
    const workspace = (await repo.createWorkspace('Garten')).id;
    const lot = await createLot(repo, workspace, {
      plantRef: 'system:tomato',
      materialType: 'seed',
      unit: 'piece',
      manufacturerGermination: 85,
    });
    expect((await db.lots.get(lot.id))?.manufacturerGermination).toBe(85);
    for (const value of [0, 101, 50.5]) {
      await expect(
        updateLot(repo, workspace, lot.id, { manufacturerGermination: value }),
      ).rejects.toBeInstanceOf(DomainError);
    }
    await updateLot(repo, workspace, lot.id, { manufacturerGermination: null });
    expect((await db.lots.get(lot.id))?.manufacturerGermination).toBeNull();

    const info = {
      id: lot.id,
      plantRef: 'system:tomato',
      unit: 'piece',
      quantity: 100,
      approximate: false,
      testPercent: null,
      sowingPercent: null,
      manufacturerPercent: 80,
      deleted: false,
    };
    expect(rateOf(info)).toEqual({ percent: 80, source: 'manufacturer' });
    expect(rateOf({ ...info, sowingPercent: 60 })).toEqual({ percent: 60, source: 'sowing' });
    expect(rateOf({ ...info, testPercent: 70, sowingPercent: 60 }).source).toBe('test');
    expect(rateOf({ ...info, manufacturerPercent: null }).source).toBe('default');
    const need = needOf(
      {
        plantRef: 'system:tomato',
        targetCount: 8,
        method: 'sow-indoor',
        lotId: lot.id,
        establishmentPercent: 100,
        reservePercent: 0,
      },
      [info],
    );
    expect(need).toMatchObject({ needed: 10, ratePercent: 80, rateSource: 'manufacturer' });
  });
});
