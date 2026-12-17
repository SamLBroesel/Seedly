import { afterEach, describe, expect, it } from 'vitest';
import type { SeedlyDatabase } from '../data/db';
import { createLot } from '../inventory/actions';
import { addPhoto } from '../photos/actions';
import { SyncController } from './controller';
import { FakeProvider } from './fakeProvider';
import { busy, memoryLock, type SyncLock } from './lock';
import { newDatabase, TestRepository, testRegistry } from './testing';

const opened: SeedlyDatabase[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await db.delete();
  }
});

/** Gerät mit eigenem Speicher; legt wie die App beim ersten Start einen Arbeitsbereich an. */
async function device(
  name: string,
  options: { online?: () => boolean; visible?: () => boolean; lock?: SyncLock } = {},
) {
  const db = newDatabase(name);
  opened.push(db);
  let clock = Date.UTC(2026, 11, 8, 9, 0, 0);
  const now = () => (clock += 1000);
  const repository = new TestRepository(db, { now, entities: testRegistry });
  let active: string | null = null;
  const sleeps: number[] = [];
  const controller = new SyncController({
    repository,
    activeWorkspace: { get: () => active, select: (id) => (active = id) },
    registry: testRegistry,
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
  const first = await repository.ensureWorkspace(`Garten ${name}`);
  active = first.id;
  return {
    db,
    repository,
    controller,
    sleeps,
    first,
    active: () => active ?? '',
  };
}

const linkedIds = async (d: Awaited<ReturnType<typeof device>>) =>
  (await d.controller.links()).map((link) => link.workspaceId).sort();

describe('SyncController: Beitrittsregel „Erstes Gerät legt an“', () => {
  it('erstes Gerät legt seinen aktiven Arbeitsbereich ab, lädt hoch und schreibt einen Snapshot', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.repository.addEntry(a.first.id, 5);
    await a.controller.setConnection('konto-1', provider);
    expect(a.controller.getState()).toMatchObject({
      phase: 'connected',
      linkOutcome: { kind: 'created' },
      issue: null,
      lastRun: { status: 'ok', uploaded: 2 },
    });
    expect(await linkedIds(a)).toEqual([a.first.id]);
    expect(provider.get(`Workspaces/${a.first.id}/snapshot.json`)).toBeTruthy();
  });

  it('weiteres Gerät tritt bei; sein lokaler Arbeitsbereich bleibt getrennt und löschbar', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.repository.addEntry(a.first.id, 5);
    await a.controller.setConnection('konto-1', provider);

    const b = await device('B');
    await b.controller.setConnection('konto-1', provider);
    expect(b.controller.getState().linkOutcome).toMatchObject({ kind: 'joined' });
    expect(b.active()).toBe(a.first.id);
    expect(await b.repository.total(a.first.id)).toBe(5);
    expect((await b.db.workspaces.get(a.first.id))?.name).toBe('Garten A');
    expect(await linkedIds(b)).toEqual([a.first.id]);
    // Der eigene, leere Arbeitsbereich von B wurde nicht hochgeladen und kann gelöscht werden.
    expect(provider.paths().some((path) => path.includes(b.first.id))).toBe(false);
    await b.repository.deleteLocalWorkspace(b.first.id);
    expect((await b.repository.listWorkspaces()).map((ws) => ws.id)).toEqual([a.first.id]);

    // Änderungen fließen in beide Richtungen.
    await b.repository.renameWorkspace(a.first.id, 'Gemeinsamer Garten');
    await b.controller.syncNow();
    await a.controller.syncNow();
    expect((await a.db.workspaces.get(a.first.id))?.name).toBe('Gemeinsamer Garten');
  });

  it('bei mehreren Arbeitsbereichen in der Cloud wählt der Nutzer', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.controller.setConnection('konto-1', provider);
    const balkon = await a.repository.createWorkspace('Balkon');
    await a.controller.linkWorkspace(balkon.id);

    const b = await device('B');
    await b.controller.setConnection('konto-1', provider);
    expect(b.controller.getState().needsChoice).toBe(true);
    expect(await linkedIds(b)).toEqual([]);
    expect(
      b.controller
        .getState()
        .remote?.map((entry) => entry.name)
        .sort(),
    ).toEqual(['Balkon', 'Garten A']);
    await b.controller.join(balkon.id);
    expect(b.controller.getState().needsChoice).toBe(false);
    expect(b.active()).toBe(balkon.id);
    expect(await linkedIds(b)).toEqual([balkon.id]);
  });

  it('setzt bestehende Verknüpfungen beim gleichen Konto fort, ohne Beitrittsregel', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.controller.setConnection('konto-1', provider);
    await a.controller.setConnection(null, null);
    expect(a.controller.getState().phase).toBe('disconnected');
    await a.repository.addEntry(a.first.id, 3);
    await a.controller.setConnection('konto-1', provider);
    expect(a.controller.getState().lastRun).toMatchObject({ status: 'ok', uploaded: 1 });
  });

  it('gleicht Verknüpfungen eines anderen Kontos nicht ab', async () => {
    const first = new FakeProvider();
    const second = new FakeProvider();
    const a = await device('A');
    await a.controller.setConnection('konto-1', first);
    await a.controller.setConnection('konto-2', second);
    // Für Konto 2 gilt wieder die Beitrittsregel: leere Ablage → aktiver Bereich wird abgelegt.
    expect(a.controller.getState().linkOutcome).toMatchObject({ kind: 'created' });
    await a.repository.addEntry(a.first.id, 1);
    await a.controller.syncNow();
    expect((await a.db.syncState.get(a.first.id))?.account).toBe('konto-2');
  });
});

describe('SyncController: Arbeitsbereiche einzeln verknüpfen', () => {
  it('weitere lokale Arbeitsbereiche bleiben lokal, bis sie abgelegt werden; dann werden alle abgeglichen', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.controller.setConnection('konto-1', provider);
    const balkon = await a.repository.createWorkspace('Balkon');
    await a.repository.addEntry(balkon.id, 4);
    await a.controller.syncNow();
    expect(provider.paths().some((path) => path.includes(balkon.id))).toBe(false);

    await a.controller.linkWorkspace(balkon.id);
    expect(await linkedIds(a)).toEqual([a.first.id, balkon.id].sort());
    expect(a.controller.getState().lastRun).toMatchObject({ workspaces: 2, uploaded: 2 });

    const b = await device('B');
    await b.controller.setConnection('konto-1', provider);
    await b.controller.join(a.first.id);
    await b.controller.join(balkon.id);
    expect(await b.repository.total(balkon.id)).toBe(4);
    await b.repository.addEntry(a.first.id, 1);
    await b.repository.addEntry(balkon.id, 1);
    await b.controller.syncNow();
    await a.controller.syncNow();
    expect(await a.repository.total(a.first.id)).toBe(1);
    expect(await a.repository.total(balkon.id)).toBe(5);
  });

  it('Verknüpfung lösen: bleibt lokal erhalten, wird nicht mehr abgeglichen und ist löschbar', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.controller.setConnection('konto-1', provider);
    const balkon = await a.repository.createWorkspace('Balkon');
    await a.controller.linkWorkspace(balkon.id);
    await expect(a.repository.deleteLocalWorkspace(balkon.id)).rejects.toMatchObject({
      code: 'workspace-linked',
    });

    await a.controller.unlink(balkon.id);
    await a.repository.addEntry(balkon.id, 9);
    const before = provider.paths().length;
    await a.controller.syncNow();
    expect(provider.paths()).toHaveLength(before);
    expect(await a.repository.pendingOperations(balkon.id)).toBe(1);
    await a.repository.deleteLocalWorkspace(balkon.id);
    // In der Cloud bleibt alles liegen; ein anderes Gerät kann weiter beitreten.
    expect(provider.paths().some((path) => path.includes(balkon.id))).toBe(true);
  });
});

describe('SyncController: Auslöser und Fehler', () => {
  it('ruft offline und ohne Verbindung nichts auf; die Outbox bleibt erhalten', async () => {
    const provider = new FakeProvider();
    let online = false;
    const a = await device('A', { online: () => online });
    expect(await a.controller.syncNow()).toBeNull();
    await a.controller.setConnection('konto-1', provider);
    expect(a.controller.getState().issue).toMatchObject({ kind: 'offline' });
    expect(provider.calls).toEqual([]);
    online = true;
    await a.controller.setConnection('konto-1', provider);
    expect(a.controller.getState().linkOutcome).toMatchObject({ kind: 'created' });
    expect(await a.repository.pendingOperations()).toBe(0);
  });

  it('P15: 429 wird mit Retry-After wiederholt, volle Ablage bricht ohne Datenverlust ab', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.controller.setConnection('konto-1', provider);
    await a.repository.addEntry(a.first.id, 1);
    a.controller.injectFault({
      kind: 'rate-limit',
      retryAfterSeconds: 2,
      method: 'createIfAbsent',
    });
    expect(a.controller.pendingFaults).toBe(1);
    expect((await a.controller.syncNow())?.status).toBe('ok');
    expect(a.sleeps).toEqual([2000]);

    await a.repository.addEntry(a.first.id, 1);
    a.controller.injectFault({ kind: 'quota', method: 'createIfAbsent' });
    expect((await a.controller.syncNow())?.status).toBe('error');
    expect(a.controller.getState().issue).toMatchObject({ kind: 'quota', workspaceId: a.first.id });
    expect(await a.repository.pendingOperations()).toBe(1);
    expect((await a.controller.syncNow())?.status).toBe('ok');
    expect(a.controller.getState().issue).toBeNull();
  });

  it('simulierte Fehler lassen sich vor dem Auslösen wieder entfernen', async () => {
    const a = await device('A');
    await a.controller.setConnection('konto-1', new FakeProvider());
    a.controller.injectFault({ kind: 'server' });
    a.controller.clearFaults();
    expect(a.controller.pendingFaults).toBe(0);
  });

  it('verlorene Antwort beim Hochladen erzeugt keine Doppelbuchung', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.controller.setConnection('konto-1', provider);
    const b = await device('B');
    await b.controller.setConnection('konto-1', provider);
    await a.repository.addEntry(a.first.id, 7);
    a.controller.injectFault({ kind: 'lost-response', method: 'createIfAbsent' });
    expect((await a.controller.syncNow())?.status).toBe('ok'); // Wiederholung meldet "exists"
    await b.controller.syncNow();
    expect(await b.repository.total(a.first.id)).toBe(7);
  });

  it('gelöschter Cloud-Ordner: hält an und erklärt; lokale Daten bleiben', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.repository.addEntry(a.first.id, 5);
    await a.controller.setConnection('konto-1', provider);
    provider.removePrefix(`Workspaces/${a.first.id}`);
    await a.repository.addEntry(a.first.id, 1);
    expect((await a.controller.syncNow())?.status).toBe('error');
    expect(a.controller.getState()).toMatchObject({
      issue: { kind: 'remote-missing', workspaceId: a.first.id },
      remoteMissing: [a.first.id],
    });
    expect(provider.paths()).toEqual([]);
    expect(await a.repository.total(a.first.id)).toBe(6);
    // Lösen beendet den Hinweis; der Arbeitsbereich bleibt lokal.
    await a.controller.unlink(a.first.id);
    expect(a.controller.getState()).toMatchObject({ issue: null, remoteMissing: [] });
  });

  it('Anmeldefehler der Sitzung wird angezeigt', async () => {
    const a = await device('A');
    a.controller.reportSessionError('invalid_grant');
    expect(a.controller.getState().issue).toMatchObject({
      kind: 'session',
      detail: 'invalid_grant',
    });
  });

  it('ohne App-Key nicht verfügbar; Verbinden ändert nichts', async () => {
    const db = newDatabase('ohne-key');
    opened.push(db);
    const controller = new SyncController({
      repository: new TestRepository(db),
      activeWorkspace: { get: () => null, select: () => undefined },
      available: false,
    });
    await controller.setConnection('konto-1', new FakeProvider());
    expect(controller.getState().phase).toBe('unavailable');
  });
});

describe('SyncController: mehrere Fenster auf einem Gerät', () => {
  it('gleicht im unsichtbaren Fenster nicht ab', async () => {
    const provider = new FakeProvider();
    let visible = true;
    const a = await device('A', { visible: () => visible });
    await a.controller.setConnection('konto-1', provider);
    visible = false;
    provider.calls.length = 0;
    await a.repository.addEntry(a.first.id, 1);
    expect(await a.controller.syncNow()).toBeNull();
    expect(provider.calls).toEqual([]);
    visible = true;
    expect((await a.controller.syncNow())?.uploaded).toBe(1);
  });

  it('meldet ein anderes abgleichendes Fenster und behält das letzte Ergebnis', async () => {
    const provider = new FakeProvider();
    let held = false;
    const lock: SyncLock = {
      run: (name, task) => (held ? Promise.resolve(busy) : memoryLock().run(name, task)),
    };
    const a = await device('A', { lock });
    await a.controller.setConnection('konto-1', provider);
    const before = a.controller.getState().lastRun;
    held = true;
    expect((await a.controller.syncNow())?.status).toBe('busy');
    expect(a.controller.getState()).toMatchObject({ otherWindow: true, lastRun: before });
    held = false;
    await a.controller.syncNow();
    expect(a.controller.getState().otherWindow).toBe(false);
  });

  it('wendet viele Operationen in kleinen Transaktionen an und meldet Fortschritt', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.controller.setConnection('konto-1', provider);
    for (let i = 0; i < 9; i += 1) await a.repository.addEntry(a.first.id, 1);
    await a.controller.syncNow();
    const b = await device('B');
    const steps: string[] = [];
    b.controller.subscribe(() => {
      const step = b.controller.getState().progress?.step;
      if (step && steps.at(-1) !== step) steps.push(step);
    });
    await b.controller.setConnection('konto-1', provider);
    expect(await b.repository.total(a.first.id)).toBe(9);
    expect(steps).toEqual(expect.arrayContaining(['link', 'list', 'download', 'apply']));
    expect(b.controller.getState()).toMatchObject({ progress: null, running: false });
    expect(b.controller.getState().lastRun?.durationMs).toBeGreaterThan(0);
  });
});

describe('SyncController: Fotoinhalte (P12)', () => {
  it('Abbruch nach 2 Teilen wird als Fehler gemeldet und beim nächsten Abgleich fortgesetzt', async () => {
    const provider = new FakeProvider();
    const a = await device('A');
    await a.controller.setConnection('konto-1', provider);
    const lot = await createLot(a.repository, a.first.id, {
      materialType: 'seed',
      unit: 'piece',
      label: 'Bohne',
    });
    const data = new Uint8Array(600 * 1024).map((_, i) => i % 251).buffer;
    const photo = await addPhoto(
      a.repository,
      a.first.id,
      { kind: 'lot', id: lot.id },
      {
        name: 'beet.jpg',
        mimeType: 'image/jpeg',
        data,
      },
    );
    const steps: string[] = [];
    a.controller.subscribe(() => {
      const step = a.controller.getState().transferProgress?.step;
      if (step && steps.at(-1) !== step) steps.push(step);
    });
    // Zwei Teile kommen an, dann scheitern alle fünf Versuche für den dritten.
    a.controller.injectFault({ kind: 'network', method: 'appendUpload', skip: 2 });
    for (let i = 0; i < 4; i += 1) {
      a.controller.injectFault({ kind: 'network', method: 'appendUpload' });
    }
    expect(await a.controller.syncNow()).toMatchObject({ status: 'error', uploaded: 2 });
    expect(a.controller.getState().issue).toMatchObject({
      kind: 'network',
      workspaceId: a.first.id,
    });
    expect(await a.db.transfers.get([photo.workspaceId, photo.sha256])).toMatchObject({
      status: 'uploading',
      offset: 2 * 256 * 1024,
    });
    expect(await a.controller.syncNow()).toMatchObject({ status: 'ok', attachmentsUploaded: 1 });
    expect(a.controller.getState()).toMatchObject({
      issue: null,
      transferProgress: null,
      lastRun: { attachmentsUploaded: 1, attachmentsWaiting: 0 },
    });
    expect(steps).toEqual(['attachment-upload']);
    expect(provider.calls.filter((call) => call.method === 'startUpload')).toHaveLength(1);
    expect(provider.getBinary(`Workspaces/${a.first.id}/Attachments/${photo.sha256}`)?.length).toBe(
      600 * 1024,
    );
  });
});
