import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, readBackup } from '../data/backupFile';
import type { SeedlyDatabase } from '../data/db';
import { DomainError } from '../data/repository';
import { buildTree, effectiveNode } from '../data/tree';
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
import { createArea, deleteArea, updateArea } from './actions';
import { areaSize } from './model';

// 0.3 Schritt 1: Gärten und Flächen – Schreibaktionen, Baum, Abgleich über zwei Geräte.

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
  const ws = await repo.createWorkspace('Garten');
  return { db, repo, ws: ws.id };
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

async function treeOf(db: SeedlyDatabase, ws: string) {
  const all = await db.gardenAreas.where('workspaceId').equals(ws).toArray();
  return { tree: buildTree(all, 'de'), all: new Map(all.map((area) => [area.id, area])) };
}

describe('Gärten und Flächen auf einem Gerät', () => {
  it('Garten mit verschachtelten Flächen, Angaben und Fläche in m²', async () => {
    const { db, repo, ws } = await single('area-basic');
    const garden = await createArea(repo, ws, { name: 'Hausgarten', kind: 'garden' });
    const bed = await createArea(repo, ws, {
      name: 'Beet 1',
      kind: 'bed',
      parentId: garden.id,
      lengthM: 2.5,
      widthM: 1.2,
      light: 'sun',
    });
    await createArea(repo, ws, { name: 'Ecke', kind: 'other', parentId: bed.id });
    const pot = await createArea(repo, ws, {
      name: 'Kübel',
      kind: 'container',
      parentId: garden.id,
      volumeL: 40,
      sheltered: true,
    });
    expect(areaSize(bed)).toBe(3);
    expect(pot.volumeL).toBe(40);
    const { tree } = await treeOf(db, ws);
    expect(tree.flat.map((node) => node.path.join(' / '))).toEqual([
      'Hausgarten',
      'Hausgarten / Beet 1',
      'Hausgarten / Beet 1 / Ecke',
      'Hausgarten / Kübel',
    ]);
  });

  it('ungültige Angaben und Verschieben in sich selbst werden abgelehnt', async () => {
    const { repo, ws } = await single('area-invalid');
    expect(await fail(createArea(repo, ws, { name: ' ', kind: 'bed' }))).toBe('invalid');
    expect(await fail(createArea(repo, ws, { name: 'Beet', kind: 'bed', lengthM: -1 }))).toBe(
      'invalid',
    );
    const a = await createArea(repo, ws, { name: 'A', kind: 'garden' });
    const b = await createArea(repo, ws, { name: 'B', kind: 'bed', parentId: a.id });
    expect(await fail(updateArea(repo, ws, a.id, { parentId: b.id }))).toBe('invalid');
    expect(await fail(updateArea(repo, ws, a.id, { parentId: a.id }))).toBe('invalid');
    await deleteArea(repo, ws, b.id);
    expect(await fail(createArea(repo, ws, { name: 'C', kind: 'bed', parentId: b.id }))).toBe(
      'deleted',
    );
    expect(await fail(updateArea(repo, ws, b.id, { name: 'B2' }))).toBe('deleted');
  });

  it('Löschen: Unterflächen wandern zur übergeordneten Fläche', async () => {
    const { db, repo, ws } = await single('area-delete');
    const garden = await createArea(repo, ws, { name: 'Garten', kind: 'garden' });
    const house = await createArea(repo, ws, {
      name: 'Gewächshaus',
      kind: 'greenhouse',
      parentId: garden.id,
    });
    await createArea(repo, ws, { name: 'Tisch', kind: 'other', parentId: house.id });
    await deleteArea(repo, ws, house.id);
    const { tree } = await treeOf(db, ws);
    expect(tree.flat.map((node) => node.path.join(' / '))).toEqual(['Garten', 'Garten / Tisch']);
  });

  it('Sicherung enthält Gärten und Flächen', async () => {
    const { db, repo, ws } = await single('area-backup');
    await createArea(repo, ws, { name: 'Balkon', kind: 'balcony' });
    const { blob } = await exportBackup(db, { appVersion: 'test' });
    const parsed = await readBackup(blob);
    expect(parsed.data.entities.gardenArea).toHaveLength(1);
  });
});

describe('Gärten und Flächen über zwei Geräte', () => {
  async function twoDevices() {
    const provider = new FakeProvider();
    const dbA = newDatabase('area-A');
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

  it('gleichzeitiges Verschieben über Kreuz: derselbe Baum ohne Zyklus auf beiden Geräten', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const x = await createArea(a.repo, ws, { name: 'X', kind: 'bed' });
    const y = await createArea(a.repo, ws, { name: 'Y', kind: 'bed' });
    await syncAll();
    await updateArea(a.repo, ws, x.id, { parentId: y.id });
    await updateArea(b.repo, ws, y.id, { parentId: x.id });
    await syncAll();
    const paths = [];
    for (const device of [a, b]) {
      const { tree } = await treeOf(device.db, ws);
      expect(tree.flat).toHaveLength(2);
      expect(tree.roots).toHaveLength(1);
      expect(tree.flat.filter((node) => node.cycleBroken)).toHaveLength(1);
      paths.push(tree.flat.map((node) => node.path.join(' / ')));
    }
    expect(paths[0]).toEqual(paths[1]);
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });

  it('Fläche in gleichzeitig gelöschtem Garten angelegt: erscheint beim Vorfahren', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const garden = await createArea(a.repo, ws, { name: 'Garten', kind: 'garden' });
    const part = await createArea(a.repo, ws, {
      name: 'Hinten',
      kind: 'other',
      parentId: garden.id,
    });
    await syncAll();
    await deleteArea(a.repo, ws, part.id);
    await createArea(b.repo, ws, { name: 'Beet 7', kind: 'bed', parentId: part.id });
    await syncAll();
    for (const device of [a, b]) {
      const { tree, all } = await treeOf(device.db, ws);
      const bed = tree.flat.find((node) => node.item.name === 'Beet 7');
      expect(bed?.path).toEqual(['Garten', 'Beet 7']);
      expect(effectiveNode(part.id, all, tree)?.item.id).toBe(garden.id);
    }
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });

  it('gleichzeitige Änderung von Name und Maßen: beide Felder kommen an', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const bed = await createArea(a.repo, ws, { name: 'Beet', kind: 'bed' });
    await syncAll();
    await updateArea(a.repo, ws, bed.id, { name: 'Kräuterbeet' });
    await updateArea(b.repo, ws, bed.id, { lengthM: 3, widthM: 1 });
    await syncAll();
    for (const device of [a, b]) {
      expect(await device.db.gardenAreas.get(bed.id)).toMatchObject({
        name: 'Kräuterbeet',
        lengthM: 3,
        widthM: 1,
      });
    }
  });
});
