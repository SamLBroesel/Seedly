import { afterEach, describe, expect, it } from 'vitest';
import type { SeedlyDatabase } from '../data/db';
import { Repository } from '../data/repository';
import { SyncController } from './controller';
import { SyncEngine } from './engine';
import { FakeProvider } from './fakeProvider';
import { busy, memoryLock, type SyncLock } from './lock';
import { newDatabase } from './testing';

class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

const opened: SeedlyDatabase[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await db.delete();
  }
});

function device(
  name: string,
  options: { online?: () => boolean; visible?: () => boolean; lock?: SyncLock } = {},
) {
  const db = newDatabase(name);
  opened.push(db);
  let clock = Date.UTC(2026, 11, 7, 9, 0, 0);
  const now = () => (clock += 1000);
  const repository = new Repository(db, { now });
  const storage = new MemoryStorage();
  const sleeps: number[] = [];
  const controller = new SyncController({
    repository,
    defaultWorkspaceName: `Garten ${name}`,
    storage,
    now,
    isOnline: options.online ?? (() => true),
    isVisible: options.visible ?? (() => true),
    engine: {
      lock: options.lock ?? memoryLock(),
      applyChunkSize: 2,
      random: () => 0.5,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    },
  });
  return { db, repository, storage, controller, sleeps };
}

async function addLot(d: ReturnType<typeof device>, name: string, quantity: number) {
  const ws = d.controller.getState().activeWorkspace;
  if (!ws) throw new Error('kein Arbeitsbereich');
  return d.repository.createLot({
    workspaceId: ws.id,
    name,
    unit: 'piece',
    initialQuantity: quantity,
  });
}

describe('SyncController: Beitrittsregel „Erstes Gerät legt an“', () => {
  it('erstes Gerät verknüpft seinen Arbeitsbereich, lädt hoch und schreibt einen Snapshot', async () => {
    const provider = new FakeProvider();
    const a = device('A');
    await a.controller.start();
    await addLot(a, 'Bohne', 100);
    await a.controller.setConnection('konto-1', provider);
    const state = a.controller.getState();
    const wsId = state.activeWorkspace?.id ?? '';
    expect(state).toMatchObject({
      phase: 'idle',
      linkOutcome: 'created',
      linkedWorkspaceId: wsId,
      lastError: null,
    });
    expect(state.lastResult?.uploadedOperations).toBe(3);
    expect(state.lastSnapshot?.outcome).toBe('written');
    expect(provider.paths().some((p) => p.endsWith(`${wsId}/snapshot.json`))).toBe(true);
  });

  it('weiteres Gerät tritt bei; sein lokaler Arbeitsbereich bleibt getrennt und löschbar', async () => {
    const provider = new FakeProvider();
    const a = device('A');
    await a.controller.start();
    const lot = await addLot(a, 'Bohne', 100);
    await a.controller.setConnection('konto-1', provider);
    const shared = a.controller.getState().linkedWorkspaceId ?? '';

    const b = device('B');
    await b.controller.start();
    const ownLocal = b.controller.getState().activeWorkspace?.id ?? '';
    await addLot(b, 'Eigene Tomate', 3);
    await b.controller.setConnection('konto-1', provider);
    expect(b.controller.getState()).toMatchObject({
      phase: 'idle',
      linkOutcome: 'joined',
      linkedWorkspaceId: shared,
      activeWorkspace: { id: shared },
    });
    expect((await b.repository.listLots(shared)).map((v) => v.stock.quantity)).toEqual([100]);
    // Kein Zusammenführen: der alte Bereich bleibt lokal und wird nicht hochgeladen.
    expect(provider.paths().some((p) => p.includes(ownLocal))).toBe(false);
    expect((await b.repository.listWorkspaces()).map((ws) => ws.id).sort()).toEqual(
      [shared, ownLocal].sort(),
    );

    // P08 über den Controller: 100, A −20, B +50 → 130.
    await a.repository.addMovement({
      lotId: lot.id,
      direction: 'out',
      amount: 20,
      reason: 'outbound',
    });
    await b.repository.addMovement({
      lotId: lot.id,
      direction: 'in',
      amount: 50,
      reason: 'inbound',
    });
    await a.controller.syncNow();
    await b.controller.syncNow();
    await a.controller.syncNow();
    for (const d of [a, b]) {
      expect((await d.repository.listLots(shared))[0]?.stock.quantity).toBe(130);
    }

    await b.controller.deleteLocalWorkspace(shared);
    await b.controller.deleteLocalWorkspace(ownLocal);
    expect((await b.repository.listWorkspaces()).map((ws) => ws.id)).toEqual([shared]);
  });

  it('bei mehreren entfernten Arbeitsbereichen wählt der Nutzer', async () => {
    const provider = new FakeProvider();
    // Zwei bereits vorhandene Cloud-Arbeitsbereiche (z. B. aus früheren Tests) direkt anlegen.
    for (const name of ['A', 'B']) {
      const d = device(name);
      await d.controller.start();
      const ws = d.controller.getState().activeWorkspace?.id ?? '';
      const engine = new SyncEngine({ db: d.db, provider, workspaceId: ws, lock: memoryLock() });
      expect((await engine.sync()).status).toBe('ok');
      expect(await engine.writeSnapshot()).toBe('written');
    }
    const c = device('C');
    await c.controller.start();
    await c.controller.setConnection('konto-1', provider);
    const state = c.controller.getState();
    expect(state.phase).toBe('choose');
    expect(state.choices.map((choice) => choice.name).sort()).toEqual(['Garten A', 'Garten B']);
    const target = state.choices.find((choice) => choice.name === 'Garten B');
    await c.controller.join(target?.id ?? '');
    expect(c.controller.getState()).toMatchObject({
      phase: 'idle',
      activeWorkspace: { name: 'Garten B' },
    });
  });

  it('setzt eine bestehende Verknüpfung beim gleichen Konto fort', async () => {
    const provider = new FakeProvider();
    const a = device('A');
    await a.controller.start();
    await a.controller.setConnection('konto-1', provider);
    await a.controller.setConnection(null, null);
    expect(a.controller.getState().phase).toBe('disconnected');
    provider.calls.length = 0;
    await a.controller.setConnection('konto-1', provider);
    expect(a.controller.getState().linkOutcome).toBe('resumed');
    expect(provider.calls.filter((call) => call.method === 'listChildren')).toHaveLength(1);
    expect(a.controller.getState().lastError).toBeNull();
  });
});

describe('SyncController: Auslöser und Fehler', () => {
  it('ruft offline und ohne Verbindung nichts auf; die Outbox bleibt erhalten', async () => {
    const provider = new FakeProvider();
    let online = true;
    const a = device('A', { online: () => online });
    await a.controller.start();
    expect(await a.controller.syncNow()).toBeNull();
    await a.controller.setConnection('konto-1', provider);
    online = false;
    provider.calls.length = 0;
    await addLot(a, 'Offline', 1);
    expect(await a.controller.syncNow()).toBeNull();
    expect(provider.calls).toEqual([]);
    expect((await a.repository.outboxSummary()).pending).toBe(2);
    online = true;
    expect((await a.controller.syncNow())?.uploadedOperations).toBe(2);
  });

  it('P15: 429 wird mit Retry-After wiederholt, volle Ablage bricht ohne Datenverlust ab', async () => {
    const provider = new FakeProvider();
    const a = device('A');
    await a.controller.start();
    await a.controller.setConnection('konto-1', provider);
    await addLot(a, 'Bohne', 1);
    a.controller.injectFault({ kind: 'rate-limit', retryAfterSeconds: 3 });
    expect(await a.controller.syncNow()).toMatchObject({ status: 'ok', uploadedOperations: 2 });
    expect(a.sleeps).toContain(3000);

    await addLot(a, 'Erbse', 1);
    a.controller.injectFault({ kind: 'quota', method: 'createIfAbsent' });
    const failed = await a.controller.syncNow();
    expect(failed).toMatchObject({ status: 'error', error: { kind: 'quota' } });
    expect(a.controller.getState().lastError).toMatch(/^quota/);
    expect((await a.repository.outboxSummary()).pending).toBe(2);
    expect(await a.controller.syncNow()).toMatchObject({ status: 'ok', uploadedOperations: 2 });
  });

  it('verlorene Antwort beim Hochladen erzeugt keine Doppelbuchung', async () => {
    const provider = new FakeProvider();
    const a = device('A');
    await a.controller.start();
    await a.controller.setConnection('konto-1', provider);
    const lot = await addLot(a, 'Bohne', 10);
    await a.controller.syncNow();
    const b = device('B');
    await b.controller.start();
    await b.controller.setConnection('konto-1', provider);

    await a.repository.addMovement({
      lotId: lot.id,
      direction: 'out',
      amount: 4,
      reason: 'outbound',
    });
    a.controller.injectFault({ kind: 'lost-response', method: 'createIfAbsent' });
    expect((await a.controller.syncNow())?.status).toBe('ok');
    await b.controller.syncNow();
    const shared = b.controller.getState().linkedWorkspaceId ?? '';
    expect((await b.repository.listLots(shared))[0]?.stock.quantity).toBe(6);
  });
});

describe('SyncController: gelöschter Cloud-Ordner', () => {
  it('gleicht nicht weiter ab und erklärt; lokale Daten bleiben', async () => {
    const provider = new FakeProvider();
    const a = device('A');
    await a.controller.start();
    await addLot(a, 'Bohne', 5);
    await a.controller.setConnection('konto-1', provider);
    await a.controller.setConnection(null, null);
    const empty = new FakeProvider();
    await a.controller.setConnection('konto-1', empty);
    expect(a.controller.getState().lastError).toBe('remote-missing');
    expect(await a.controller.syncNow()).toBeNull();
    expect(empty.paths()).toEqual([]);
    const ws = a.controller.getState().activeWorkspace?.id ?? '';
    expect((await a.repository.listLots(ws))[0]?.stock.quantity).toBe(5);
  });
});

describe('SyncController: mehrere Fenster auf einem Gerät', () => {
  it('gleicht im unsichtbaren Fenster nicht ab', async () => {
    const provider = new FakeProvider();
    let visible = true;
    const a = device('A', { visible: () => visible });
    await a.controller.start();
    await a.controller.setConnection('konto-1', provider);
    visible = false;
    provider.calls.length = 0;
    await addLot(a, 'Hintergrund', 1);
    expect(await a.controller.syncNow()).toBeNull();
    expect(provider.calls).toEqual([]);
    visible = true;
    expect((await a.controller.syncNow())?.uploadedOperations).toBe(2);
  });

  it('meldet ein anderes abgleichendes Fenster und behält das letzte Ergebnis', async () => {
    const provider = new FakeProvider();
    let held = false;
    const lock: SyncLock = {
      run: (name, task) => (held ? Promise.resolve(busy) : memoryLock().run(name, task)),
    };
    const a = device('A', { lock });
    await a.controller.start();
    await a.controller.setConnection('konto-1', provider);
    const before = a.controller.getState().lastResult;
    held = true;
    expect((await a.controller.syncNow())?.status).toBe('busy');
    expect(a.controller.getState()).toMatchObject({ otherWindow: true, lastResult: before });
    held = false;
    await a.controller.syncNow();
    expect(a.controller.getState().otherWindow).toBe(false);
  });

  it('wendet viele Operationen in kleinen Transaktionen an und meldet Fortschritt', async () => {
    const provider = new FakeProvider();
    const a = device('A');
    await a.controller.start();
    await a.controller.setConnection('konto-1', provider);
    const lot = await addLot(a, 'Bohne', 0);
    for (let i = 0; i < 9; i += 1) {
      await a.repository.addMovement({
        lotId: lot.id,
        direction: 'in',
        amount: 1,
        reason: 'inbound',
      });
    }
    await a.controller.syncNow();
    const b = device('B');
    const steps: string[] = [];
    b.controller.subscribe(() => {
      const step = b.controller.getState().progress?.step;
      if (step && steps.at(-1) !== step) steps.push(step);
    });
    await b.controller.start();
    await b.controller.setConnection('konto-1', provider);
    const shared = b.controller.getState().linkedWorkspaceId ?? '';
    expect((await b.repository.listLots(shared))[0]?.stock.quantity).toBe(9);
    expect(steps).toEqual(expect.arrayContaining(['list', 'download', 'apply']));
    expect(b.controller.getState()).toMatchObject({ progress: null, phase: 'idle' });
    expect(b.controller.getState().lastDurationMs).toBeGreaterThan(0);
  });
});

describe('SyncController: Foto-Upload (P12)', () => {
  it('Abbruch nach 2 Teilen, Fortsetzung beim nächsten Abgleich', async () => {
    const provider = new FakeProvider();
    const a = device('A');
    await a.controller.start();
    await a.controller.setConnection('konto-1', provider);
    const lot = await addLot(a, 'Bohne', 1);
    const data = new Uint8Array(600 * 1024).map((_, i) => i % 251).buffer;
    const attachment = await a.repository.addAttachment({
      lotId: lot.id,
      name: 'beet.jpg',
      mimeType: 'image/jpeg',
      data,
    });
    a.controller.injectFault({ kind: 'network', method: 'appendUpload', skip: 2 });
    for (let i = 0; i < 4; i += 1)
      a.controller.injectFault({ kind: 'network', method: 'appendUpload' });
    const failed = await a.controller.syncNow();
    expect(failed).toMatchObject({ status: 'error', error: { kind: 'network' } });
    expect(await a.db.transfers.get(attachment.sha256)).toMatchObject({
      status: 'uploading',
      offset: 2 * 256 * 1024,
    });
    expect(await a.controller.syncNow()).toMatchObject({ status: 'ok' });
    expect(a.controller.getState().lastTransfer).toMatchObject({ uploaded: 1 });
    expect(provider.calls.filter((c) => c.method === 'startUpload')).toHaveLength(1);
  });
});
