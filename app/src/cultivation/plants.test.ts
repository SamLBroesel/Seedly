import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, readBackup, restoreBackup } from '../data/backupFile';
import type { SeedlyDatabase } from '../data/db';
import { DomainError, type Repository } from '../data/repository';
import { createArea } from '../garden/actions';
import { createTask } from '../tasks/actions';
import { FakeProvider } from '../sync/fakeProvider';
import {
  closeAll,
  createDevice,
  digest,
  link,
  newDatabase,
  testRegistry,
  TestRepository,
  type VirtualDevice,
} from '../sync/testing';
import { addEvent, deleteEvent, deleteGroup, splitGroup, startCultivation } from './actions';
import { plantStates, summarizeGroups } from './lifecycle';
import { addPlants, deletePlant, plantsOfGroup, updatePlant } from './plants';

// 0.4 Schritt 3: Einzelpflanzen (E2) – Anzahl aus lebenden Pflanzen, Verlust, Ereignisse für
// einzelne Pflanzen, Aufteilen mit Pflanzen, gleichzeitiges Anlegen und Löschen, Sicherung.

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

const day = '2026-05-01';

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

async function summaryOf(db: SeedlyDatabase, ws: string, groupId: string) {
  const [groups, events, plants] = await Promise.all([
    db.cultivationGroups.where('workspaceId').equals(ws).toArray(),
    db.cultivationEvents.where('workspaceId').equals(ws).toArray(),
    db.individualPlants.where('workspaceId').equals(ws).toArray(),
  ]);
  return summarizeGroups(groups, events, plants).get(groupId);
}

async function statesOf(db: SeedlyDatabase, ws: string) {
  const [events, plants] = await Promise.all([
    db.cultivationEvents.where('workspaceId').equals(ws).toArray(),
    db.individualPlants.where('workspaceId').equals(ws).toArray(),
  ]);
  return plantStates(
    plants.filter((plant) => plant.deletedAt === null),
    events,
  );
}

async function tomatoes(repo: Repository, ws: string, count = 5) {
  return startCultivation(repo, ws, {
    plantRef: 'system:tomato',
    label: null,
    areaId: null,
    start: 'sow-indoor',
    occurredOn: '2026-03-01',
    count,
    approximate: false,
    lotId: null,
    lotAmount: null,
    note: null,
  });
}

describe('Einzelpflanzen auf einem Gerät', () => {
  it('einzeln führen: nummerierte Pflanzen, Anzahl aus den lebenden Pflanzen', async () => {
    const { db, repo, ws } = await single('plants-basic');
    const group = await tomatoes(repo, ws, 8);
    expect(await summaryOf(db, ws, group.id)).toMatchObject({ count: 8, plants: null });
    const plants = await addPlants(repo, ws, group.id, 3);
    expect(plants.map((plant) => plant.number)).toEqual([1, 2, 3]);
    expect(await summaryOf(db, ws, group.id)).toMatchObject({
      count: 3,
      approximate: false,
      status: 'sown',
      plants: { alive: 3, lost: 0, closed: 0 },
    });
    // Weitere Pflanzen zählen weiter.
    const more = await addPlants(repo, ws, group.id, 2);
    expect(more.map((plant) => plant.number)).toEqual([4, 5]);
    expect((await summaryOf(db, ws, group.id))?.count).toBe(5);
  });

  it('höchstens 100 Pflanzen je Gruppe', async () => {
    const { repo, ws } = await single('plants-max');
    const group = await tomatoes(repo, ws);
    expect(await code(addPlants(repo, ws, group.id, 101))).toBe('invalid');
    await addPlants(repo, ws, group.id, 99);
    expect(await code(addPlants(repo, ws, group.id, 2))).toBe('invalid');
    expect(await code(addPlants(repo, ws, group.id, 1))).toBe('ok');
  });

  it('Verlust einer Pflanze verringert die Anzahl; Löschen des Verlusts nimmt es zurück', async () => {
    const { db, repo, ws } = await single('plants-loss');
    const group = await tomatoes(repo, ws);
    const [one, two] = await addPlants(repo, ws, group.id, 3);
    // Verlust ohne Auswahl ist bei einzeln geführten Gruppen nicht eindeutig.
    expect(
      await code(addEvent(repo, ws, group.id, { kind: 'loss', occurredOn: day, count: 1 })),
    ).toBe('invalid');
    const loss = await addEvent(repo, ws, group.id, {
      kind: 'loss',
      occurredOn: day,
      plantIds: [two?.id ?? ''],
    });
    expect(loss).toMatchObject({ count: 1, plantIds: [two?.id] });
    expect(await summaryOf(db, ws, group.id)).toMatchObject({
      count: 2,
      plants: { alive: 2, lost: 1, closed: 0 },
    });
    expect((await statesOf(db, ws)).get(two?.id ?? '')).toEqual({ status: 'lost', since: day });
    // Eine verlorene Pflanze kann nicht noch einmal verloren gehen.
    expect(
      await code(
        addEvent(repo, ws, group.id, { kind: 'loss', occurredOn: day, plantIds: [two?.id ?? ''] }),
      ),
    ).toBe('invalid');
    await deleteEvent(repo, ws, loss.id);
    expect((await summaryOf(db, ws, group.id))?.count).toBe(3);
    // Verlust aller Pflanzen nennt sie trotzdem einzeln (die Gruppe bleibt bestehen).
    const all = (await plantsOfGroup(repo, ws, group.id)).map((plant) => plant.id);
    const total = await addEvent(repo, ws, group.id, {
      kind: 'loss',
      occurredOn: day,
      plantIds: all,
    });
    expect(total.plantIds).toHaveLength(3);
    expect(await summaryOf(db, ws, group.id)).toMatchObject({ count: 0, status: 'sown' });
    expect(one).toBeDefined();
  });

  it('Ereignis für einzelne Pflanzen lässt Aufgaben und Status der Gruppe unberührt', async () => {
    const { db, repo, ws } = await single('plants-events');
    const group = await tomatoes(repo, ws);
    const [one, two] = await addPlants(repo, ws, group.id, 3);
    const task = await createTask(repo, ws, {
      title: null,
      kind: 'water',
      groupId: group.id,
      areaId: null,
      due: day,
    });
    const partial = await addEvent(repo, ws, group.id, {
      kind: 'water',
      occurredOn: day,
      plantIds: [one?.id ?? ''],
    });
    expect(partial.plantIds).toEqual([one?.id]);
    expect((await db.tasks.get(task.id))?.status).toBe('planned');
    // Abschluss einer Pflanze schließt nicht die Gruppe.
    await addEvent(repo, ws, group.id, {
      kind: 'close',
      occurredOn: day,
      plantIds: [two?.id ?? ''],
    });
    expect(await summaryOf(db, ws, group.id)).toMatchObject({
      status: 'sown',
      count: 2,
      plants: { alive: 2, lost: 0, closed: 1 },
    });
    // Alle lebenden Pflanzen gewählt: gilt für die Gruppe und erledigt die Aufgabe.
    const living = (await plantsOfGroup(repo, ws, group.id))
      .filter((plant) => plant.id !== two?.id)
      .map((plant) => plant.id);
    const whole = await addEvent(repo, ws, group.id, {
      kind: 'water',
      occurredOn: day,
      plantIds: living,
    });
    expect(whole.plantIds).toBeUndefined();
    expect((await db.tasks.get(task.id))?.status).toBe('done');
    // Aussaat und Keimung gelten nur für die Gruppe.
    expect(
      await code(
        addEvent(repo, ws, group.id, {
          kind: 'germination',
          occurredOn: day,
          count: 1,
          plantIds: [one?.id ?? ''],
        }),
      ),
    ).toBe('invalid');
    // Abschluss der Gruppe schließt alle Pflanzen ab.
    await addEvent(repo, ws, group.id, { kind: 'close', occurredOn: '2026-10-01' });
    expect(await summaryOf(db, ws, group.id)).toMatchObject({
      status: 'closed',
      count: 0,
      plants: { alive: 0, lost: 0, closed: 3 },
    });
  });

  it('Auspflanzen einzelner Pflanzen setzt deren Fläche, nicht die der Gruppe', async () => {
    const { db, repo, ws } = await single('plants-area');
    const bed = await createArea(repo, ws, { name: 'Beet 1', parentId: null, kind: 'bed' });
    const pot = await createArea(repo, ws, { name: 'Kübel', parentId: null, kind: 'container' });
    const group = await tomatoes(repo, ws);
    const [one, two] = await addPlants(repo, ws, group.id, 2);
    await addEvent(repo, ws, group.id, {
      kind: 'plant-out',
      occurredOn: day,
      areaId: pot.id,
      plantIds: [one?.id ?? ''],
    });
    expect((await db.individualPlants.get(one?.id ?? ''))?.areaId).toBe(pot.id);
    expect((await db.cultivationGroups.get(group.id))?.areaId).toBeNull();
    await addEvent(repo, ws, group.id, {
      kind: 'plant-out',
      occurredOn: day,
      areaId: bed.id,
      plantIds: [one?.id ?? '', two?.id ?? ''],
    });
    expect((await db.cultivationGroups.get(group.id))?.areaId).toBe(bed.id);
    await updatePlant(repo, ws, two?.id ?? '', { name: '  Ochsenherz  ', areaId: null });
    expect(await db.individualPlants.get(two?.id ?? '')).toMatchObject({
      name: 'Ochsenherz',
      areaId: null,
    });
  });

  it('Aufteilen nimmt ausgewählte Pflanzen mit; Löschen der neuen Gruppe gibt sie zurück', async () => {
    const { db, repo, ws } = await single('plants-split');
    const bed = await createArea(repo, ws, { name: 'Beet 2', parentId: null, kind: 'bed' });
    const group = await tomatoes(repo, ws);
    const plants = await addPlants(repo, ws, group.id, 4);
    const [, two, , four] = plants;
    await updatePlant(repo, ws, two?.id ?? '', { areaId: bed.id });
    expect(
      await code(splitGroup(repo, ws, group.id, { count: 2, areaId: null, occurredOn: day })),
    ).toBe('invalid');
    const target = await splitGroup(repo, ws, group.id, {
      count: 0,
      areaId: bed.id,
      occurredOn: day,
      plantIds: [two?.id ?? '', four?.id ?? ''],
    });
    expect((await summaryOf(db, ws, group.id))?.count).toBe(2);
    expect((await summaryOf(db, ws, target.id))?.count).toBe(2);
    expect((await plantsOfGroup(repo, ws, target.id)).map((plant) => plant.number)).toEqual([2, 4]);
    // Mit Zielfläche gilt die Fläche der neuen Gruppe.
    expect((await db.individualPlants.get(two?.id ?? ''))?.areaId).toBeNull();
    // Neue Pflanzen der Zielgruppe überspringen die übernommenen Nummern.
    const added = await addPlants(repo, ws, target.id, 2);
    expect(added.map((plant) => plant.number)).toEqual([1, 3]);
    // In der Herkunftsgruppe werden die Nummern der umgezogenen Pflanzen nicht neu vergeben.
    const again = await addPlants(repo, ws, group.id, 1);
    expect(again.map((plant) => plant.number)).toEqual([5]);

    await deleteGroup(repo, ws, target.id);
    expect((await plantsOfGroup(repo, ws, group.id)).map((plant) => plant.number)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    // Die in der gelöschten Gruppe angelegten Pflanzen sind mit gelöscht.
    for (const plant of added) {
      expect((await db.individualPlants.get(plant.id))?.deletedAt).not.toBeNull();
    }
    expect((await summaryOf(db, ws, group.id))?.count).toBe(5);
  });

  it('Pflanze löschen und Gruppe löschen', async () => {
    const { db, repo, ws } = await single('plants-delete');
    const group = await tomatoes(repo, ws);
    const [one] = await addPlants(repo, ws, group.id, 2);
    await deletePlant(repo, ws, one?.id ?? '');
    expect((await summaryOf(db, ws, group.id))?.count).toBe(1);
    // Gelöschte Nummern werden nicht wieder vergeben.
    expect((await addPlants(repo, ws, group.id, 1)).map((plant) => plant.number)).toEqual([3]);
    // Ohne Pflanzen zählt die Gruppe wieder nach Ereignissen.
    for (const plant of await plantsOfGroup(repo, ws, group.id)) {
      await deletePlant(repo, ws, plant.id);
    }
    expect(await summaryOf(db, ws, group.id)).toMatchObject({ count: 5, plants: null });
    await addPlants(repo, ws, group.id, 2);
    await deleteGroup(repo, ws, group.id);
    expect(
      (await db.individualPlants.where('groupId').equals(group.id).toArray()).every(
        (plant) => plant.deletedAt !== null,
      ),
    ).toBe(true);
  });

  it('Sicherung enthält Einzelpflanzen und den Pflanzenbezug der Ereignisse', async () => {
    const { db, repo, ws } = await single('plants-backup');
    const group = await tomatoes(repo, ws);
    const [one] = await addPlants(repo, ws, group.id, 2);
    await addEvent(repo, ws, group.id, {
      kind: 'harvest',
      occurredOn: day,
      amount: 3,
      unit: 'piece',
      plantIds: [one?.id ?? ''],
    });
    const parsed = await readBackup((await exportBackup(db, { appVersion: 'test' })).blob);
    expect(parsed.data.entities.individualPlant).toHaveLength(2);
    const target = newDatabase('plants-backup-target');
    databases.push(target);
    await restoreBackup(target, parsed, { registry: testRegistry });
    const events = await target.cultivationEvents.where('groupId').equals(group.id).toArray();
    expect(events.find((event) => event.kind === 'harvest')?.plantIds).toEqual([one?.id]);
    expect((await summaryOf(target, ws, group.id))?.count).toBe(2);
  });
});

describe('Einzelpflanzen über zwei Geräte', () => {
  async function twoDevices() {
    const provider = new FakeProvider();
    const dbA = newDatabase('plants-A');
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

  it('gleichzeitig einzeln geführt: dieselben Pflanzen, keine doppelte Anzahl', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const group = await tomatoes(a.repo, ws);
    await syncAll();
    await addPlants(a.repo, ws, group.id, 4);
    await addPlants(b.repo, ws, group.id, 5);
    await syncAll();
    for (const device of [a, b]) {
      expect((await plantsOfGroup(device.repo, ws, group.id)).map((p) => p.number)).toEqual([
        1, 2, 3, 4, 5,
      ]);
      expect((await summaryOf(device.db, ws, group.id))?.count).toBe(5);
    }
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });

  it('gleichzeitig gelöscht und angelegt, Verlust und Aufteilen: gleicher Stand', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const group = await tomatoes(a.repo, ws);
    const [one, two, three] = await addPlants(a.repo, ws, group.id, 3);
    await syncAll();
    // A löscht Nr. 1 und teilt Nr. 2 ab; B erfasst den Verlust von Nr. 2 und legt Nr. 4 an.
    await deletePlant(a.repo, ws, one?.id ?? '');
    const target = await splitGroup(a.repo, ws, group.id, {
      count: 0,
      areaId: null,
      occurredOn: day,
      plantIds: [two?.id ?? ''],
    });
    await addEvent(b.repo, ws, group.id, {
      kind: 'loss',
      occurredOn: day,
      plantIds: [two?.id ?? ''],
    });
    await addPlants(b.repo, ws, group.id, 1);
    await syncAll();
    for (const device of [a, b]) {
      const plants = await plantsOfGroup(device.repo, ws, group.id);
      expect(plants.map((plant) => plant.number)).toEqual([3, 4]);
      expect((await summaryOf(device.db, ws, group.id))?.count).toBe(2);
      // Nr. 2 ist umgezogen und verloren: Die neue Gruppe zählt sie nicht.
      expect(await summaryOf(device.db, ws, target.id)).toMatchObject({
        count: 0,
        plants: { alive: 0, lost: 1, closed: 0 },
      });
      expect((await statesOf(device.db, ws)).get(three?.id ?? '')?.status).toBe('alive');
    }
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });

  it('Pflanzenbezug kommt auf dem anderen Gerät an', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const group = await tomatoes(a.repo, ws);
    const [one] = await addPlants(a.repo, ws, group.id, 2);
    await addEvent(a.repo, ws, group.id, {
      kind: 'prune',
      occurredOn: day,
      plantIds: [one?.id ?? ''],
    });
    await syncAll();
    const events = await b.db.cultivationEvents.where('groupId').equals(group.id).toArray();
    expect(events.find((event) => event.kind === 'prune')?.plantIds).toEqual([one?.id]);
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });
});
