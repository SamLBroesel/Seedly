import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { listSnapshots, readSnapshot } from './backup';
import { currentDatabaseVersion } from './db';
import { initDatabase, type DatabaseState } from './instance';
import { buildV1Fixture, seedV1Database } from './testing/seedV1';
import { FakeProvider } from '../sync/fakeProvider';
import { createDevice } from '../sync/testing';

// P04: Update einer deployten v1-Datenbank auf v2, inklusive Fehlerpfaden.
// Beispieldaten: 1 Arbeitsbereich, 1 Charge, 2 Bewegungen, 4 Operationen, 1 Gerätezeile = 9 Datensätze.
let counter = 0;
const names: string[] = [];
const ready: DatabaseState[] = [];

function freshName() {
  const name = `p04-${(counter += 1)}`;
  names.push(name);
  return name;
}

afterEach(async () => {
  for (const state of ready.splice(0)) {
    if (state.status === 'ready') state.repository.db.close();
  }
  for (const name of names.splice(0)) {
    await Dexie.delete(name);
    await Dexie.delete(`${name}-backups`);
  }
});

/** Liest die Datenbank roh in der gespeicherten Version, ohne Schema und ohne Migration. */
async function readRaw(name: string) {
  const db = new Dexie(name);
  await db.open();
  try {
    const tables: Record<string, unknown[]> = {};
    for (const table of db.tables) tables[table.name] = await table.toArray();
    return { version: db.verno, tables };
  } finally {
    db.close();
  }
}

async function init(name: string, extra: Partial<Parameters<typeof initDatabase>[0]> = {}) {
  const state = await initDatabase({ name, appVersion: 'test', ...extra });
  ready.push(state);
  return state;
}

describe('P04: Migration v1 → aktuelle Version', () => {
  it('legt eine neue Datenbank ohne Migration und ohne Sicherung an', async () => {
    const name = freshName();
    const state = await init(name);
    expect(state).toMatchObject({
      status: 'ready',
      version: currentDatabaseVersion,
      migratedFrom: null,
      snapshot: null,
    });
    expect(await listSnapshots(name)).toEqual([]);
  });

  it('übernimmt v1-Daten verlustfrei und sichert vorher', async () => {
    const name = freshName();
    const fixture = buildV1Fixture();
    await seedV1Database({ name, rows: fixture });

    const state = await init(name);
    if (state.status !== 'ready') throw new Error(JSON.stringify(state));
    expect(state).toMatchObject({ version: currentDatabaseVersion, migratedFrom: 1 });
    expect(state.snapshot).toMatchObject({
      fromVersion: 1,
      toVersion: currentDatabaseVersion,
      rowCount: 9,
    });

    const repo = state.repository;
    const [view] = await repo.listLots('019af7a0-0000-7000-8000-000000000001');
    expect(view?.lot.name).toBe('Migrationstest');
    expect(view?.stock.quantity).toBe(70);
    const movements = await repo.listMovements(view?.lot.id ?? '');
    expect(movements.map((m) => [m.direction, m.amount]).sort()).toEqual([
      ['in', 100],
      ['out', 30],
    ]);

    // Outbox-Operationen bleiben unverändert (v1); neue Operationen sind v2 und zählen weiter.
    const outbox = await repo.db.outbox.orderBy('deviceSeq').toArray();
    expect(outbox.map((op) => op.schemaVersion)).toEqual([1, 1, 1, 1]);
    expect(outbox[3]?.payload).toHaveProperty('quantity', -30);
    await repo.addMovement({
      lotId: view?.lot.id ?? '',
      direction: 'out',
      amount: 5,
      reason: 'outbound',
    });
    const latest = await repo.db.outbox.orderBy('deviceSeq').last();
    expect(latest).toMatchObject({ deviceSeq: 5, schemaVersion: 2 });
    expect((await repo.outboxSummary()).deviceId).toBe('019af7a0-0000-7000-8000-0000000000d1');

    // Sicherung enthält den unveränderten v1-Stand.
    const snapshot = await readSnapshot(name, state.snapshot?.id ?? '');
    expect(snapshot?.tables).toEqual(fixture);
  });

  it('bricht eine fehlschlagende Migration ab und lässt v1 vollständig erhalten', async () => {
    const name = freshName();
    const fixture = buildV1Fixture({ corrupt: true });
    await seedV1Database({ name, rows: fixture });

    const state = await init(name);
    expect(state).toMatchObject({ status: 'failed', reason: 'migration', storedVersion: 1 });
    if (state.status !== 'failed') return;
    expect(state.snapshot).toMatchObject({ fromVersion: 1, rowCount: 9 });

    const raw = await readRaw(name);
    expect(raw.version).toBe(1);
    expect(raw.tables).toEqual(fixture);

    // Ein erneuter Start versucht es wieder, ohne Daten zu verlieren.
    const again = await init(name);
    expect(again).toMatchObject({ status: 'failed', reason: 'migration' });
    expect((await readRaw(name)).tables).toEqual(fixture);
    expect(await listSnapshots(name)).toHaveLength(2);
  });

  it('migriert nicht, wenn die Sicherung fehlschlägt', async () => {
    const name = freshName();
    const fixture = buildV1Fixture();
    await seedV1Database({ name, rows: fixture });

    const state = await init(name, {
      snapshot: () => Promise.reject(new Error('Speicher voll (simuliert)')),
    });
    expect(state).toMatchObject({ status: 'failed', reason: 'backup', storedVersion: 1 });
    const raw = await readRaw(name);
    expect(raw.version).toBe(1);
    expect(raw.tables).toEqual(fixture);
  });

  it('öffnet keine Datenbank aus einer neueren App-Version', async () => {
    const name = freshName();
    const future = new Dexie(name);
    future.version(99).stores({ things: 'id' });
    await future.open();
    await future.table('things').put({ id: 'x' });
    future.close();

    const state = await init(name);
    expect(state).toMatchObject({ status: 'failed', reason: 'newer-version', storedVersion: 99 });
    expect((await readRaw(name)).tables).toEqual({ things: [{ id: 'x' }] });
  });

  it('meldet anderen Tabs eine neuere Version', async () => {
    const name = freshName();
    let outdated = false;
    const state = await init(name, { onOutdated: () => (outdated = true) });
    expect(state.status).toBe('ready');
    const newer = new Dexie(name);
    newer.version(9).stores({ extra: 'id' });
    await newer.open();
    newer.close();
    expect(outdated).toBe(true);
  });
});

describe('v4: Feldversionen für Altdaten', () => {
  const workspaceId = '019af7a0-0000-7000-8000-000000000001';
  const lotId = '019af7a0-0000-7000-8000-000000000002';

  it('trägt Versionen aus der Outbox nach, ohne Bewegungen', async () => {
    const name = freshName();
    const fixture = buildV1Fixture();
    await seedV1Database({ name, rows: fixture });
    const state = await init(name);
    if (state.status !== 'ready') throw new Error(JSON.stringify(state));
    const db = state.repository.db;
    const hlcOf = (seq: number) => (fixture.outbox?.[seq - 1] as { hlc?: string } | undefined)?.hlc;
    expect((await db.versions.get(`workspace:${workspaceId}`))?.fields).toMatchObject({
      name: hlcOf(1),
    });
    expect((await db.versions.get(`lot:${lotId}`))?.fields).toMatchObject({
      name: hlcOf(2),
      unit: hlcOf(2),
    });
    expect(await db.versions.count()).toBe(2);
  });

  it('synchronisiert migrierte Daten ohne Scheinkonflikte', async () => {
    const name = freshName();
    await seedV1Database({ name, rows: buildV1Fixture() });
    const state = await init(name);
    if (state.status !== 'ready') throw new Error(JSON.stringify(state));
    const provider = new FakeProvider();
    const a = createDevice({ name: 'alt', provider, workspaceId, db: state.repository.db });
    const b = createDevice({ name: 'neu', provider, workspaceId });
    try {
      expect((await a.engine.sync()).status).toBe('ok');
      expect((await b.engine.sync()).appliedOperations).toBe(4);
      await b.repo.renameLot(lotId, 'Von B');
      await a.repo.addMovement({ lotId, direction: 'out', amount: 5, reason: 'outbound' });
      await b.engine.sync();
      const result = await a.engine.sync();
      expect(result).toMatchObject({ status: 'ok', conflicts: [] });
      await b.engine.sync();
      for (const device of [a, b]) {
        const [view] = await device.repo.listLots(workspaceId);
        expect(view).toMatchObject({ lot: { name: 'Von B' }, stock: { quantity: 65 } });
        expect(await device.repo.listOpenConflicts(workspaceId)).toEqual([]);
      }
    } finally {
      b.db.close();
      await b.db.delete();
    }
  });
});
