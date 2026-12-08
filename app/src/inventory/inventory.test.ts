import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, readBackup, restoreBackup } from '../data/backupFile';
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
  bookMovement,
  createGerminationTest,
  createLocation,
  createLot,
  deleteLocation,
  deleteLot,
  gardenDate,
  relocateLot,
  reverseMovement,
  updateGerminationTest,
  updateLocation,
  updateLot,
} from './actions';
import type { SeedlyDatabase } from '../data/db';
import { buildLocationTree, computeStock, effectiveLocation } from './stock';

// 0.2 Schritt 2: Bestand – Schreibaktionen, Abgleich über zwei Geräte, Sicherung.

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

async function stockOf(db: SeedlyDatabase, lotId: string) {
  const lot = await db.lots.get(lotId);
  if (!lot) throw new Error('Charge fehlt');
  return computeStock(lot, await db.movements.where('lotId').equals(lotId).toArray());
}

describe('Schreibaktionen', () => {
  it('Charge mit Anfangsbestand, Entnahme, Storno; Bestand nur aus Bewegungen', async () => {
    const { db, repo, garden } = await single('buchen');
    const lot = await createLot(
      repo,
      garden.id,
      { plantRef: 'system:carrot', materialType: 'seed', unit: 'piece', organic: true },
      { amount: 200, approximate: true, occurredOn: day },
    );
    const out = await bookMovement(repo, garden.id, lot.id, {
      kind: 'out',
      amount: 40,
      approximate: false,
      occurredOn: day,
    });
    expect(await stockOf(db, lot.id)).toMatchObject({ quantity: 160, approximate: true });
    const reversal = await reverseMovement(repo, garden.id, out.id, day);
    expect(reversal).toMatchObject({ kind: 'correction', amount: 40, correctsId: out.id });
    expect(await stockOf(db, lot.id)).toMatchObject({ quantity: 200 });
    expect(await fail(reverseMovement(repo, garden.id, out.id, day))).toBe('invalid');
    // Bewegungen sind unveränderlich, auch über den allgemeinen Schreibpfad.
    expect(
      await fail(repo.mutate((ctx) => ctx.update('movement', garden.id, out.id, { amount: 1 }))),
    ).toBe('immutable');
  });

  it('prüft Menge, Einheit, Bezeichnung und Datum mit verständlichem Fehler', async () => {
    const { db, repo, garden } = await single('pruefen');
    expect(await fail(createLot(repo, garden.id, { materialType: 'seed', unit: 'piece' }))).toBe(
      'invalid',
    );
    const lot = await createLot(repo, garden.id, {
      label: 'Tomate vom Nachbarn',
      materialType: 'seed',
      unit: 'piece',
    });
    const book = (kind: 'in' | 'out' | 'correction', amount: number | null, occurredOn = day) =>
      fail(bookMovement(repo, garden.id, lot.id, { kind, amount, approximate: false, occurredOn }));
    expect(await book('in', 0)).toBe('invalid');
    expect(await book('out', -3)).toBe('invalid');
    expect(await book('in', 1.5)).toBe('invalid');
    expect(await book('in', null)).toBe('invalid');
    expect(await book('correction', 0)).toBe('invalid');
    expect(await book('in', 3, '8.12.2026')).toBe('invalid');
    expect(await book('correction', -2)).toBe('ok');
    expect(await fail(updateLot(repo, garden.id, lot.id, { label: null }))).toBe('invalid');
    expect(await fail(updateLot(repo, garden.id, lot.id, { locationId: null }))).toBe('invalid');
    // Einheit nach Buchungen nicht änderbar (keine Umrechnung, B3).
    expect(await fail(updateLot(repo, garden.id, lot.id, { unit: 'gram' }))).toBe('invalid');

    const unknown = await createLot(
      repo,
      garden.id,
      { label: 'Dahlienknollen', materialType: 'tuber', unit: 'unknown' },
      { amount: null, approximate: false, occurredOn: day },
    );
    expect(
      await fail(
        bookMovement(repo, garden.id, unknown.id, {
          kind: 'out',
          amount: 2,
          approximate: false,
          occurredOn: day,
        }),
      ),
    ).toBe('invalid');
    expect(await stockOf(db, unknown.id)).toMatchObject({ quantity: null, movements: 1 });

    const grams = await createLot(repo, garden.id, {
      label: 'Phacelia',
      materialType: 'seed',
      unit: 'gram',
    });
    await bookMovement(repo, garden.id, grams.id, {
      kind: 'in',
      amount: 12.5,
      approximate: false,
      occurredOn: day,
    });
    expect((await stockOf(db, grams.id)).quantity).toBe(12.5);

    await deleteLot(repo, garden.id, lot.id);
    expect(await book('in', 3)).toBe('deleted');
  });

  it('Lagerorte: kein Zyklus beim Verschieben; Löschen bewahrt Unterorte und Chargen', async () => {
    const { db, repo, garden } = await single('lagerorte');
    const cellar = await createLocation(repo, garden.id, { name: 'Keller', parentId: null });
    const shelf = await createLocation(repo, garden.id, { name: 'Regal', parentId: cellar.id });
    const box = await createLocation(repo, garden.id, { name: 'Kiste', parentId: shelf.id });
    expect(await fail(updateLocation(repo, garden.id, cellar.id, { parentId: box.id }))).toBe(
      'invalid',
    );
    expect(await fail(updateLocation(repo, garden.id, shelf.id, { parentId: shelf.id }))).toBe(
      'invalid',
    );
    const lot = await createLot(repo, garden.id, {
      label: 'Bohnen',
      materialType: 'seed',
      unit: 'packet',
      locationId: shelf.id,
    });
    await deleteLocation(repo, garden.id, shelf.id);
    expect((await db.storageLocations.get(box.id))?.parentId).toBe(cellar.id);
    expect((await db.lots.get(lot.id))?.locationId).toBe(cellar.id);
    expect(
      await fail(
        createLot(repo, garden.id, {
          label: 'X',
          materialType: 'seed',
          unit: 'piece',
          locationId: shelf.id,
        }),
      ),
    ).toBe('deleted');

    await relocateLot(repo, garden.id, lot.id, box.id, day);
    const moves = await db.movements.where('lotId').equals(lot.id).toArray();
    expect(moves).toEqual([
      expect.objectContaining({
        kind: 'relocate',
        fromLocationId: cellar.id,
        toLocationId: box.id,
      }),
    ]);
    expect((await db.lots.get(lot.id))?.locationId).toBe(box.id);
    // Gleicher Ort: keine Bewegung.
    await relocateLot(repo, garden.id, lot.id, box.id, day);
    expect(await db.movements.count()).toBe(1);
  });

  it('Keimtest: ausstehend, Ergebnis nachtragen, nicht mehr gekeimt als getestet', async () => {
    const { db, repo, garden } = await single('keimtest');
    const lot = await createLot(repo, garden.id, {
      plantRef: 'system:tomato',
      materialType: 'seed',
      unit: 'piece',
    });
    const input = { startedOn: day, tested: 20, germinated: null, days: null, conditions: null };
    const test = await createGerminationTest(repo, garden.id, lot.id, input);
    expect(await fail(updateGerminationTest(repo, garden.id, test.id, { germinated: 21 }))).toBe(
      'invalid',
    );
    await updateGerminationTest(repo, garden.id, test.id, { germinated: 17, days: 9 });
    expect(await db.germinationTests.get(test.id)).toMatchObject({ germinated: 17, days: 9 });
    expect(
      await fail(createGerminationTest(repo, garden.id, lot.id, { ...input, tested: 0 })),
    ).toBe('invalid');
  });

  it('Gartendatum ist das lokale Kalenderdatum', () => {
    expect(gardenDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('Abgleich des Bestands zwischen zwei Geräten', () => {
  async function twoDevices() {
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
    const syncAll = async () => {
      await a.engine.sync();
      await b.engine.sync();
      await a.engine.sync();
    };
    return { a, b, garden, syncAll };
  }

  it('gleichzeitige Entnahmen gehen nicht verloren; negativer Bestand überall sichtbar', async () => {
    const { a, b, garden, syncAll } = await twoDevices();
    const lot = await createLot(
      a.repo,
      garden.id,
      { label: 'Erbsen', materialType: 'seed', unit: 'piece' },
      { amount: 50, approximate: false, occurredOn: day },
    );
    await syncAll();
    for (const device of [a, b]) {
      await bookMovement(device.repo, garden.id, lot.id, {
        kind: 'out',
        amount: 30,
        approximate: false,
        occurredOn: day,
      });
    }
    await syncAll();
    for (const device of [a, b]) {
      expect(await stockOf(device.db, lot.id)).toMatchObject({ quantity: -10, negative: true });
    }
    expect(await digest(a.db, garden.id)).toBe(await digest(b.db, garden.id));
  });

  it('Buchung auf eine gleichzeitig gelöschte Charge bleibt erhalten', async () => {
    const { a, b, garden, syncAll } = await twoDevices();
    const lot = await createLot(a.repo, garden.id, {
      label: 'Mangold',
      materialType: 'seed',
      unit: 'piece',
    });
    await syncAll();
    await deleteLot(a.repo, garden.id, lot.id);
    await bookMovement(b.repo, garden.id, lot.id, {
      kind: 'in',
      amount: 5,
      approximate: false,
      occurredOn: day,
    });
    await syncAll();
    for (const device of [a, b]) {
      expect((await device.db.lots.get(lot.id))?.deletedAt).not.toBeNull();
      expect(await device.db.movements.where('lotId').equals(lot.id).count()).toBe(1);
    }
    expect(await digest(a.db, garden.id)).toBe(await digest(b.db, garden.id));
  });

  it('Umlagern in einen gleichzeitig gelöschten Lagerort: Charge liegt beim Vorfahren', async () => {
    const { a, b, garden, syncAll } = await twoDevices();
    const cellar = await createLocation(a.repo, garden.id, { name: 'Keller', parentId: null });
    const shelf = await createLocation(a.repo, garden.id, { name: 'Regal', parentId: cellar.id });
    const kitchen = await createLocation(a.repo, garden.id, { name: 'Küche', parentId: null });
    const lot = await createLot(a.repo, garden.id, {
      label: 'Salat',
      materialType: 'seed',
      unit: 'packet',
      locationId: kitchen.id,
    });
    await syncAll();
    await deleteLocation(a.repo, garden.id, shelf.id);
    await relocateLot(b.repo, garden.id, lot.id, shelf.id, day);
    await syncAll();
    for (const device of [a, b]) {
      const all = await device.db.storageLocations.toArray();
      const tree = buildLocationTree(all, 'de');
      const stored = await device.db.lots.get(lot.id);
      const node = effectiveLocation(
        stored?.locationId ?? null,
        new Map(all.map((l) => [l.id, l])),
        tree,
      );
      expect(node?.location.id).toBe(cellar.id);
      expect(tree.byId.has(shelf.id)).toBe(false);
    }
    expect(await digest(a.db, garden.id)).toBe(await digest(b.db, garden.id));
  });

  it('gegenseitiges Verschieben erzeugt einen Zyklus, beide Geräte zeigen denselben Baum', async () => {
    const { a, b, garden, syncAll } = await twoDevices();
    const first = await createLocation(a.repo, garden.id, { name: 'Erster', parentId: null });
    const second = await createLocation(a.repo, garden.id, { name: 'Zweiter', parentId: null });
    await syncAll();
    await updateLocation(a.repo, garden.id, first.id, { parentId: second.id });
    await updateLocation(b.repo, garden.id, second.id, { parentId: first.id });
    await syncAll();
    const shapes = await Promise.all(
      [a, b].map(async (device) => {
        const tree = buildLocationTree(await device.db.storageLocations.toArray(), 'de');
        expect(tree.flat).toHaveLength(2);
        expect(tree.flat.filter((node) => node.cycleBroken)).toHaveLength(1);
        return tree.flat.map((node) => node.path.join('/'));
      }),
    );
    expect(shapes[0]).toEqual(shapes[1]);
    expect(await digest(a.db, garden.id)).toBe(await digest(b.db, garden.id));
  });

  it('Keimtest-Ergebnis gleichzeitig: spätere Angabe gewinnt, Konflikt sichtbar', async () => {
    const { a, b, garden, syncAll } = await twoDevices();
    const lot = await createLot(a.repo, garden.id, {
      label: 'Paprika',
      materialType: 'seed',
      unit: 'piece',
    });
    const test = await createGerminationTest(a.repo, garden.id, lot.id, {
      startedOn: day,
      tested: 10,
      germinated: null,
      days: null,
      conditions: null,
    });
    await syncAll();
    await updateGerminationTest(a.repo, garden.id, test.id, { germinated: 6 });
    await updateGerminationTest(b.repo, garden.id, test.id, { germinated: 7 });
    await syncAll();
    for (const device of [a, b]) {
      expect((await device.db.germinationTests.get(test.id))?.germinated).toBe(7);
    }
    expect((await a.db.conflicts.count()) + (await b.db.conflicts.count())).toBeGreaterThan(0);
  });
});

describe('Sicherung', () => {
  it('nimmt Lagerorte, Chargen, Bewegungen und Keimtests im Rundlauf mit', async () => {
    const { db, repo, garden } = await single('sicherung-bestand');
    const cellar = await createLocation(repo, garden.id, { name: 'Keller', parentId: null });
    const lot = await createLot(
      repo,
      garden.id,
      { label: 'Bohnen', materialType: 'seed', unit: 'piece', locationId: cellar.id },
      { amount: 30, approximate: false, occurredOn: day },
    );
    await createGerminationTest(repo, garden.id, lot.id, {
      startedOn: day,
      tested: 10,
      germinated: 9,
      days: 6,
      conditions: 'Küchenpapier, 22 °C',
    });
    const parsed = await readBackup((await exportBackup(db, { appVersion: 'test' })).blob);
    expect(parsed.preview.workspaces[0]?.items).toBe(4);
    const target = newDatabase('sicherung-bestand-ziel');
    databases.push(target);
    await restoreBackup(target, parsed);
    expect(await target.lots.get(lot.id)).toEqual(lot);
    expect(await stockOf(target, lot.id)).toMatchObject({ quantity: 30 });
    expect(await target.germinationTests.count()).toBe(1);
  });
});
