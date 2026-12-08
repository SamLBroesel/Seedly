import { afterEach, describe, expect, it } from 'vitest';
import { currentDatabaseVersion } from '../data/db';
import { FakeProvider } from './fakeProvider';
import { packPath, snapshotPath } from './format';
import { memoryLock } from './lock';
import { seededRandom } from './random';
import {
  closeAll,
  createDevice,
  digest,
  link,
  newDatabase,
  TestRepository,
  testRegistry,
  type VirtualDevice,
} from './testing';

// Sync-Szenarien P07–P10, P13, P15 aus Phase 0, übertragen auf das Produkt (Test-Entitäten:
// Notiz mit Löschmarkierung, unveränderliche Buchung). Jedes Gerät hat eine eigene IndexedDB und
// eine versetzte Uhr; der Ablauf ist deterministisch.

let devices: VirtualDevice[] = [];
afterEach(async () => {
  await closeAll(devices);
  devices = [];
});

function device(...args: Parameters<typeof createDevice>) {
  const created = createDevice(...args);
  devices.push(created);
  return created;
}

/** A legt Arbeitsbereich, Notiz und Anfangsbestand an; B tritt per Sync bei. */
async function twoDevices(options: { initial?: number; provider?: FakeProvider } = {}) {
  const provider = options.provider ?? new FakeProvider();
  const dbA = newDatabase('A');
  const ws = await new TestRepository(dbA, {
    now: () => Date.UTC(2026, 11, 8, 7, 0, 0),
    entities: testRegistry,
  }).createWorkspace('Garten');
  const a = device({ name: 'A', provider, workspaceId: ws.id, clockOffset: 0, db: dbA });
  const b = device({ name: 'B', provider, workspaceId: ws.id, clockOffset: 7_000 });
  await link(a.db, ws.id);
  await link(b.db, ws.id);
  const note = await a.repo.createNote(ws.id, 'Tomate', 'Ochsenherz');
  await a.repo.addEntry(ws.id, options.initial ?? 100);
  expect((await a.engine.sync()).status).toBe('ok');
  expect((await b.engine.sync()).status).toBe('ok');
  return { provider, a, b, ws, note };
}

async function join(provider: FakeProvider, workspaceId: string, name: string, clockOffset = 0) {
  const joined = device({ name, provider, workspaceId, clockOffset });
  await link(joined.db, workspaceId);
  return joined;
}

async function expectConverged(workspaceId: string, ...all: VirtualDevice[]) {
  const [first, ...rest] = await Promise.all(all.map((d) => digest(d.db, workspaceId)));
  for (const other of rest) expect(other).toBe(first);
}

describe('P07 Gerätesync', () => {
  it('A erstellt, B lädt; B ändert, A erhält die Änderung; gleicher Zustand', async () => {
    const { a, b, ws, note } = await twoDevices();
    expect(await b.repo.total(ws.id)).toBe(100);
    expect((await b.db.workspaces.get(ws.id))?.name).toBe('Garten');
    await expectConverged(ws.id, a, b);

    await b.repo.renameWorkspace(ws.id, 'Garten am Haus');
    await b.repo.editNote(ws.id, note.id, { title: 'Tomate Ochsenherz' });
    await b.repo.addEntry(ws.id, -10);
    expect((await b.engine.sync()).uploadedOperations).toBe(3);
    const result = await a.engine.sync();
    expect(result).toMatchObject({ status: 'ok', appliedOperations: 3, conflicts: [] });

    expect((await a.db.workspaces.get(ws.id))?.name).toBe('Garten am Haus');
    expect((await a.repo.note(note.id))?.title).toBe('Tomate Ochsenherz');
    expect(await a.repo.total(ws.id)).toBe(90);
    await expectConverged(ws.id, a, b);
  });

  it('ein weiterer Lauf ohne Änderungen überträgt nichts', async () => {
    const { a, b } = await twoDevices();
    expect(await a.engine.sync()).toMatchObject({ uploadedOperations: 0, appliedOperations: 0 });
    expect(await b.engine.sync()).toMatchObject({ uploadedOperations: 0, appliedOperations: 0 });
  });

  it('nicht verknüpfter Arbeitsbereich wird nicht abgeglichen', async () => {
    const provider = new FakeProvider();
    const db = newDatabase('lokal');
    const ws = await new TestRepository(db).createWorkspace('Nur lokal');
    const local = device({ name: 'lokal', provider, workspaceId: ws.id, db });
    expect(await local.engine.sync()).toMatchObject({
      status: 'error',
      error: { kind: 'not-linked' },
    });
    expect(provider.calls).toEqual([]);
  });
});

describe('P08 Offline parallel', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    '100, A −20, B +50 → 130 auf beiden Geräten (Seed %i, zufällige Reihenfolge)',
    async (seed) => {
      const random = seededRandom(seed);
      const provider = new FakeProvider();
      provider.listOrder = seededRandom(seed * 31);
      const { a, b, ws } = await twoDevices({ provider });

      await a.repo.addEntry(ws.id, -20);
      await b.repo.addEntry(ws.id, 50);
      const order = Array.from({ length: 6 }, () => (random() < 0.5 ? a : b));
      for (const d of [...order, a, b, a, b]) expect((await d.engine.sync()).status).toBe('ok');

      expect(await a.repo.total(ws.id)).toBe(130);
      expect(await b.repo.total(ws.id)).toBe(130);
      expect(await a.db.conflicts.count()).toBe(0);
      await expectConverged(ws.id, a, b);
    },
  );

  it('drei Geräte: 100 − 20 + 50 + 5 = 135', async () => {
    const { provider, a, b, ws } = await twoDevices();
    const c = await join(provider, ws.id, 'C', -5_000);
    await c.engine.sync();
    await a.repo.addEntry(ws.id, -20);
    await b.repo.addEntry(ws.id, 50);
    await c.repo.addEntry(ws.id, 5);
    for (const d of [c, b, a, c, b, a]) await d.engine.sync();
    for (const d of [a, b, c]) expect(await d.repo.total(ws.id)).toBe(135);
    await expectConverged(ws.id, a, b, c);
  });
});

describe('P09 Wiederholung', () => {
  it('Abbruch nach dem Upload, vor der Quittung: Wiederholung bucht genau einmal', async () => {
    const { provider, a, b, ws } = await twoDevices();
    const fragile = device({
      name: 'A1',
      provider,
      workspaceId: ws.id,
      db: a.db,
      engine: { maxAttempts: 1 },
    });
    await a.repo.addEntry(ws.id, -20);
    provider.inject({ kind: 'lost-response', method: 'createIfAbsent' });

    const failed = await fragile.engine.sync();
    expect(failed).toMatchObject({ status: 'error', error: { kind: 'network' } });
    const pending = await a.db.outbox.where('status').equals('pending').toArray();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.packPath).toBeTruthy();

    expect((await fragile.engine.sync()).status).toBe('ok'); // Paket existiert → quittiert
    expect(await a.db.outbox.where('status').equals('pending').count()).toBe(0);
    await b.engine.sync();
    expect(await b.repo.total(ws.id)).toBe(80);
    const packs = provider.paths().filter((path) => path.includes('/Operations/'));
    expect(new Set(packs).size).toBe(packs.length);
  });

  it('Abbruch beim Download: erneuter Versuch wendet jede Operation genau einmal an', async () => {
    const { provider, a, ws } = await twoDevices();
    const c = await join(provider, ws.id, 'C');
    const fragile = device({
      name: 'C1',
      provider,
      workspaceId: ws.id,
      db: c.db,
      engine: { maxAttempts: 1 },
    });
    await a.repo.addEntry(ws.id, -20);
    await a.engine.sync();
    provider.inject({ kind: 'server', method: 'read' });
    expect((await fragile.engine.sync()).status).toBe('error');
    expect(await c.db.workspaces.count()).toBe(0);
    expect((await c.engine.sync()).status).toBe('ok');
    expect(await c.repo.total(ws.id)).toBe(80);
  });

  it('erneutes Herunterladen bereits angewandter Operationen ändert nichts', async () => {
    const { a, b, ws } = await twoDevices();
    const before = await digest(b.db, ws.id);
    const state = await b.db.syncState.get(ws.id);
    if (!state) throw new Error('nicht verknüpft');
    await b.db.syncState.put({ ...state, cursors: {} });
    const again = await b.engine.sync();
    expect(again.downloadedOperations).toBeGreaterThan(0);
    expect(again.appliedOperations).toBe(0);
    expect(await digest(b.db, ws.id)).toBe(before);
    await expectConverged(ws.id, a, b);
  });

  it('wartet auf fehlende Voraussetzungen statt abzustürzen (Änderung vor Anlage)', async () => {
    const { provider, a, b, ws, note } = await twoDevices();
    await b.repo.editNote(ws.id, note.id, { title: 'Neu' });
    await b.engine.sync();
    // Gerät C sieht zunächst nur die Pakete von B (verzögerte Listung beim Provider).
    const aDevice = (await a.db.meta.get('device'))?.deviceId ?? '';
    const originalList = provider.list.bind(provider);
    let hide = true;
    provider.list = async (prefix) =>
      (await originalList(prefix)).filter((path) => !(hide && path.includes(aDevice)));
    const c = await join(provider, ws.id, 'C');

    const first = await c.engine.sync();
    expect(first).toMatchObject({ status: 'ok', appliedOperations: 0, deferredOperations: 1 });
    hide = false;
    const second = await c.engine.sync();
    expect(second.deferredOperations).toBe(0);
    expect((await c.repo.note(note.id))?.title).toBe('Neu');
    await a.engine.sync();
    await expectConverged(ws.id, a, b, c);
  });
});

describe('P10 Konflikte', () => {
  it('gleiches Feld: gleicher Gewinner auf beiden Geräten, Konflikt sichtbar', async () => {
    const { a, b, ws } = await twoDevices();
    await a.repo.renameWorkspace(ws.id, 'Name von A');
    await b.repo.renameWorkspace(ws.id, 'Name von B');
    for (const d of [a, b, a]) await d.engine.sync();

    await expectConverged(ws.id, a, b);
    const name = (await a.db.workspaces.get(ws.id))?.name;
    expect(['Name von A', 'Name von B']).toContain(name);
    for (const d of [a, b]) {
      const conflicts = await d.db.conflicts.toArray();
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0]).toMatchObject({ kind: 'field', field: 'name', entityId: ws.id });
    }
  });

  it('Löschen gegen Bearbeiten: Löschung bleibt, Bearbeitung wird gemeldet', async () => {
    const { a, b, ws, note } = await twoDevices();
    await a.repo.deleteNote(ws.id, note.id);
    await b.repo.editNote(ws.id, note.id, { title: 'Noch gebraucht' });
    for (const d of [a, b, a]) await d.engine.sync();

    await expectConverged(ws.id, a, b);
    expect((await a.repo.note(note.id))?.deletedAt).not.toBeNull();
    expect((await b.repo.note(note.id))?.deletedAt).not.toBeNull();
    expect((await a.db.conflicts.toArray()).map((c) => c.kind)).toEqual(['edited-after-delete']);
    expect((await b.db.conflicts.toArray()).map((c) => c.kind)).toEqual(['deleted-while-edited']);
  });

  it('konkurrierende Entnahmen: beide gebucht, negativer Stand sichtbar', async () => {
    const { a, b, ws } = await twoDevices({ initial: 10 });
    await a.repo.addEntry(ws.id, -8);
    await b.repo.addEntry(ws.id, -8);
    for (const d of [a, b, a]) await d.engine.sync();
    for (const d of [a, b]) expect(await d.repo.total(ws.id)).toBe(-6);
    await expectConverged(ws.id, a, b);
  });

  it('verschiedene Felder werden ohne Konflikt zusammengeführt', async () => {
    const { a, b, ws, note } = await twoDevices();
    await a.repo.editNote(ws.id, note.id, { title: 'Titel von A' });
    await b.repo.editNote(ws.id, note.id, { text: 'Text von B' });
    for (const d of [a, b, a]) await d.engine.sync();
    await expectConverged(ws.id, a, b);
    expect(await a.repo.note(note.id)).toMatchObject({ title: 'Titel von A', text: 'Text von B' });
    expect(await a.db.conflicts.count()).toBe(0);
    expect(await b.db.conflicts.count()).toBe(0);
  });
});

describe('P13 Snapshot', () => {
  it('neues Gerät lädt Snapshot plus Folgeoperationen: identischer Zustand', async () => {
    const { provider, a, b, ws, note } = await twoDevices();
    await b.repo.addEntry(ws.id, 7);
    await b.repo.editNote(ws.id, note.id, { text: 'vor dem Snapshot' });
    await b.engine.sync();
    await a.engine.sync();
    expect(await a.engine.writeSnapshot()).toBe('written');
    expect((await a.db.syncState.get(ws.id))?.lastSnapshotAt).not.toBeNull();

    await a.repo.addEntry(ws.id, -2);
    await a.repo.editNote(ws.id, note.id, { title: 'nach dem Snapshot' });
    await a.engine.sync();

    const c = await join(provider, ws.id, 'C', 3_000);
    const callsBefore = provider.calls.length;
    expect(await c.engine.bootstrapFromSnapshot()).toBe('loaded');
    expect((await c.engine.sync()).status).toBe('ok');
    const callsOfC = provider.calls.slice(callsBefore);
    await b.engine.sync();

    await expectConverged(ws.id, a, b, c);
    expect(await c.repo.total(ws.id)).toBe(105);
    expect((await c.repo.note(note.id))?.title).toBe('nach dem Snapshot');
    // C liest nur Pakete hinter dem Vektor des Snapshots (keine vollständige Historie nötig).
    const packReads = callsOfC.filter(
      (call) => call.method === 'read' && call.path.includes('/Operations/'),
    );
    expect(packReads).toHaveLength(1);
  });

  it('schreibt keinen Snapshot mit ausstehenden eigenen Änderungen', async () => {
    const { provider, a, ws, note } = await twoDevices();
    await a.repo.editNote(ws.id, note.id, { title: 'noch nicht hochgeladen' });
    expect(await a.engine.writeSnapshot()).toBe('pending-outbox');
    expect(provider.get(snapshotPath(ws.id))).toBeUndefined();
  });

  it('bootstrap nur auf leerem Gerät', async () => {
    const { a } = await twoDevices();
    expect(await a.engine.bootstrapFromSnapshot()).toBe('not-empty');
  });

  it('ungültiger Snapshot kommt in Quarantäne; Beitritt gelingt über die Operationen', async () => {
    const { provider, a, ws } = await twoDevices();
    provider.put(snapshotPath(ws.id), JSON.stringify({ format: 'seedly-snapshot' }));
    const c = await join(provider, ws.id, 'C');
    expect(await c.engine.bootstrapFromSnapshot()).toBe('invalid');
    expect(await c.db.quarantine.count()).toBe(1);
    expect((await c.engine.sync()).status).toBe('ok');
    await expectConverged(ws.id, a, c);
  });
});

describe('Erneuter Beitritt nach lokalem Löschen', () => {
  it('lädt die eigenen Änderungen wieder und vergibt keine Nummer doppelt', async () => {
    const { provider, a, b, ws } = await twoDevices();
    await b.repo.addEntry(ws.id, 3);
    await b.engine.sync();
    // B trennt und löscht lokal (Sequenzzähler bleibt stehen), dann erneuter Beitritt ohne Snapshot.
    await b.db.syncState.delete(ws.id);
    await b.repo.createWorkspace('Platzhalter');
    await b.repo.deleteLocalWorkspace(ws.id);
    await link(b.db, ws.id);
    expect((await b.engine.sync()).status).toBe('ok');
    expect(await b.repo.total(ws.id)).toBe(103);

    await b.repo.addEntry(ws.id, 1);
    expect((await b.engine.sync()).status).toBe('ok');
    await a.engine.sync();
    expect(await a.repo.total(ws.id)).toBe(104);
    await expectConverged(ws.id, a, b);
    const packs = provider.paths().filter((path) => path.includes('/Operations/'));
    expect(new Set(packs).size).toBe(packs.length);
  });
});

describe('P15 Fehler', () => {
  it('429 mit Retry-After: wartet die vorgegebene Zeit und wiederholt', async () => {
    const { provider, a, ws, note } = await twoDevices();
    await a.repo.editNote(ws.id, note.id, { title: 'x' });
    provider.inject({ kind: 'rate-limit', retryAfterSeconds: 3, method: 'createIfAbsent' });
    expect((await a.engine.sync()).status).toBe('ok');
    expect(a.sleeps).toEqual([3000]);
  });

  it('5xx: exponentieller Backoff mit deterministischem Jitter, danach Erfolg', async () => {
    const provider = new FakeProvider();
    const { a, ws, note } = await twoDevices({ provider });
    const jittered = device({
      name: 'A-jitter',
      provider,
      workspaceId: ws.id,
      db: a.db,
      random: seededRandom(42),
      engine: { baseDelayMs: 500 },
    });
    await a.repo.editNote(ws.id, note.id, { title: 'y' });
    provider.inject(
      { kind: 'server', method: 'createIfAbsent' },
      { kind: 'server', method: 'createIfAbsent' },
      { kind: 'server', method: 'createIfAbsent' },
    );
    expect((await jittered.engine.sync()).status).toBe('ok');
    expect(jittered.sleeps).toHaveLength(3);
    jittered.sleeps.forEach((ms, index) => {
      const window = 500 * 2 ** index;
      expect(ms).toBeGreaterThanOrEqual(window / 2);
      expect(ms).toBeLessThanOrEqual(window);
    });
  });

  it('anhaltende 5xx: verständlicher Fehler, Outbox bleibt erhalten', async () => {
    const { provider, a, b, ws } = await twoDevices();
    await a.repo.addEntry(ws.id, -1);
    provider.inject(...Array.from({ length: 5 }, () => ({ kind: 'server' as const })));
    const result = await a.engine.sync();
    expect(result).toMatchObject({ status: 'error', error: { kind: 'server' } });
    expect(await a.db.outbox.where('status').equals('pending').count()).toBe(1);
    expect((await a.db.syncState.get(ws.id))?.lastError).toMatch(/^server:/);
    expect((await a.engine.sync()).status).toBe('ok');
    await b.engine.sync();
    expect(await b.repo.total(ws.id)).toBe(99);
  });

  it('Quota: kein Wiederholen, Outbox bleibt erhalten', async () => {
    const { provider, a, ws, note } = await twoDevices();
    provider.quotaBytes = provider
      .paths()
      .reduce((sum, p) => sum + (provider.get(p)?.length ?? 0), 0);
    await a.repo.editNote(ws.id, note.id, { text: 'passt nicht mehr' });
    const result = await a.engine.sync();
    expect(result).toMatchObject({ status: 'error', error: { kind: 'quota' } });
    expect(a.sleeps).toEqual([]);
    expect(await a.db.outbox.where('status').equals('pending').count()).toBe(1);
  });

  it('ungültige Dateien kommen in Quarantäne, gültige Daten werden trotzdem angewandt', async () => {
    const { provider, a, b, ws } = await twoDevices();
    const stranger = '019af7a0-0000-7000-8000-0000000000ff';
    provider.put(packPath(ws.id, stranger, 1, 1), 'kein JSON');
    provider.put(
      packPath(ws.id, stranger, 2, 2),
      JSON.stringify({ format: 'seedly-operations', formatVersion: 1, operations: [] }),
    );
    provider.put(`Workspaces/${ws.id}/Operations/${stranger}/unbekannt.txt`, 'x');
    await a.repo.addEntry(ws.id, 1);
    await a.engine.sync();

    const result = await b.engine.sync();
    expect(result.status).toBe('ok');
    expect(result.quarantined).toHaveLength(3);
    expect(await b.repo.total(ws.id)).toBe(101);
    expect(await b.db.quarantine.count()).toBe(3);
    // Bereits in Quarantäne: nicht erneut gelesen.
    expect((await b.engine.sync()).quarantined).toEqual([]);
  });

  it('unbekannte Entitätsart (neuere Version) kommt in Quarantäne statt verloren zu gehen', async () => {
    const { provider, a, ws } = await twoDevices();
    await a.repo.addEntry(ws.id, 1);
    await a.engine.sync();
    const pack = (await a.db.outbox.toArray()).at(-1)?.packPath ?? '';
    const original = provider.get(pack) ?? '';
    provider.put(pack, original.replace('"testEntry"', '"plantFromTheFuture"'));
    const c = await join(provider, ws.id, 'C');
    const result = await c.engine.sync();
    expect(result.status).toBe('ok');
    expect(result.quarantined).toEqual([pack]);
    expect((await c.db.quarantine.get(pack))?.reason).toMatch(/Unbekannte Entitätsart/);
  });

  it('Quarantäne einer älteren App-Version wird nach dem Update erneut geprüft', async () => {
    const { a, b, ws } = await twoDevices();
    await a.repo.addEntry(ws.id, 5);
    await a.engine.sync();
    const latestPack = async () => (await a.db.outbox.toArray()).at(-1)?.packPath ?? '';
    const pack = await latestPack();
    await b.db.quarantine.put({
      id: pack,
      workspaceId: ws.id,
      path: pack,
      reason: 'unbekannt in älterer Version',
      detectedAt: 0,
      dbVersion: currentDatabaseVersion - 1,
    });
    expect((await b.engine.sync()).status).toBe('ok');
    expect(await b.repo.total(ws.id)).toBe(105);

    // Unter der aktuellen Version abgewiesen: wird übersprungen.
    await a.repo.addEntry(ws.id, 1);
    await a.engine.sync();
    const newest = await latestPack();
    expect(newest).not.toBe(pack);
    await b.db.quarantine.put({
      id: newest,
      workspaceId: ws.id,
      path: newest,
      reason: 'defekt',
      detectedAt: 0,
      dbVersion: currentDatabaseVersion,
    });
    await b.engine.sync();
    expect(await b.repo.total(ws.id)).toBe(105);
  });

  it('zwei Fenster: nur eines gleicht gleichzeitig ab', async () => {
    const { provider, a, ws } = await twoDevices();
    const lock = memoryLock();
    const tab1 = device({ name: 'Tab1', provider, workspaceId: ws.id, db: a.db, lock });
    const tab2 = device({ name: 'Tab2', provider, workspaceId: ws.id, db: a.db, lock });
    const results = await Promise.all([tab1.engine.sync(), tab2.engine.sync()]);
    expect(results.map((r) => r.status).sort()).toEqual(['busy', 'ok']);
  });
});

describe('Determinismus', () => {
  it('gleicher Seed ergibt identischen Verlauf und Endzustand', async () => {
    const run = async () => {
      const provider = new FakeProvider();
      provider.listOrder = seededRandom(7);
      const { a, b, ws, note } = await twoDevices({ provider });
      await a.repo.editNote(ws.id, note.id, { title: 'A' });
      await b.repo.editNote(ws.id, note.id, { title: 'B' });
      await a.repo.addEntry(ws.id, -3);
      for (const d of [b, a, b]) await d.engine.sync();
      const state = (await digest(a.db, ws.id)).replace(
        /[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g,
        'ID',
      );
      await closeAll(devices);
      devices = [];
      return state;
    };
    expect(await run()).toBe(await run());
  });
});
