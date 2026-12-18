import { afterEach, describe, expect, it } from 'vitest';
import type { SeedlyDatabase } from '../data/db';
import { entityDefinitions } from '../data/entities';
import { payloadSchemaVersion } from '../data/model';
import { DomainError, type Repository } from '../data/repository';
import { normalizeOperation } from '../sync/apply';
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
import { addEvent, startCultivation, updateEvent } from './actions';
import { formatHarvestTotals, formatWeight, harvestTotals } from './harvest';
import type { CultivationEvent } from './model';
import { addPlants } from './plants';

// 0.5 Schritt 2: Ernte mit Qualität, Verwendung und Kilogramm (E2); Summen je Einheit mit
// Umrechnung g/kg (E7); mehrere Ernten je Gruppe und Pflanze; ältere Geräte (Quarantäne).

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

async function code(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
  return 'ok';
}

function start(repo: Repository, ws: string, label: string) {
  return startCultivation(repo, ws, {
    plantRef: null,
    label,
    areaId: null,
    start: 'plant-out',
    occurredOn: '2026-05-10',
    count: 3,
    approximate: false,
    lotId: null,
    lotAmount: null,
    note: null,
  });
}

async function eventsOf(db: SeedlyDatabase, groupId: string): Promise<CultivationEvent[]> {
  return db.cultivationEvents.filter((event) => event.groupId === groupId).toArray();
}

describe('Ernte erfassen', () => {
  it('Qualität, Verwendung, Kilogramm und „ungefähr“; andere Ereignisse ohne diese Felder', async () => {
    const { db, repo, ws } = await single('harvest-fields');
    const group = await start(repo, ws, 'Tomate');
    const harvest = await addEvent(repo, ws, group.id, {
      kind: 'harvest',
      occurredOn: '2026-08-01',
      amount: 1.25,
      unit: 'kilogram',
      approximate: true,
      quality: 'good',
      use: 'processed',
    });
    expect(harvest).toMatchObject({
      amount: 1.25,
      unit: 'kilogram',
      approximate: true,
      quality: 'good',
      use: 'processed',
    });
    // Ohne Menge ist nichts ungefähr; Qualität und Verwendung bleiben optional.
    const plain = await addEvent(repo, ws, group.id, {
      kind: 'harvest',
      occurredOn: '2026-08-02',
      approximate: true,
    });
    expect(plain).toMatchObject({
      amount: null,
      unit: null,
      approximate: false,
      quality: null,
      use: null,
    });
    const water = await addEvent(repo, ws, group.id, {
      kind: 'water',
      occurredOn: '2026-08-02',
      quality: 'good',
    });
    expect('quality' in water).toBe(false);
    expect('use' in water).toBe(false);

    await updateEvent(repo, ws, harvest.id, { quality: 'medium', use: 'seed' });
    expect(await db.cultivationEvents.get(harvest.id)).toMatchObject({
      quality: 'medium',
      use: 'seed',
    });
    expect(await code(updateEvent(repo, ws, water.id, { quality: 'good' }))).toBe('invalid');
  });

  it('mehrere Ernten je Gruppe und je Pflanze; Summen je Einheit mit Umrechnung g/kg', async () => {
    const { db, repo, ws } = await single('harvest-totals');
    const group = await start(repo, ws, 'Zucchini');
    const [first, second] = await addPlants(repo, ws, group.id, 2);
    if (!first || !second) throw new Error('Pflanzen fehlen');
    const harvest = (input: Parameters<typeof addEvent>[3]) => addEvent(repo, ws, group.id, input);
    await harvest({ kind: 'harvest', occurredOn: '2026-07-01', amount: 800, unit: 'gram' });
    await harvest({
      kind: 'harvest',
      occurredOn: '2026-07-08',
      amount: 1.5,
      unit: 'kilogram',
      plantIds: [first.id],
    });
    await harvest({
      kind: 'harvest',
      occurredOn: '2026-07-09',
      amount: 400,
      unit: 'gram',
      approximate: true,
      plantIds: [first.id],
    });
    await harvest({
      kind: 'harvest',
      occurredOn: '2026-07-10',
      amount: 3,
      unit: 'piece',
      plantIds: [second.id],
    });
    await harvest({ kind: 'harvest', occurredOn: '2026-07-11' });

    const all = await eventsOf(db, group.id);
    const totals = harvestTotals(all);
    expect(totals).toEqual({
      weight: { value: 2700, approximate: true },
      piece: { value: 3, approximate: false },
      portion: null,
      unmeasured: 1,
      harvests: 5,
    });
    expect(formatHarvestTotals(totals, 'de')).toEqual(['ca. 2,7 kg', '3 Stück']);
    expect(formatHarvestTotals(totals, 'en')).toEqual(['approx. 2.7 kg', '3 pieces']);

    // Je Pflanze: nur Ernten, die diese Pflanze nennen.
    const ofFirst = all.filter((event) => event.plantIds?.includes(first.id));
    expect(harvestTotals(ofFirst)).toMatchObject({
      weight: { value: 1900, approximate: true },
      harvests: 2,
    });
    const ofSecond = all.filter((event) => event.plantIds?.includes(second.id));
    expect(formatHarvestTotals(harvestTotals(ofSecond), 'de')).toEqual(['3 Stück']);

    // Gelöschte Ernten zählen nicht.
    expect(harvestTotals(all.map((event) => ({ ...event, deletedAt: 1 }))).harvests).toBe(0);
  });

  it('Gewicht: unter 1 000 g in Gramm, sonst in Kilogramm', () => {
    expect(formatWeight(999, 'de')).toBe('999 g');
    expect(formatWeight(1000, 'de')).toBe('1 kg');
    expect(formatWeight(2345, 'de')).toBe('2,35 kg');
    expect(formatWeight(12.5, 'en')).toBe('12.5 g');
  });
});

describe('Ernte über zwei Geräte und ältere Geräte', () => {
  it('Ernte mit kg kommt an; Qualität auf zwei Geräten geändert: gleicher Zustand', async () => {
    const provider = new FakeProvider();
    const dbA = newDatabase('harvest-A');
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
    const group = await start(a.repo, ws, 'Kartoffel');
    const harvest = await addEvent(a.repo, ws, group.id, {
      kind: 'harvest',
      occurredOn: '2026-09-01',
      amount: 4,
      unit: 'kilogram',
      quality: 'good',
      use: 'stored',
    });
    await syncAll();
    expect(await b.db.cultivationEvents.get(harvest.id)).toEqual(harvest);
    await updateEvent(a.repo, ws, harvest.id, { quality: 'medium' });
    await updateEvent(b.repo, ws, harvest.id, { quality: 'poor', use: 'given' });
    await syncAll();
    const onA = await a.db.cultivationEvents.get(harvest.id);
    expect(await b.db.cultivationEvents.get(harvest.id)).toEqual(onA);
    expect(onA?.use).toBe('given');
    expect(await digest(b.db, ws)).toBe(await digest(a.db, ws));
  });

  it('Operationen tragen Nutzlast-Schema ab 7; neuere kommen in Quarantäne, ältere gelten weiter', async () => {
    const { db, repo, ws } = await single('harvest-schema');
    const group = await start(repo, ws, 'Bohne');
    const harvest = await addEvent(repo, ws, group.id, {
      kind: 'harvest',
      occurredOn: '2026-08-01',
      amount: 2,
      unit: 'kilogram',
    });
    const operation = (await db.outbox.toArray()).find((op) => op.entityId === harvest.id);
    expect(payloadSchemaVersion).toBeGreaterThanOrEqual(7);
    expect(operation?.schemaVersion).toBe(payloadSchemaVersion);
    if (!operation) throw new Error('Operation fehlt');
    // Ein Gerät mit Schema 6 kennt „kg“ nicht: Es lehnt das Paket ab (Quarantäne) – hier
    // nachgestellt mit einer Operation aus der Zukunft.
    expect(() =>
      normalizeOperation(
        { ...operation, schemaVersion: payloadSchemaVersion + 1 },
        entityDefinitions,
      ),
    ).toThrow(/neuerer Version/);
    // Ernte eines 0.4-Geräts (Schema 5) ohne Qualität und Verwendung bleibt gültig.
    const old = { ...harvest } as Record<string, unknown>;
    delete old.quality;
    delete old.use;
    const normalized = normalizeOperation(
      { ...operation, payload: { ...old, unit: 'gram' }, schemaVersion: 5 },
      entityDefinitions,
    );
    expect(normalized.payload).not.toHaveProperty('quality');
  });
});
