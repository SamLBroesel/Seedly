import { afterEach, describe, expect, it } from 'vitest';
import { currentDatabaseVersion } from '../data/db';
import { FakeProvider } from './fakeProvider';
import { packPath, snapshotPath } from './format';
import { memoryLock } from './lock';
import { seededRandom } from './random';
import { Repository } from '../data/repository';
import {
  closeAll,
  createDevice,
  digest,
  newDatabase,
  stockOf,
  type VirtualDevice,
} from './testing';

// Phase 0, Schritt 5: Sync-Szenarien P07–P10, P13, P15 mit virtuellen Geräten (automatisiert,
// deterministisch). Jedes Gerät hat eine eigene IndexedDB und eine versetzte Uhr.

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

/** A legt Arbeitsbereich und eine Charge an; B tritt dem Arbeitsbereich per Sync bei. */
async function twoDevices(options: { initial?: number; provider?: FakeProvider } = {}) {
  const provider = options.provider ?? new FakeProvider();
  const dbA = newDatabase('A');
  const ws = await new Repository(dbA, {
    now: () => Date.UTC(2026, 11, 7, 7, 0, 0),
  }).ensureWorkspace('Garten');
  const a = device({ name: 'A', provider, workspaceId: ws.id, clockOffset: 0, db: dbA });
  const b = device({ name: 'B', provider, workspaceId: ws.id, clockOffset: 7_000 });
  const lot = await a.repo.createLot({
    workspaceId: ws.id,
    name: 'Tomate',
    unit: 'piece',
    initialQuantity: options.initial ?? 100,
  });
  expect((await a.engine.sync()).status).toBe('ok');
  expect((await b.engine.sync()).status).toBe('ok');
  return { provider, a, b, ws, lot };
}

async function expectConverged(...all: VirtualDevice[]) {
  const [first, ...rest] = await Promise.all(all.map((d) => digest(d.db)));
  for (const other of rest) expect(other).toBe(first);
}

describe('P07 Gerätesync', () => {
  it('A erstellt, B lädt; B ändert, A erhält die Änderung; gleicher Zustand', async () => {
    const { a, b, ws, lot } = await twoDevices();
    expect(await stockOf(b, ws.id, 'Tomate')).toBe(100);
    await expectConverged(a, b);

    await b.repo.renameLot(lot.id, 'Tomate Ochsenherz');
    await b.repo.addNote({ lotId: lot.id, text: 'Von Gerät B' });
    await b.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 10, reason: 'outbound' });
    expect((await b.engine.sync()).uploadedOperations).toBe(3);
    const result = await a.engine.sync();
    expect(result).toMatchObject({ status: 'ok', appliedOperations: 3, conflicts: [] });

    expect(await stockOf(a, ws.id, 'Tomate Ochsenherz')).toBe(90);
    expect((await a.repo.listNotes(lot.id)).map((n) => n.text)).toEqual(['Von Gerät B']);
    await expectConverged(a, b);
  });

  it('ein weiterer Lauf ohne Änderungen überträgt nichts', async () => {
    const { a, b } = await twoDevices();
    expect(await a.engine.sync()).toMatchObject({ uploadedOperations: 0, appliedOperations: 0 });
    expect(await b.engine.sync()).toMatchObject({ uploadedOperations: 0, appliedOperations: 0 });
  });
});

describe('P08 Offline parallel', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    '100, A −20, B +50 → 130 auf beiden Geräten (Seed %i, zufällige Reihenfolge)',
    async (seed) => {
      const random = seededRandom(seed);
      const provider = new FakeProvider();
      provider.listOrder = seededRandom(seed * 31);
      const { a, b, ws, lot } = await twoDevices({ provider });

      await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 20, reason: 'outbound' });
      await b.repo.addMovement({ lotId: lot.id, direction: 'in', amount: 50, reason: 'inbound' });
      // Zufällige Folge von Sync-Läufen, danach je zwei abschließende Runden.
      const order = Array.from({ length: 6 }, () => (random() < 0.5 ? a : b));
      for (const d of [...order, a, b, a, b]) expect((await d.engine.sync()).status).toBe('ok');

      expect(await stockOf(a, ws.id, 'Tomate')).toBe(130);
      expect(await stockOf(b, ws.id, 'Tomate')).toBe(130);
      expect(await a.db.conflicts.count()).toBe(0);
      await expectConverged(a, b);
    },
  );

  it('drei Geräte: 100 − 20 + 50 + 5 = 135', async () => {
    const { provider, a, b, ws, lot } = await twoDevices();
    const c = device({ name: 'C', provider, workspaceId: ws.id, clockOffset: -5_000 });
    await c.engine.sync();
    await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 20, reason: 'outbound' });
    await b.repo.addMovement({ lotId: lot.id, direction: 'in', amount: 50, reason: 'inbound' });
    await c.repo.addMovement({ lotId: lot.id, direction: 'in', amount: 5, reason: 'inbound' });
    for (const d of [c, b, a, c, b, a]) await d.engine.sync();
    for (const d of [a, b, c]) expect(await stockOf(d, ws.id, 'Tomate')).toBe(135);
    await expectConverged(a, b, c);
  });
});

describe('P09 Wiederholung', () => {
  it('Abbruch nach dem Upload, vor der Quittung: Wiederholung bucht genau einmal', async () => {
    const { provider, a, b, ws, lot } = await twoDevices();
    const fragile = device({
      name: 'A1',
      provider,
      workspaceId: ws.id,
      db: a.db,
      engine: { maxAttempts: 1 },
    });
    await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 20, reason: 'outbound' });
    provider.inject({ kind: 'lost-response', method: 'createIfAbsent' });

    const failed = await fragile.engine.sync();
    expect(failed).toMatchObject({ status: 'error', error: { kind: 'network' } });
    const pending = await a.db.outbox.where('status').equals('pending').toArray();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.packPath).toBeTruthy();

    expect((await fragile.engine.sync()).status).toBe('ok'); // Paket existiert → quittiert
    expect(await a.db.outbox.where('status').equals('pending').count()).toBe(0);
    await b.engine.sync();
    expect(await stockOf(b, ws.id, 'Tomate')).toBe(80);
    const packs = provider.paths().filter((path) => path.includes('/Operations/'));
    expect(new Set(packs).size).toBe(packs.length);
  });

  it('Abbruch beim Download: erneuter Versuch wendet jede Operation genau einmal an', async () => {
    const { provider, a, ws, lot } = await twoDevices();
    const c = device({
      name: 'C',
      provider,
      workspaceId: ws.id,
      engine: { maxAttempts: 1 },
    });
    await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 20, reason: 'outbound' });
    await a.engine.sync();
    provider.inject({ kind: 'server', method: 'read' });
    expect((await c.engine.sync()).status).toBe('error');
    expect(await c.db.lots.count()).toBe(0);
    expect((await c.engine.sync()).status).toBe('ok');
    expect(await stockOf(c, ws.id, 'Tomate')).toBe(80);
  });

  it('erneutes Herunterladen bereits angewandter Operationen ändert nichts', async () => {
    const { a, b, ws } = await twoDevices();
    const before = await digest(b.db);
    await b.db.syncState.put({
      workspaceId: ws.id,
      cursors: {},
      lastSyncAt: null,
      lastError: null,
    });
    const again = await b.engine.sync();
    expect(again.downloadedOperations).toBeGreaterThan(0);
    expect(again.appliedOperations).toBe(0);
    expect(await digest(b.db)).toBe(before);
    await expectConverged(a, b);
  });

  it('wartet auf fehlende Voraussetzungen statt abzustürzen (Änderung vor Anlage)', async () => {
    const { provider, a, b, ws, lot } = await twoDevices();
    await b.repo.renameLot(lot.id, 'Neu');
    await b.engine.sync();
    // Gerät C sieht zunächst nur die Pakete von B (verzögerte Listung beim Provider).
    const aDevice = (await a.db.meta.get('device'))?.deviceId ?? '';
    const originalList = provider.list.bind(provider);
    let hide = true;
    provider.list = async (prefix) =>
      (await originalList(prefix)).filter((path) => !(hide && path.includes(aDevice)));
    const c = device({ name: 'C', provider, workspaceId: ws.id });

    const first = await c.engine.sync();
    expect(first).toMatchObject({ status: 'ok', appliedOperations: 0, deferredOperations: 1 });
    hide = false;
    const second = await c.engine.sync();
    expect(second.deferredOperations).toBe(0);
    expect(await stockOf(c, ws.id, 'Neu')).toBe(100);
    await a.engine.sync();
    await expectConverged(a, b, c);
  });
});

describe('P10 Konflikte', () => {
  it('gleiches Feld: gleicher Gewinner auf beiden Geräten, Konflikt sichtbar', async () => {
    const { a, b, lot } = await twoDevices();
    await a.repo.renameLot(lot.id, 'Name von A');
    await b.repo.renameLot(lot.id, 'Name von B');
    for (const d of [a, b, a]) await d.engine.sync();

    await expectConverged(a, b);
    const name = (await a.db.lots.get(lot.id))?.name;
    expect(['Name von A', 'Name von B']).toContain(name);
    for (const d of [a, b]) {
      const conflicts = await d.db.conflicts.toArray();
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0]).toMatchObject({ kind: 'field', field: 'name', entityId: lot.id });
    }
  });

  it('Löschen gegen Bearbeiten: Löschung bleibt, Bearbeitung wird gemeldet', async () => {
    const { a, b, ws, lot } = await twoDevices();
    await a.repo.deleteLot(lot.id);
    await b.repo.renameLot(lot.id, 'Noch gebraucht');
    for (const d of [a, b, a]) await d.engine.sync();

    await expectConverged(a, b);
    expect(await a.repo.listLots(ws.id)).toEqual([]);
    expect((await b.db.lots.get(lot.id))?.deletedAt).not.toBeNull();
    expect((await a.db.conflicts.toArray()).map((c) => c.kind)).toEqual(['edited-after-delete']);
    expect((await b.db.conflicts.toArray()).map((c) => c.kind)).toEqual(['deleted-while-edited']);
  });

  it('konkurrierende Entnahmen: beide gebucht, negativer Bestand sichtbar', async () => {
    const { a, b, ws, lot } = await twoDevices({ initial: 10 });
    await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 8, reason: 'outbound' });
    await b.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 8, reason: 'outbound' });
    for (const d of [a, b, a]) await d.engine.sync();
    for (const d of [a, b]) {
      const [view] = await d.repo.listLots(ws.id);
      expect(view?.stock).toMatchObject({ quantity: -6, negative: true });
    }
    await expectConverged(a, b);
  });

  it('doppelter Aufgabenabschluss: genau eine Entnahme, Konflikt sichtbar', async () => {
    const { a, b, ws, lot } = await twoDevices({ initial: 50 });
    const task = await a.repo.createTask({ lotId: lot.id, title: 'Aussaat', quantity: 12 });
    await a.engine.sync();
    await b.engine.sync();
    await a.repo.completeTask(task.id);
    await b.repo.completeTask(task.id);
    for (const d of [a, b, a]) await d.engine.sync();

    await expectConverged(a, b);
    for (const d of [a, b]) {
      expect(await stockOf(d, ws.id, 'Tomate')).toBe(38);
      expect(await d.db.movements.where('executionKey').equals(`${task.id}:complete`).count()).toBe(
        1,
      );
      expect((await d.db.tasks.get(task.id))?.status).toBe('done');
      expect((await d.db.conflicts.toArray()).map((c) => c.kind)).toContain('duplicate-completion');
    }
  });

  it('Buchung auf gelöschter Charge geht nicht verloren', async () => {
    const { a, b, lot } = await twoDevices();
    await a.repo.deleteLot(lot.id);
    await b.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 5, reason: 'outbound' });
    for (const d of [a, b, a]) await d.engine.sync();
    await expectConverged(a, b);
    expect(await a.db.movements.where('lotId').equals(lot.id).count()).toBe(2);
    expect((await a.db.conflicts.toArray()).map((c) => c.kind)).toContain(
      'movement-on-deleted-lot',
    );
  });

  it('verschiedene Felder werden ohne Konflikt zusammengeführt', async () => {
    const { a, b, lot } = await twoDevices();
    const task = await a.repo.createTask({ lotId: lot.id, title: 'Pikieren', quantity: 1 });
    await a.engine.sync();
    await b.engine.sync();
    await a.repo.renameLot(lot.id, 'Umbenannt');
    await b.repo.completeTask(task.id);
    for (const d of [a, b, a]) await d.engine.sync();
    await expectConverged(a, b);
    expect(await a.db.conflicts.count()).toBe(0);
    expect(await b.db.conflicts.count()).toBe(0);
  });
});

describe('P13 Snapshot', () => {
  it('neues Gerät lädt Snapshot plus Folgeoperationen: identischer Zustand', async () => {
    const { provider, a, b, ws, lot } = await twoDevices();
    await b.repo.addMovement({ lotId: lot.id, direction: 'in', amount: 7, reason: 'inbound' });
    await b.repo.addNote({ lotId: lot.id, text: 'vor dem Snapshot' });
    await b.engine.sync();
    await a.engine.sync();
    expect(await a.engine.writeSnapshot()).toBe('written');

    await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 2, reason: 'outbound' });
    await a.repo.renameLot(lot.id, 'nach dem Snapshot');
    await a.engine.sync();

    const c = device({ name: 'C', provider, workspaceId: ws.id, clockOffset: 3_000 });
    const callsBefore = provider.calls.length;
    expect(await c.engine.bootstrapFromSnapshot()).toBe('loaded');
    expect((await c.engine.sync()).status).toBe('ok');
    const callsOfC = provider.calls.slice(callsBefore);
    await b.engine.sync();

    await expectConverged(a, b, c);
    expect(await stockOf(c, ws.id, 'nach dem Snapshot')).toBe(105);
    // C liest nur Pakete hinter dem Vektor des Snapshots (keine vollständige Historie nötig).
    const packReads = callsOfC.filter(
      (call) => call.method === 'read' && call.path.includes('/Operations/'),
    );
    expect(packReads).toHaveLength(1);
  });

  it('schreibt keinen Snapshot mit ausstehenden eigenen Änderungen', async () => {
    const { provider, a, lot } = await twoDevices();
    await a.repo.renameLot(lot.id, 'noch nicht hochgeladen');
    expect(await a.engine.writeSnapshot()).toBe('pending-outbox');
    expect(provider.get(snapshotPath(a.engine.workspaceId))).toBeUndefined();
  });

  it('bootstrap nur auf leerem Gerät', async () => {
    const { a } = await twoDevices();
    expect(await a.engine.bootstrapFromSnapshot()).toBe('not-empty');
  });
});

describe('P15 Fehler', () => {
  it('429 mit Retry-After: wartet die vorgegebene Zeit und wiederholt', async () => {
    const { provider, a, lot } = await twoDevices();
    await a.repo.renameLot(lot.id, 'x');
    provider.inject({ kind: 'rate-limit', retryAfterSeconds: 3, method: 'createIfAbsent' });
    expect((await a.engine.sync()).status).toBe('ok');
    expect(a.sleeps).toEqual([3000]);
  });

  it('5xx: exponentieller Backoff mit deterministischem Jitter, danach Erfolg', async () => {
    const provider = new FakeProvider();
    const { a, lot } = await twoDevices({ provider });
    const jittered = device({
      name: 'A-jitter',
      provider,
      workspaceId: a.engine.workspaceId,
      db: a.db,
      random: seededRandom(42),
      engine: { baseDelayMs: 500 },
    });
    await a.repo.renameLot(lot.id, 'y');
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
    const { provider, a, b, ws, lot } = await twoDevices();
    await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 1, reason: 'outbound' });
    provider.inject(...Array.from({ length: 5 }, () => ({ kind: 'server' as const })));
    const result = await a.engine.sync();
    expect(result).toMatchObject({ status: 'error', error: { kind: 'server' } });
    expect(await a.db.outbox.where('status').equals('pending').count()).toBe(1);
    expect((await a.db.syncState.get(ws.id))?.lastError).toMatch(/^server:/);
    expect((await a.engine.sync()).status).toBe('ok');
    await b.engine.sync();
    expect(await stockOf(b, ws.id, 'Tomate')).toBe(99);
  });

  it('Quota: kein Wiederholen, Outbox bleibt erhalten', async () => {
    const { provider, a, lot } = await twoDevices();
    provider.quotaBytes = provider
      .paths()
      .reduce((sum, p) => sum + (provider.get(p)?.length ?? 0), 0);
    await a.repo.addNote({ lotId: lot.id, text: 'passt nicht mehr' });
    const result = await a.engine.sync();
    expect(result).toMatchObject({ status: 'error', error: { kind: 'quota' } });
    expect(a.sleeps).toEqual([]);
    expect(await a.db.outbox.where('status').equals('pending').count()).toBe(1);
  });

  it('ungültige Dateien kommen in Quarantäne, gültige Daten werden trotzdem angewandt', async () => {
    const { provider, a, b, ws, lot } = await twoDevices();
    const stranger = '019af7a0-0000-7000-8000-0000000000ff';
    provider.put(packPath(ws.id, stranger, 1, 1), 'kein JSON');
    provider.put(
      packPath(ws.id, stranger, 2, 2),
      JSON.stringify({ format: 'seedly-operations', formatVersion: 1, operations: [] }),
    );
    provider.put(`Workspaces/${ws.id}/Operations/${stranger}/unbekannt.txt`, 'x');
    await a.repo.addMovement({ lotId: lot.id, direction: 'in', amount: 1, reason: 'inbound' });
    await a.engine.sync();

    const result = await b.engine.sync();
    expect(result.status).toBe('ok');
    expect(result.quarantined).toHaveLength(3);
    expect(await stockOf(b, ws.id, 'Tomate')).toBe(101);
    expect(await b.db.quarantine.count()).toBe(3);
    // Bereits in Quarantäne: nicht erneut gelesen.
    expect((await b.engine.sync()).quarantined).toEqual([]);
  });

  it('Quarantäne einer älteren App-Version wird nach dem Update erneut geprüft', async () => {
    const { a, b, ws, lot } = await twoDevices();
    await a.repo.addMovement({ lotId: lot.id, direction: 'in', amount: 5, reason: 'inbound' });
    await a.engine.sync();
    const latestPack = async () => (await a.db.outbox.orderBy('deviceSeq').last())?.packPath ?? '';
    const pack = await latestPack();
    // Ältere Version konnte das Paket nicht lesen (z. B. unbekannte Entitätsart).
    await b.db.quarantine.put({
      id: pack,
      workspaceId: ws.id,
      path: pack,
      reason: 'unbekannt in v4',
      detectedAt: 0,
      dbVersion: currentDatabaseVersion - 1,
    });
    expect((await b.engine.sync()).status).toBe('ok');
    expect(await stockOf(b, ws.id, 'Tomate')).toBe(105);

    // Unter der aktuellen Version abgewiesen: wird übersprungen.
    await a.repo.addMovement({ lotId: lot.id, direction: 'in', amount: 1, reason: 'inbound' });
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
    expect(await stockOf(b, ws.id, 'Tomate')).toBe(105);
  });

  it('zwei Tabs: nur einer synchronisiert gleichzeitig', async () => {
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
      const { a, b, lot } = await twoDevices({ provider });
      await a.repo.renameLot(lot.id, 'A');
      await b.repo.renameLot(lot.id, 'B');
      await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 3, reason: 'outbound' });
      for (const d of [b, a, b]) await d.engine.sync();
      const state = (await digest(a.db)).replace(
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
