import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, readBackup } from '../data/backupFile';
import type { SeedlyDatabase } from '../data/db';
import { DomainError, type Repository } from '../data/repository';
import { createArea } from '../garden/actions';
import { createLot, reverseMovement } from '../inventory/actions';
import { computeStock } from '../inventory/stock';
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
import {
  addEvent,
  collectSeed,
  deleteEvent,
  deleteGroup,
  splitGroup,
  startCultivation,
  type StartInput,
} from './actions';
import { sowingGermination, summarizeGroups } from './lifecycle';

// 0.3 Schritt 2: Anbaugruppen und Ereignisse – Aussaat bucht Bestand (C7), Keimung ergibt die
// tatsächliche Keimquote, Aufteilen (C8), Löschen bucht zurück, Abgleich über zwei Geräte.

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

const day = '2026-03-01';

async function single(name: string) {
  const db = newDatabase(name);
  databases.push(db);
  const repo = new TestRepository(db);
  const ws = (await repo.createWorkspace('Garten')).id;
  return { db, repo, ws };
}

async function fail(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
  return 'ok';
}

async function stockOf(db: SeedlyDatabase, lotId: string) {
  const lot = await db.lots.get(lotId);
  if (!lot) throw new Error('Charge fehlt');
  return computeStock(lot, await db.movements.where('lotId').equals(lotId).toArray());
}

async function summaries(db: SeedlyDatabase, ws: string) {
  const [groups, events] = await Promise.all([
    db.cultivationGroups.where('workspaceId').equals(ws).toArray(),
    db.cultivationEvents.where('workspaceId').equals(ws).toArray(),
  ]);
  return { groups, map: summarizeGroups(groups, events) };
}

const sowing = (lotId: string | null, extra: Partial<StartInput> = {}): StartInput => ({
  plantRef: null,
  label: null,
  areaId: null,
  start: 'sow-indoor',
  occurredOn: day,
  count: 20,
  approximate: false,
  lotId,
  lotAmount: null,
  note: null,
  ...extra,
});

async function tomatoLot(repo: Repository, ws: string, unit: 'piece' | 'packet' = 'piece') {
  return createLot(
    repo,
    ws,
    { plantRef: 'system:tomato', materialType: 'seed', unit },
    { amount: unit === 'piece' ? 50 : 3, approximate: false, occurredOn: '2026-01-10' },
  );
}

describe('Anbau auf einem Gerät', () => {
  it('Aussaat aus einer Charge: Gruppe, Ereignis und Entnahme in einem Schritt', async () => {
    const { db, repo, ws } = await single('cult-sow');
    const lot = await tomatoLot(repo, ws);
    const group = await startCultivation(repo, ws, sowing(lot.id));
    expect(group).toMatchObject({ plantRef: 'system:tomato', originLotId: lot.id });
    const [event] = await db.cultivationEvents.where('groupId').equals(group.id).toArray();
    expect(event).toMatchObject({ kind: 'sow-indoor', count: 20, lotId: lot.id });
    const booked = await db.movements
      .where('eventId')
      .equals(event?.id ?? '')
      .toArray();
    expect(booked).toMatchObject([{ kind: 'out', amount: 20, lotId: lot.id }]);
    expect((await stockOf(db, lot.id)).quantity).toBe(30);
    expect((await summaries(db, ws)).map.get(group.id)).toMatchObject({
      status: 'sown',
      count: 20,
      sown: 20,
    });
  });

  it('Charge in Tüten: Entnahme muss angegeben werden; ohne Charge keine Buchung', async () => {
    const { db, repo, ws } = await single('cult-packet');
    const lot = await tomatoLot(repo, ws, 'packet');
    expect(await fail(startCultivation(repo, ws, sowing(lot.id)))).toBe('invalid');
    expect(await db.cultivationGroups.count()).toBe(0);
    await startCultivation(repo, ws, sowing(lot.id, { lotAmount: 1 }));
    expect((await stockOf(db, lot.id)).quantity).toBe(2);
    await startCultivation(repo, ws, sowing(null, { label: 'Tausch-Tomate' }));
    expect(await db.movements.count()).toBe(2);
    expect(await fail(startCultivation(repo, ws, sowing(null)))).toBe('invalid');
  });

  it('Keimung, Auspflanzen, Verlust: Status, Anzahl, Fläche und tatsächliche Keimquote', async () => {
    const { db, repo, ws } = await single('cult-life');
    const lot = await tomatoLot(repo, ws);
    const bed = await createArea(repo, ws, { name: 'Beet 1', kind: 'bed' });
    const group = await startCultivation(repo, ws, sowing(lot.id));
    expect(await fail(addEvent(repo, ws, group.id, { kind: 'germination', occurredOn: day }))).toBe(
      'invalid',
    );
    await addEvent(repo, ws, group.id, {
      kind: 'germination',
      occurredOn: '2026-03-08',
      count: 18,
    });
    await addEvent(repo, ws, group.id, {
      kind: 'plant-out',
      occurredOn: '2026-05-15',
      areaId: bed.id,
    });
    await addEvent(repo, ws, group.id, { kind: 'loss', occurredOn: '2026-05-20', count: 2 });
    await addEvent(repo, ws, group.id, { kind: 'water', occurredOn: '2026-05-21' });
    const { groups, map } = await summaries(db, ws);
    expect(map.get(group.id)).toMatchObject({
      status: 'planted',
      count: 16,
      sown: 20,
      germinated: 18,
      startedOn: day,
    });
    expect((await db.cultivationGroups.get(group.id))?.areaId).toBe(bed.id);
    expect(sowingGermination(lot.id, groups, map)).toEqual({
      sown: 20,
      germinated: 18,
      rate: 90,
      groups: 1,
    });
    await addEvent(repo, ws, group.id, { kind: 'close', occurredOn: '2026-10-01' });
    expect((await summaries(db, ws)).map.get(group.id)?.status).toBe('closed');
  });

  it('Ereignis in falscher Reihenfolge erfasst: Status nach Gartendatum', async () => {
    const { db, repo, ws } = await single('cult-order');
    const group = await startCultivation(repo, ws, sowing(null, { label: 'Salat' }));
    await addEvent(repo, ws, group.id, { kind: 'plant-out', occurredOn: '2026-04-20' });
    await addEvent(repo, ws, group.id, {
      kind: 'germination',
      occurredOn: '2026-03-10',
      count: 15,
    });
    expect((await summaries(db, ws)).map.get(group.id)).toMatchObject({
      status: 'planted',
      count: 15,
    });
  });

  it('Aufteilen: Summen bleiben erhalten; zu viel abgelehnt; Löschen gibt zurück', async () => {
    const { db, repo, ws } = await single('cult-split');
    const bed = await createArea(repo, ws, { name: 'Beet 2', kind: 'bed' });
    const group = await startCultivation(repo, ws, sowing(null, { label: 'Kohlrabi', count: 12 }));
    expect(
      await fail(splitGroup(repo, ws, group.id, { count: 13, areaId: null, occurredOn: day })),
    ).toBe('invalid');
    const part = await splitGroup(repo, ws, group.id, {
      count: 5,
      areaId: bed.id,
      occurredOn: '2026-04-01',
    });
    let { map } = await summaries(db, ws);
    expect(map.get(group.id)?.count).toBe(7);
    expect(map.get(part.id)).toMatchObject({ count: 5, status: 'sown' });
    expect(part).toMatchObject({ parentGroupId: group.id, areaId: bed.id, label: 'Kohlrabi' });
    const [split] = await db.cultivationEvents
      .where('groupId')
      .equals(group.id)
      .toArray()
      .then((events) => events.filter((event) => event.kind === 'split'));
    expect(await fail(deleteEvent(repo, ws, split?.id ?? ''))).toBe('invalid');
    await deleteGroup(repo, ws, part.id);
    ({ map } = await summaries(db, ws));
    expect(map.get(group.id)?.count).toBe(12);
  });

  it('Aussaat löschen bucht zurück; manuell storniert wird nicht doppelt zurückgebucht', async () => {
    const { db, repo, ws } = await single('cult-delete');
    const lot = await tomatoLot(repo, ws);
    const group = await startCultivation(repo, ws, sowing(lot.id));
    const [event] = await db.cultivationEvents.where('groupId').equals(group.id).toArray();
    await deleteEvent(repo, ws, event?.id ?? '');
    expect((await stockOf(db, lot.id)).quantity).toBe(50);
    expect(await fail(deleteEvent(repo, ws, event?.id ?? ''))).toBe('deleted');
    expect((await summaries(db, ws)).map.get(group.id)?.status).toBe('planned');

    // Zweite Aussaat, deren Buchung vorher im Bestand storniert wurde.
    await addEvent(repo, ws, group.id, {
      kind: 'sow-indoor',
      occurredOn: day,
      count: 10,
      lotId: lot.id,
    });
    const second = (await db.cultivationEvents.where('groupId').equals(group.id).toArray()).find(
      (entry) => entry.deletedAt === null,
    );
    const [booking] = await db.movements
      .where('eventId')
      .equals(second?.id ?? '')
      .toArray();
    await reverseMovement(repo, ws, booking?.id ?? '');
    await deleteEvent(repo, ws, second?.id ?? '');
    expect((await stockOf(db, lot.id)).quantity).toBe(50);
  });

  it('Saatgut gewonnen legt eine Charge mit Erntejahr an', async () => {
    const { db, repo, ws } = await single('cult-seed');
    const lot = await tomatoLot(repo, ws);
    const group = await startCultivation(repo, ws, sowing(lot.id));
    const seeds = await collectSeed(repo, ws, group.id, {
      occurredOn: '2026-09-01',
      amount: 5,
      unit: 'gram',
    });
    expect(seeds).toMatchObject({ plantRef: 'system:tomato', harvestYear: 2026, unit: 'gram' });
    expect((await stockOf(db, seeds.id)).quantity).toBe(5);
    const events = await db.cultivationEvents.where('groupId').equals(group.id).toArray();
    expect(events.map((event) => event.kind)).toContain('seed-collect');
  });

  it('Sicherung enthält Anbaugruppen und Ereignisse', async () => {
    const { db, repo, ws } = await single('cult-backup');
    await startCultivation(repo, ws, sowing(null, { label: 'Bohnen', start: 'sow-direct' }));
    const parsed = await readBackup((await exportBackup(db, { appVersion: 'test' })).blob);
    expect(parsed.data.entities.cultivationGroup).toHaveLength(1);
    expect(parsed.data.entities.cultivationEvent).toHaveLength(1);
  });
});

describe('Anbau über zwei Geräte', () => {
  async function twoDevices() {
    const provider = new FakeProvider();
    const dbA = newDatabase('cult-A');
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
    return { a, b, ws, syncAll };
  }

  it('dieselbe Aussaat gleichzeitig gelöscht: nur eine Rückbuchung', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const lot = await tomatoLot(a.repo, ws);
    const group = await startCultivation(a.repo, ws, sowing(lot.id));
    await syncAll();
    const [event] = await a.db.cultivationEvents.where('groupId').equals(group.id).toArray();
    await deleteEvent(a.repo, ws, event?.id ?? '');
    await deleteEvent(b.repo, ws, event?.id ?? '');
    await syncAll();
    for (const device of [a, b]) {
      expect((await stockOf(device.db, lot.id)).quantity).toBe(50);
      expect(await device.db.movements.where('lotId').equals(lot.id).count()).toBe(3);
    }
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });

  it('gleichzeitige Ereignisse an einer Gruppe: beide zählen, gleicher Stand', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const group = await startCultivation(a.repo, ws, sowing(null, { label: 'Paprika' }));
    await syncAll();
    await addEvent(a.repo, ws, group.id, { kind: 'germination', occurredOn: day, count: 17 });
    await addEvent(b.repo, ws, group.id, { kind: 'loss', occurredOn: day, count: 4 });
    await syncAll();
    for (const device of [a, b]) {
      expect((await summaries(device.db, ws)).map.get(group.id)).toMatchObject({
        status: 'germinated',
        count: 13,
      });
    }
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });

  it('Ereignis an gleichzeitig gelöschter Gruppe bleibt erhalten', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const group = await startCultivation(a.repo, ws, sowing(null, { label: 'Lauch' }));
    await syncAll();
    await deleteGroup(a.repo, ws, group.id);
    await addEvent(b.repo, ws, group.id, { kind: 'water', occurredOn: day });
    await syncAll();
    for (const device of [a, b]) {
      expect((await device.db.cultivationGroups.get(group.id))?.deletedAt).not.toBeNull();
      expect(await device.db.cultivationEvents.where('groupId').equals(group.id).count()).toBe(2);
    }
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });
});
