import { afterEach, describe, expect, it } from 'vitest';
import type { SeedlyDatabase } from '../data/db';
import { DomainError } from '../data/repository';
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
  addShoppingItem,
  bookMovement,
  clearDoneShoppingItems,
  createLot,
  deleteLot,
  purchaseAsLot,
  setShoppingItemDone,
  setStockRule,
  stockRuleId,
} from './actions';
import type { GerminationTest, Lot } from './model';
import { findShortages, isOnList, latestGermination, shelfLife } from './supply';

// 0.2 Schritt 3a: Haltbarkeit (B9), Mindestbestand und Einkaufsliste (B8).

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

const day = '2026-12-08';

async function single(name: string) {
  const db = newDatabase(name);
  databases.push(db);
  const repo = new TestRepository(db);
  const garden = await repo.createWorkspace('Garten');
  return { db, repo, garden };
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

async function shortages(db: SeedlyDatabase) {
  return findShortages(
    await db.stockRules.toArray(),
    await db.lots.toArray(),
    await db.movements.toArray(),
  );
}

describe('Haltbarkeit', () => {
  const seed = { bestBeforeYear: null, harvestYear: null, materialType: 'seed' } as const;

  it('Packungsangabe geht vor; sonst Erntejahr + Haltbarkeit der Art (nur Saatgut)', () => {
    expect(shelfLife({ ...seed, bestBeforeYear: 2027, harvestYear: 2020 }, 3, 2026)).toEqual({
      year: 2027,
      source: 'package',
      status: 'ok',
    });
    expect(shelfLife({ ...seed, harvestYear: 2023 }, 3, 2026)).toEqual({
      year: 2026,
      source: 'harvest',
      status: 'soon',
    });
    expect(shelfLife({ ...seed, harvestYear: 2020 }, 2.5, 2026)?.status).toBe('expired');
    expect(shelfLife({ ...seed, harvestYear: 2023 }, null, 2026)).toBeNull();
    expect(shelfLife({ ...seed, materialType: 'tuber', harvestYear: 2023 }, 3, 2026)).toBeNull();
    expect(shelfLife(seed, 3, 2026)).toBeNull();
  });

  it('jüngster abgeschlossener Keimtest; laufende und gelöschte zählen nicht', () => {
    const test = (startedOn: string, germinated: number | null, deleted = false) =>
      ({
        id: startedOn,
        startedOn,
        tested: 10,
        germinated,
        deletedAt: deleted ? 1 : null,
        createdAt: 1,
      }) as GerminationTest;
    expect(
      latestGermination([
        test('2026-01-01', 5),
        test('2026-03-01', 7),
        test('2026-04-01', null),
        test('2026-05-01', 9, true),
      ])?.germinated,
    ).toBe(7);
    expect(latestGermination([])).toBeNull();
  });
});

describe('Mindestbestand', () => {
  it('Pflanzenregel summiert passende Chargen; andere Einheit und gelöschte zählen nicht', async () => {
    const { db, repo, garden } = await single('mindest');
    const make = (unit: Lot['unit'], amount: number | null, approximate = false) =>
      createLot(
        repo,
        garden.id,
        { plantRef: 'system:carrot', materialType: 'seed', unit },
        { amount, approximate, occurredOn: day },
      );
    const a = await make('packet', 1);
    await make('packet', 1, true);
    await make('gram', 50);
    await setStockRule(repo, garden.id, { plantRef: 'system:carrot' }, 'packet', 3);
    expect(await shortages(db)).toEqual([
      expect.objectContaining({ current: 2, approximate: true, lotIds: expect.any(Array) }),
    ]);
    await bookMovement(repo, garden.id, a.id, {
      kind: 'in',
      amount: 1,
      approximate: false,
      occurredOn: day,
    });
    expect(await shortages(db)).toEqual([]);
    await deleteLot(repo, garden.id, a.id);
    expect((await shortages(db))[0]?.current).toBe(1);
    // Entfernen per null; erneut setzen geht (keine Löschmarkierung).
    await setStockRule(repo, garden.id, { plantRef: 'system:carrot' }, 'packet', null);
    expect(await shortages(db)).toEqual([]);
    await setStockRule(repo, garden.id, { plantRef: 'system:carrot' }, 'packet', 5);
    expect(await shortages(db)).toHaveLength(1);
    expect(await db.stockRules.count()).toBe(1);
  });

  it('Chargenregel; gelöschte Charge erzeugt keinen Vorschlag; Prüfungen', async () => {
    const { db, repo, garden } = await single('mindest-charge');
    const lot = await createLot(
      repo,
      garden.id,
      { label: 'Phacelia', materialType: 'seed', unit: 'gram' },
      { amount: 20, approximate: false, occurredOn: day },
    );
    await setStockRule(repo, garden.id, { lotId: lot.id }, 'gram', 25.5);
    expect((await shortages(db))[0]?.current).toBe(20);
    await deleteLot(repo, garden.id, lot.id);
    expect(await shortages(db)).toEqual([]);
    expect(await fail(setStockRule(repo, garden.id, { lotId: lot.id }, 'packet', 1.5))).toBe(
      'invalid',
    );
    expect(await fail(setStockRule(repo, garden.id, { lotId: lot.id }, 'piece', 0))).toBe(
      'invalid',
    );
    expect(await fail(setStockRule(repo, garden.id, { lotId: lot.id }, 'unknown', 1))).toBe(
      'invalid',
    );
  });
});

describe('Einkaufsliste', () => {
  it('Eintrag, abhaken, gekauft als Charge, Erledigte entfernen', async () => {
    const { db, repo, garden } = await single('einkauf');
    const carrot = await addShoppingItem(repo, garden.id, {
      title: 'Möhre',
      plantRef: 'system:carrot',
      quantity: '2 Tüten',
    });
    const twine = await addShoppingItem(repo, garden.id, { title: 'Bindegarn', quantity: ' ' });
    expect(twine.quantity).toBeNull();
    const items = await db.shoppingItems.toArray();
    expect(isOnList(items, 'system:carrot', 'egal')).toBe(true);
    expect(isOnList(items, null, ' bindegarn')).toBe(true);
    expect(isOnList(items, 'system:tomato', 'Tomate')).toBe(false);

    const lot = await purchaseAsLot(repo, garden.id, carrot.id, 2026, day);
    expect(lot).toMatchObject({ plantRef: 'system:carrot', unit: 'packet', purchaseYear: 2026 });
    expect((await db.shoppingItems.get(carrot.id))?.doneAt).not.toBeNull();
    expect(await db.movements.where('lotId').equals(lot.id).count()).toBe(1);
    expect(isOnList(await db.shoppingItems.toArray(), 'system:carrot', '')).toBe(false);

    await setShoppingItemDone(repo, garden.id, twine.id, true);
    await setShoppingItemDone(repo, garden.id, twine.id, false);
    expect((await db.shoppingItems.get(twine.id))?.doneAt).toBeNull();
    expect(await clearDoneShoppingItems(repo, garden.id)).toBe(1);
    expect((await db.shoppingItems.get(carrot.id))?.deletedAt).not.toBeNull();
    // Alles in der Outbox, mit lückenlosen Sequenzen.
    const seqs = (await db.outbox.toArray()).map((entry) => entry.deviceSeq).sort((a, b) => a - b);
    expect(seqs).toEqual(seqs.map((_, index) => index + 1));
  });
});

describe('Abgleich zweier Geräte', () => {
  it('gleicher Mindestbestand auf beiden Geräten angelegt: eine Regel, spätere Zahl gewinnt', async () => {
    const provider = new FakeProvider();
    const dbA = newDatabase('A');
    const garden = await new TestRepository(dbA).createWorkspace('Garten');
    const a = createDevice({ name: 'A', provider, workspaceId: garden.id, db: dbA });
    const b = createDevice({ name: 'B', provider, workspaceId: garden.id, clockOffset: 5000 });
    devices.push(a, b);
    await link(a.db, garden.id);
    await a.engine.sync();
    await link(b.db, garden.id);
    await b.engine.sync();
    await setStockRule(a.repo, garden.id, { plantRef: 'system:carrot' }, 'packet', 2);
    await setStockRule(b.repo, garden.id, { plantRef: 'system:carrot' }, 'packet', 4);
    await a.engine.sync();
    await b.engine.sync();
    await a.engine.sync();
    const id = await stockRuleId(garden.id, { plantRef: 'system:carrot' }, 'packet');
    for (const device of [a, b]) {
      expect(await device.db.stockRules.count()).toBe(1);
      expect((await device.db.stockRules.get(id))?.minimum).toBe(4);
    }
    expect(await digest(a.db, garden.id)).toBe(await digest(b.db, garden.id));
  });
});
