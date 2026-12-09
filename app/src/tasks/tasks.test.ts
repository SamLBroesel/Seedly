import { afterEach, describe, expect, it } from 'vitest';
import { addEvent, deleteEvent, deleteGroup, startCultivation } from '../cultivation/actions';
import type { StartInput } from '../cultivation/actions';
import type { SeedlyDatabase } from '../data/db';
import { DomainError } from '../data/repository';
import type { ResolvedLibrary, ResolvedPlant } from '../library/resolve';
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
import { completeTask, createTask, setTaskSkipped, updateTask } from './actions';
import {
  agendaOf,
  plantsInStock,
  recommendationsFor,
  shiftMonth,
  tasksByDay,
  timingOf,
} from './calendar';
import { followUpTaskId, taskEventId, type FollowUpOptions } from './rules';
import { addDays, followUpOf, monthWindow, type PlantTimes } from './sequences';

// 0.3 Schritt 3: Aufgaben (C9), feste Abläufe (C2), Empfehlungen (C3).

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

const tomato: PlantTimes = {
  germinationDays: { min: 6, max: 12 },
  plantOut: [5, 6],
  harvest: [7, 8, 9],
  prickOutDays: null,
  plantOutDays: null,
  harvestDays: null,
};
const today = '2026-03-01';
const follow: FollowUpOptions = { today, times: tomato };

async function single(name: string) {
  const db = newDatabase(name);
  databases.push(db);
  const repo = new TestRepository(db);
  const ws = (await repo.createWorkspace('Garten')).id;
  return { db, repo, ws };
}

const sowing = (extra: Partial<StartInput> = {}): StartInput => ({
  plantRef: 'system:tomato',
  label: null,
  areaId: null,
  start: 'sow-indoor',
  occurredOn: today,
  count: 20,
  approximate: false,
  lotId: null,
  lotAmount: null,
  note: null,
  ...extra,
});

async function openTasks(db: SeedlyDatabase, groupId: string) {
  return (await db.tasks.where('groupId').equals(groupId).toArray()).filter(
    (task) => task.deletedAt === null && task.status === 'planned',
  );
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

describe('Abläufe (C2): Termine aus Keimdauer und Monatsangaben', () => {
  it('Monatsfenster: im laufenden Monat ab dem Tag, sonst ab Monatsanfang, über den Jahreswechsel', () => {
    expect(monthWindow([5, 6], '2026-05-20')).toEqual({ start: '2026-05-20', end: '2026-06-30' });
    expect(monthWindow([5, 6], '2026-03-02')).toEqual({ start: '2026-05-01', end: '2026-06-30' });
    expect(monthWindow([11, 12, 1, 2], '2026-12-10')).toEqual({
      start: '2026-12-10',
      end: '2027-02-28',
    });
    expect(monthWindow([3], '2026-07-01')).toEqual({ start: '2027-03-01', end: '2027-03-31' });
    expect(monthWindow([], '2026-07-01')).toBeNull();
    expect(monthWindow(null, '2026-07-01')).toBeNull();
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
  });

  it('Aussaat → Keimkontrolle nach Keimdauer, ohne Angabe 7–21 Tage', () => {
    const event = { id: 'e1', kind: 'sow-indoor' as const, occurredOn: today };
    expect(followUpOf(event, [], tomato)).toEqual({
      kind: 'germination',
      earliest: null,
      due: '2026-03-07',
      latest: '2026-03-13',
    });
    expect(followUpOf(event, [], null)).toMatchObject({ due: '2026-03-08', latest: '2026-03-22' });
  });

  it('Keimung → Pikieren (Vorkultur) bzw. Ernte (Direktsaat); Pikieren → Auspflanzen im Monat', () => {
    const sow = { id: 's', kind: 'sow-indoor' as const, occurredOn: today, deletedAt: null };
    const germ = { id: 'g', kind: 'germination' as const, occurredOn: '2026-03-08' };
    expect(followUpOf(germ, [sow], tomato)).toMatchObject({
      kind: 'prick-out',
      due: '2026-03-22',
      latest: '2026-04-05',
    });
    const direct = { ...sow, kind: 'sow-direct' as const };
    expect(followUpOf(germ, [direct], tomato)).toMatchObject({
      kind: 'harvest',
      due: '2026-07-01',
      latest: '2026-09-30',
    });
    const prick = { id: 'p', kind: 'prick-out' as const, occurredOn: '2026-03-25' };
    expect(followUpOf(prick, [sow], tomato)).toMatchObject({
      kind: 'plant-out',
      due: '2026-05-01',
      latest: '2026-06-30',
    });
    // ohne Monatsangabe kein Auspflanztermin
    expect(followUpOf(prick, [sow], { ...tomato, plantOut: null })).toBeNull();
  });

  it('nachgetragenes Ereignis vor einem späteren Schritt: keine Aufgabe', () => {
    const planted = {
      id: 'x',
      kind: 'plant-out' as const,
      occurredOn: '2026-05-10',
      deletedAt: null,
    };
    const germ = { id: 'g', kind: 'germination' as const, occurredOn: '2026-03-08' };
    expect(followUpOf(germ, [planted], tomato)).toBeNull();
  });
});

describe('Aufgaben am Anbau', () => {
  it('Aussaat legt die Keimkontrolle an (abgeleitete ID); Keimung erledigt sie und legt Pikieren an', async () => {
    const { db, repo, ws } = await single('task-chain');
    const group = await startCultivation(repo, ws, sowing(), follow);
    const [sow] = await db.cultivationEvents.where('groupId').equals(group.id).toArray();
    const [check] = await openTasks(db, group.id);
    expect(check).toMatchObject({
      id: await followUpTaskId(sow?.id ?? ''),
      kind: 'germination',
      due: '2026-03-07',
      latest: '2026-03-13',
      origin: 'sequence',
      sourceEventId: sow?.id,
    });
    const germ = await addEvent(
      repo,
      ws,
      group.id,
      { kind: 'germination', occurredOn: '2026-03-08', count: 18 },
      follow,
    );
    expect(await db.tasks.get(check?.id ?? '')).toMatchObject({
      status: 'done',
      eventId: germ.id,
      completedOn: '2026-03-08',
    });
    expect(await openTasks(db, group.id)).toMatchObject([{ kind: 'prick-out', due: '2026-03-22' }]);
  });

  it('Aufgabe erledigen legt das Ereignis an (einmalig) und die nächste Aufgabe', async () => {
    const { db, repo, ws } = await single('task-complete');
    const group = await startCultivation(repo, ws, sowing(), follow);
    const [check] = await openTasks(db, group.id);
    const id = check?.id ?? '';
    expect(await fail(completeTask(repo, ws, id, { occurredOn: '2026-03-09' }, follow))).toBe(
      'invalid',
    );
    await completeTask(repo, ws, id, { occurredOn: '2026-03-09', count: 15 }, follow);
    await completeTask(repo, ws, id, { occurredOn: '2026-03-10', count: 15 }, follow);
    const events = await db.cultivationEvents.where('groupId').equals(group.id).toArray();
    expect(events.map((event) => event.kind).sort()).toEqual(['germination', 'sow-indoor']);
    expect(events.find((event) => event.kind === 'germination')).toMatchObject({
      id: await taskEventId(id),
      occurredOn: '2026-03-09',
      count: 15,
    });
    expect(await db.tasks.get(id)).toMatchObject({ status: 'done', completedOn: '2026-03-09' });
    expect(await openTasks(db, group.id)).toMatchObject([{ kind: 'prick-out' }]);
  });

  it('Ereignis löschen: Folgeaufgabe entfällt, erledigte Aufgabe ist wieder offen', async () => {
    const { db, repo, ws } = await single('task-undo');
    const group = await startCultivation(repo, ws, sowing(), follow);
    const [check] = await openTasks(db, group.id);
    const germ = await addEvent(
      repo,
      ws,
      group.id,
      { kind: 'germination', occurredOn: '2026-03-08', count: 18 },
      follow,
    );
    await deleteEvent(repo, ws, germ.id);
    expect(await openTasks(db, group.id)).toMatchObject([{ id: check?.id, kind: 'germination' }]);
  });

  it('Abschluss überspringt offene Aufgaben, Gruppe löschen entfernt sie', async () => {
    const { db, repo, ws } = await single('task-close');
    const closed = await startCultivation(repo, ws, sowing(), follow);
    await addEvent(repo, ws, closed.id, { kind: 'close', occurredOn: '2026-03-03' });
    expect(await openTasks(db, closed.id)).toEqual([]);
    expect((await db.tasks.where('groupId').equals(closed.id).first())?.status).toBe('skipped');
    const deleted = await startCultivation(repo, ws, sowing(), follow);
    await deleteGroup(repo, ws, deleted.id);
    expect(await openTasks(db, deleted.id)).toEqual([]);
  });

  it('ohne Folgeaufgaben oder bei schon abgelaufenem Fenster: keine Aufgabe', async () => {
    const { db, repo, ws } = await single('task-none');
    const manual = await startCultivation(repo, ws, sowing());
    expect(await openTasks(db, manual.id)).toEqual([]);
    const old = await startCultivation(repo, ws, sowing({ occurredOn: '2026-01-01' }), follow);
    expect(await openTasks(db, old.id)).toEqual([]);
  });

  it('manuelle Aufgabe: Titel nötig ohne Gruppe, Fenster geprüft, verschieben, abwählen', async () => {
    const { db, repo, ws } = await single('task-manual');
    expect(
      await fail(
        createTask(repo, ws, {
          title: null,
          kind: 'other',
          groupId: null,
          areaId: null,
          due: today,
        }),
      ),
    ).toBe('invalid');
    expect(
      await fail(
        createTask(repo, ws, {
          title: 'Kompost',
          kind: 'other',
          groupId: null,
          areaId: null,
          due: today,
          latest: '2026-02-01',
        }),
      ),
    ).toBe('invalid');
    const task = await createTask(repo, ws, {
      title: 'Kompost umsetzen',
      kind: 'other',
      groupId: null,
      areaId: null,
      due: today,
      latest: '2026-03-10',
    });
    await updateTask(repo, ws, task.id, { due: '2026-03-20' });
    expect(await db.tasks.get(task.id)).toMatchObject({ due: '2026-03-20', latest: null });
    await setTaskSkipped(repo, ws, task.id, true);
    expect((await db.tasks.get(task.id))?.status).toBe('skipped');
    await completeTask(repo, ws, task.id, { occurredOn: '2026-03-21' });
    expect(await db.tasks.get(task.id)).toMatchObject({ status: 'done', eventId: null });
  });
});

describe('Aufgaben über zwei Geräte', () => {
  it('dieselbe Aufgabe auf zwei Geräten erledigt: ein Ereignis, eine Folgeaufgabe', async () => {
    const provider = new FakeProvider();
    const dbA = newDatabase('task-A');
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
    const group = await startCultivation(a.repo, ws, sowing(), follow);
    await syncAll();
    const [check] = await openTasks(b.db, group.id);
    const id = check?.id ?? '';
    await completeTask(a.repo, ws, id, { occurredOn: '2026-03-08', count: 18 }, follow);
    await completeTask(b.repo, ws, id, { occurredOn: '2026-03-09', count: 17 }, follow);
    await syncAll();
    for (const device of [a, b]) {
      const events = await device.db.cultivationEvents.where('groupId').equals(group.id).toArray();
      expect(events.filter((event) => event.kind === 'germination')).toHaveLength(1);
      expect(await openTasks(device.db, group.id)).toMatchObject([{ kind: 'prick-out' }]);
      expect((await device.db.tasks.get(id))?.status).toBe('done');
    }
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });
});

describe('Kalender und Empfehlungen (C3)', () => {
  const task = (id: string, due: string, latest: string | null = null) => ({ id, due, latest });

  it('überfällig, heute, anstehend; Monatsansicht nach Tag', () => {
    expect(timingOf(task('a', '2026-03-01'), today)).toBe('today');
    expect(timingOf(task('a', '2026-02-20', '2026-03-05'), today)).toBe('today');
    expect(timingOf(task('a', '2026-02-20', '2026-02-28'), today)).toBe('overdue');
    expect(timingOf(task('a', '2026-03-02'), today)).toBe('upcoming');
    const agenda = agendaOf(
      [task('c', '2026-03-20'), task('b', '2026-05-01'), task('a', '2026-02-01')],
      today,
      '2026-03-31',
    );
    expect(agenda.overdue.map((entry) => entry.id)).toEqual(['a']);
    expect(agenda.upcoming.map((entry) => entry.id)).toEqual(['c']);
    const days = tasksByDay([task('x', '2026-03-05'), task('y', '2026-04-01')], '2026-03');
    expect([...days.keys()]).toEqual(['2026-03-05']);
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('Empfehlungen je Monat nur mit Bestand, Schalter für alle', () => {
    const plant = (ref: string, values: Partial<ResolvedPlant['values']>) =>
      ({
        ref,
        values: { sowIndoors: null, sowOutdoors: null, plantOut: null, ...values },
      }) as ResolvedPlant;
    const library = {
      list: [
        plant('system:tomato', { sowIndoors: [2, 3], plantOut: [5] }),
        plant('system:carrot', { sowOutdoors: [3, 4, 5] }),
        plant('system:leek', { sowIndoors: [1] }),
      ],
    } as unknown as ResolvedLibrary;
    const stocked = plantsInStock([
      { plantRef: 'system:tomato', quantity: 10, deleted: false },
      { plantRef: 'system:carrot', quantity: 0, deleted: false },
      { plantRef: 'system:leek', quantity: null, deleted: true },
    ]);
    expect([...stocked]).toEqual(['system:tomato']);
    expect(recommendationsFor(3, library, stocked, false)).toMatchObject([
      { plant: { ref: 'system:tomato' }, kinds: ['sow-indoor'], inStock: true },
    ]);
    expect(
      recommendationsFor(3, library, stocked, true).map((entry) => [entry.plant.ref, entry.kinds]),
    ).toEqual([
      ['system:tomato', ['sow-indoor']],
      ['system:carrot', ['sow-direct']],
    ]);
    expect(recommendationsFor(5, library, stocked, false)[0]?.kinds).toEqual(['plant-out']);
  });
});
