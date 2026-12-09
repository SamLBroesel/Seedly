import { afterEach, describe, expect, it } from 'vitest';
import type { SeedlyDatabase } from '../data/db';
import { createLot } from '../inventory/actions';
import type { Unit } from '../inventory/model';
import { FakeProvider } from '../sync/fakeProvider';
import {
  closeAll,
  createDevice,
  digest,
  link,
  newDatabase,
  TestRepository,
  type VirtualDevice,
} from '../sync/testing';
import { completeTask } from '../tasks/actions';
import type { FollowUpOptions } from '../tasks/rules';
import {
  copyPlanToSeason,
  createPlanEntry,
  deletePlanEntry,
  planGroupId,
  planTaskId,
  setPlanDiscarded,
  shiftYear,
  updatePlanEntry,
  type PlanInput,
} from './actions';
import { needOf, seasonNeeds, stockFor, type LotInfo } from './need';
import type { PlanEntry } from './model';

// 0.4 Schritt 2: Anbauplanung (E1, E6, E7).

let devices: VirtualDevice[] = [];
const databases: SeedlyDatabase[] = [];
afterEach(async () => {
  await closeAll(devices);
  devices = [];
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

async function single(name: string) {
  const db = newDatabase(name);
  databases.push(db);
  const repo = new TestRepository(db);
  const ws = (await repo.createWorkspace('Garten')).id;
  return { db, repo, ws };
}

const lot = (extra: Partial<LotInfo> = {}): LotInfo => ({
  id: 'l1',
  plantRef: 'system:tomato',
  unit: 'piece',
  quantity: 20,
  approximate: false,
  testPercent: null,
  sowingPercent: null,
  deleted: false,
  ...extra,
});

const entry = (extra: Partial<PlanEntry> = {}) => ({
  plantRef: 'system:tomato',
  targetCount: 10,
  method: 'sow-indoor' as const,
  lotId: null,
  establishmentPercent: null,
  reservePercent: null,
  ...extra,
});

const input = (extra: Partial<PlanInput> = {}): PlanInput => ({
  season: 2027,
  plantRef: 'system:tomato',
  label: null,
  targetCount: 10,
  method: 'sow-indoor',
  plannedOn: '2027-03-15',
  areaId: null,
  lotId: null,
  establishmentPercent: null,
  reservePercent: null,
  note: null,
  ...extra,
});

const follow: FollowUpOptions = {
  today: '2027-03-15',
  times: {
    germinationDays: { min: 6, max: 12 },
    plantOut: [5],
    harvest: [7, 8],
    prickOutDays: 14,
    plantOutDays: 35,
    harvestDays: 60,
  },
};

async function tomatoLot(repo: TestRepository, ws: string, unit: Unit = 'piece') {
  return createLot(
    repo,
    ws,
    { plantRef: 'system:tomato', materialType: 'seed', unit },
    { amount: unit === 'piece' ? 50 : 3, approximate: false, occurredOn: '2027-01-10' },
  );
}

describe('Bedarfsrechnung (E6)', () => {
  it('Vorgaben: Keimquote 70 %, Anwuchs 80 % (Vorkultur) bzw. 60 % (Direktsaat), Reserve 20 %', () => {
    // 10 ÷ 0,7 ÷ 0,8 × 1,2 = 21,4 → 22 Korn
    expect(needOf(entry(), [])).toMatchObject({
      unit: 'seed',
      needed: 22,
      ratePercent: 70,
      rateSource: 'default',
      establishmentPercent: 80,
      reservePercent: 20,
      missing: 22,
    });
    // 10 ÷ 0,7 ÷ 0,6 × 1,2 = 28,6 → 29
    expect(needOf(entry({ method: 'sow-direct' }), []).needed).toBe(29);
    // Jungpflanzen: nur Anwuchs 100 % und Reserve: 12 Pflanzen
    expect(needOf(entry({ method: 'plant-out' }), [])).toMatchObject({
      unit: 'plant',
      needed: 12,
      rateSource: 'none',
    });
    // Ohne Rundungsrest kein Korn mehr: 7 ÷ 1 ÷ 1 × 1 = 7
    const exact = needOf(
      entry({ targetCount: 7, lotId: 'l1', establishmentPercent: 100, reservePercent: 0 }),
      [lot({ testPercent: 100 })],
    );
    expect(exact.needed).toBe(7);
  });

  it('Keimquote: Keimtest der Charge vor tatsächlichen Aussaaten vor Vorgabe', () => {
    expect(
      needOf(entry({ lotId: 'l1' }), [lot({ testPercent: 90, sowingPercent: 50 })]),
    ).toMatchObject({ ratePercent: 90, rateSource: 'test', needed: 17 });
    expect(needOf(entry({ lotId: 'l1' }), [lot({ sowingPercent: 50 })])).toMatchObject({
      ratePercent: 50,
      rateSource: 'sowing',
      needed: 30,
    });
    // Ohne gewählte Charge: Vorgabe, auch wenn Chargen Keimtests haben.
    expect(needOf(entry(), [lot({ testPercent: 90 })]).rateSource).toBe('default');
  });

  it('Bestand: nur Stück-Chargen, negative als null, gewählte Charge allein; Gramm nicht verrechnet', () => {
    const lots = [
      lot({ id: 'a', quantity: 20, approximate: true }),
      lot({ id: 'b', quantity: -5 }),
      lot({ id: 'c', unit: 'gram', quantity: 3 }),
      lot({ id: 'd', plantRef: 'system:carrot', quantity: 100 }),
      lot({ id: 'e', deleted: true, quantity: 100 }),
    ];
    expect(stockFor('system:tomato', null, lots)).toEqual({
      pieces: 20,
      approximate: true,
      uncounted: 1,
      lots: 3,
    });
    expect(stockFor('system:tomato', 'c', lots)).toEqual({
      pieces: 0,
      approximate: false,
      uncounted: 1,
      lots: 1,
    });
    expect(needOf(entry(), lots).missing).toBe(2);
  });

  it('Saison: Bedarf je Pflanze nur aus geplanten Einträgen mit Aussaat', () => {
    const base = {
      id: 'x',
      workspaceId: 'w',
      season: 2027,
      label: null,
      plannedOn: '2027-03-01',
      areaId: null,
      groupId: null,
      note: null,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };
    const entries: PlanEntry[] = [
      { ...base, ...entry(), id: '1', status: 'planned' },
      { ...base, ...entry(), id: '2', status: 'planned' },
      { ...base, ...entry(), id: '3', status: 'started' },
      { ...base, ...entry(), id: '4', status: 'discarded' },
      { ...base, ...entry({ method: 'plant-out' }), id: '5', status: 'planned' },
    ];
    expect(seasonNeeds(entries, [lot()])).toEqual([
      {
        plantRef: 'system:tomato',
        needed: 44,
        entries: 2,
        stock: { pieces: 20, approximate: false, uncounted: 0, lots: 1 },
        missing: 24,
      },
    ]);
  });
});

describe('Planeinträge und Aufgaben (E1)', () => {
  it('Eintrag legt die Aufgabe an; Ändern verschiebt sie; Verwerfen, wieder planen, Löschen', async () => {
    const { db, repo, ws } = await single('plan-entry');
    const created = await createPlanEntry(repo, ws, input(), 'Tomate');
    const taskId = await planTaskId(created.id);
    expect(await db.tasks.get(taskId)).toMatchObject({
      origin: 'plan',
      planEntryId: created.id,
      kind: 'sow-indoor',
      due: '2027-03-15',
      title: 'Tomate',
      status: 'planned',
      groupId: null,
    });
    await updatePlanEntry(
      repo,
      ws,
      created.id,
      input({ plannedOn: '2027-03-20', method: 'sow-direct' }),
    );
    expect(await db.tasks.get(taskId)).toMatchObject({ due: '2027-03-20', kind: 'sow-direct' });
    await setPlanDiscarded(repo, ws, created.id, true);
    expect((await db.planEntries.get(created.id))?.status).toBe('discarded');
    expect((await db.tasks.get(taskId))?.status).toBe('skipped');
    await setPlanDiscarded(repo, ws, created.id, false);
    expect((await db.tasks.get(taskId))?.status).toBe('planned');
    await deletePlanEntry(repo, ws, created.id);
    expect((await db.tasks.get(taskId))?.deletedAt).not.toBeNull();
    expect((await db.planEntries.get(created.id))?.deletedAt).not.toBeNull();
  });

  it('Erledigen startet die Gruppe aus dem Plan: Charge gebucht, Eintrag begonnen, Folgeaufgabe', async () => {
    const { db, repo, ws } = await single('plan-start');
    const seeds = await tomatoLot(repo, ws);
    const created = await createPlanEntry(repo, ws, input({ lotId: seeds.id }), 'Tomate');
    const taskId = await planTaskId(created.id);
    await completeTask(repo, ws, taskId, { occurredOn: '2027-03-16', count: 22 }, follow);
    const groupId = await planGroupId(taskId);
    expect(await db.cultivationGroups.get(groupId)).toMatchObject({
      plantRef: 'system:tomato',
      originLotId: seeds.id,
    });
    expect(await db.planEntries.get(created.id)).toMatchObject({ status: 'started', groupId });
    expect(await db.tasks.get(taskId)).toMatchObject({ status: 'done', groupId });
    const movements = await db.movements.where('lotId').equals(seeds.id).toArray();
    expect(movements.filter((movement) => movement.kind === 'out')).toMatchObject([{ amount: 22 }]);
    const tasks = await db.tasks.where('groupId').equals(groupId).toArray();
    expect(tasks.map((task) => task.kind).sort()).toEqual(['germination', 'sow-indoor']);
    // Noch einmal erledigen: nichts Neues.
    await completeTask(repo, ws, taskId, { occurredOn: '2027-03-17', count: 22 }, follow);
    expect(await db.cultivationGroups.count()).toBe(1);
    expect(await db.movements.where('lotId').equals(seeds.id).count()).toBe(2);
  });

  it('Charge in Gramm wird beim Start nicht gebucht (keine Umrechnung); verworfener Eintrag startet nichts', async () => {
    const { db, repo, ws } = await single('plan-gram');
    const seeds = await tomatoLot(repo, ws, 'gram');
    const created = await createPlanEntry(repo, ws, input({ lotId: seeds.id }), 'Tomate');
    await completeTask(repo, ws, await planTaskId(created.id), {
      occurredOn: '2027-03-16',
      count: 30,
    });
    expect(await db.movements.where('lotId').equals(seeds.id).count()).toBe(1);
    expect((await db.cultivationGroups.toArray())[0]?.originLotId).toBeNull();

    const discarded = await createPlanEntry(repo, ws, input(), 'Tomate');
    await setPlanDiscarded(repo, ws, discarded.id, true);
    const taskId = await planTaskId(discarded.id);
    await completeTask(repo, ws, taskId, { occurredOn: '2027-03-16', count: 5 });
    expect(await db.cultivationGroups.count()).toBe(1);
    expect(await db.tasks.get(taskId)).toMatchObject({ status: 'done', groupId: null });
  });

  it('in die nächste Saison übernehmen: geplante und begonnene, ohne Doppel, 29. Februar', async () => {
    const { db, repo, ws } = await single('plan-copy');
    const a = await createPlanEntry(
      repo,
      ws,
      input({ season: 2028, plannedOn: '2028-02-29' }),
      'A',
    );
    const b = await createPlanEntry(
      repo,
      ws,
      input({ season: 2028, plannedOn: '2028-04-01' }),
      'B',
    );
    const c = await createPlanEntry(
      repo,
      ws,
      input({ season: 2028, plannedOn: '2028-05-01' }),
      'C',
    );
    await completeTask(repo, ws, await planTaskId(b.id), { occurredOn: '2028-04-01', count: 5 });
    await setPlanDiscarded(repo, ws, c.id, true);
    expect(await copyPlanToSeason(repo, ws, 2028, 2029, () => 'Tomate')).toBe(2);
    expect(await copyPlanToSeason(repo, ws, 2028, 2029, () => 'Tomate')).toBe(0);
    const copies = (await db.planEntries.where('season').equals(2029).toArray()).sort((x, y) =>
      x.plannedOn.localeCompare(y.plannedOn),
    );
    expect(copies.map((copy) => [copy.plannedOn, copy.status, copy.groupId])).toEqual([
      ['2029-02-28', 'planned', null],
      ['2029-04-01', 'planned', null],
    ]);
    for (const copy of copies) {
      expect((await db.tasks.get(await planTaskId(copy.id)))?.status).toBe('planned');
    }
    expect(a.id).not.toBe(copies[0]?.id);
    expect(shiftYear('2028-02-29', 4)).toBe('2032-02-29');
  });
});

describe('Planung über zwei Geräte', () => {
  it('dieselbe Planaufgabe auf zwei Geräten erledigt: eine Gruppe, eine Buchung, ein Ereignis', async () => {
    const provider = new FakeProvider();
    const dbA = newDatabase('plan-A');
    const ws = (await new TestRepository(dbA).createWorkspace('Garten')).id;
    const a = createDevice({ name: 'A', provider, workspaceId: ws, db: dbA });
    const b = createDevice({ name: 'B', provider, workspaceId: ws, clockOffset: 5000 });
    devices.push(a, b);
    await link(a.db, ws);
    await a.engine.sync();
    await link(b.db, ws);
    await b.engine.sync();
    const syncAll = async () => {
      await a.engine.sync();
      await b.engine.sync();
      await a.engine.sync();
    };
    const seeds = await tomatoLot(a.repo, ws);
    const created = await createPlanEntry(a.repo, ws, input({ lotId: seeds.id }), 'Tomate');
    await syncAll();
    const taskId = await planTaskId(created.id);
    await completeTask(a.repo, ws, taskId, { occurredOn: '2027-03-16', count: 22 }, follow);
    await completeTask(b.repo, ws, taskId, { occurredOn: '2027-03-17', count: 25 }, follow);
    await syncAll();
    for (const device of [a, b]) {
      expect(await device.db.cultivationGroups.count()).toBe(1);
      expect(await device.db.cultivationEvents.count()).toBe(1);
      const outs = (await device.db.movements.where('lotId').equals(seeds.id).toArray()).filter(
        (movement) => movement.kind === 'out',
      );
      expect(outs).toHaveLength(1);
      // Buchung und Ereignis einigen sich auf dieselbe Fassung (die später erfasste).
      const [event] = await device.db.cultivationEvents.toArray();
      expect(outs[0]?.amount).toBe(event?.count);
      expect(outs[0]?.occurredOn).toBe(event?.occurredOn);
      expect((await device.db.planEntries.get(created.id))?.status).toBe('started');
    }
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });
});
