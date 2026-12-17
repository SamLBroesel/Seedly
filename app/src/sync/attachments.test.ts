import { afterEach, describe, expect, it } from 'vitest';
import { sha256Hex } from '../data/hash';
import { DropboxClient } from '../dropbox/api';
import { createLot } from '../inventory/actions';
import { addPhoto, deletePhoto } from '../photos/actions';
import { DropboxProvider } from './dropboxProvider';
import { FakeDropboxServer } from './fakeDropbox';
import { FakeProvider } from './fakeProvider';
import { lostResponse } from './faults';
import { attachmentPath, snapshotPath } from './format';
import { ProviderError, type SyncProvider } from './provider';
import { seededRandom } from './random';
import {
  closeAll,
  createDevice,
  link,
  newDatabase,
  TestRepository,
  testRegistry,
  type VirtualDevice,
} from './testing';

// P12 aus Phase 0, übertragen auf das Produkt: Foto offline ablegen, später übertragen; Hash
// stimmt auf Gerät B; Abbruch wird fortgesetzt; falscher Inhalt wird nie gespeichert.

const chunk = 64 * 1024;
let devices: VirtualDevice[] = [];
afterEach(async () => {
  await closeAll(devices);
  devices = [];
});

function photo(bytes: number, seed = 1): ArrayBuffer {
  const random = seededRandom(seed);
  const data = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i += 1) data[i] = Math.floor(random() * 256);
  return data.buffer;
}

async function setup(provider: SyncProvider, engine: { maxAttempts?: number } = {}) {
  const dbA = newDatabase('A');
  const ws = await new TestRepository(dbA, { entities: testRegistry }).createWorkspace('Garten');
  const options = { uploadChunkSize: chunk, ...engine };
  const a = createDevice({ name: 'A', provider, workspaceId: ws.id, db: dbA, engine: options });
  const b = createDevice({ name: 'B', provider, workspaceId: ws.id, engine: options });
  devices.push(a, b);
  await link(a.db, ws.id);
  await link(b.db, ws.id);
  const lot = await createLot(a.repo, ws.id, {
    materialType: 'seed',
    unit: 'piece',
    label: 'Bohne',
  });
  return { a, b, ws: ws.id, lot };
}

function add(device: VirtualDevice, ws: string, lotId: string, data: ArrayBuffer, name = 'x.jpg') {
  return addPhoto(
    device.repo,
    ws,
    { kind: 'lot', id: lotId },
    { name, mimeType: 'image/jpeg', data },
  );
}

/** Abgleich der Metadaten, danach Übertragung der Inhalte (wie der Controller). */
async function transfer(device: VirtualDevice) {
  expect((await device.engine.sync()).status).toBe('ok');
  return device.engine.transferAttachments();
}

async function storedHash(device: VirtualDevice, sha256: string) {
  const blob = await device.db.blobs.get(sha256);
  return blob ? sha256Hex(blob.data) : null;
}

const count = (provider: FakeProvider, method: string) =>
  provider.calls.filter((call) => call.method === method).length;

describe('P12: Fotoinhalte', () => {
  it('Foto offline ablegen, später hochladen; auf Gerät B identisch (Hash)', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider);
    const data = photo(300_000);
    const attachment = await add(a, ws, lot.id, data, 'beet.jpg');
    expect(attachment.sha256).toBe(await sha256Hex(data));
    expect(await a.db.transfers.get([attachment.workspaceId, attachment.sha256])).toMatchObject({
      status: 'pending',
    });

    expect(await transfer(a)).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(provider.getBinary(attachmentPath(ws, attachment.sha256))?.length).toBe(300_000);
    // 300 000 Bytes in Teilen zu 64 KiB = 5 Teile.
    expect(count(provider, 'appendUpload')).toBe(5);
    expect(await a.db.transfers.get([attachment.workspaceId, attachment.sha256])).toMatchObject({
      status: 'done',
      sessionId: null,
      offset: 300_000,
    });

    expect(await transfer(b)).toMatchObject({ status: 'ok', downloaded: 1, waiting: 0 });
    expect(await b.db.attachments.get(attachment.id)).toMatchObject({ sha256: attachment.sha256 });
    expect(await b.db.transfers.get([attachment.workspaceId, attachment.sha256])).toMatchObject({
      status: 'done',
    });
    expect(await storedHash(b, attachment.sha256)).toBe(attachment.sha256);
    expect(await b.db.blobs.get(attachment.sha256)).toMatchObject({
      mimeType: 'image/jpeg',
      size: 300_000,
    });
    // Nichts mehr zu tun: kein zweiter Upload, kein erneuter Download.
    expect(await transfer(a)).toMatchObject({ uploaded: 0, downloaded: 0 });
    expect(await transfer(b)).toMatchObject({ uploaded: 0, downloaded: 0 });
    expect(count(provider, 'startUpload')).toBe(1);
  });

  it('Fortschritt meldet Bytes je Foto', async () => {
    const provider = new FakeProvider();
    const dbA = newDatabase('A');
    const ws = await new TestRepository(dbA, { entities: testRegistry }).createWorkspace('Garten');
    const steps: { step: string; done?: number; total?: number }[] = [];
    const a = createDevice({
      name: 'A',
      provider,
      workspaceId: ws.id,
      db: dbA,
      engine: { uploadChunkSize: chunk, onProgress: (progress) => steps.push(progress) },
    });
    devices.push(a);
    await link(a.db, ws.id);
    const lot = await createLot(a.repo, ws.id, { materialType: 'seed', unit: 'piece', label: 'B' });
    await add(a, ws.id, lot.id, photo(100_000));
    await transfer(a);
    const uploads = steps.filter((progress) => progress.step === 'attachment-upload');
    expect(uploads.map((progress) => progress.done)).toEqual([0, chunk, 100_000]);
    expect(uploads.every((progress) => progress.total === 100_000)).toBe(true);
  });

  it('abgebrochener Upload wird an der bestätigten Stelle fortgesetzt', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider, { maxAttempts: 1 });
    const attachment = await add(a, ws, lot.id, photo(600_000, 7), 'gross.jpg');
    await a.engine.sync();
    // Netz bricht nach drei bestätigten Teilen weg (kein Wiederholen: maxAttempts 1).
    const realAppend = provider.appendUpload.bind(provider);
    let appended = 0;
    provider.appendUpload = async (...args) => {
      appended += 1;
      if (appended === 4) throw new ProviderError('network', 'Netz weg (simuliert)');
      return realAppend(...args);
    };
    const failed = await a.engine.transferAttachments();
    expect(failed).toMatchObject({ status: 'error', error: { kind: 'network' } });
    const saved = await a.db.transfers.get([attachment.workspaceId, attachment.sha256]);
    expect(saved).toMatchObject({ status: 'uploading', offset: 3 * chunk, lastError: 'network' });

    // Neustart der App: gleiche Datenbank, neuer Lauf setzt fort statt neu zu beginnen.
    provider.appendUpload = realAppend;
    const before = count(provider, 'appendUpload');
    expect(await a.engine.transferAttachments()).toMatchObject({ status: 'ok', uploaded: 1 });
    const remainingChunks = Math.ceil((600_000 - 3 * chunk) / chunk);
    expect(count(provider, 'appendUpload') - before).toBe(remainingChunks);
    expect(count(provider, 'startUpload')).toBe(1);

    expect(await transfer(b)).toMatchObject({ downloaded: 1 });
    expect(await storedHash(b, attachment.sha256)).toBe(attachment.sha256);
  });

  it('verlorene Antwort beim Anhängen: weiter am bestätigten Versatz, Inhalt korrekt', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider);
    const attachment = await add(a, ws, lot.id, photo(200_000, 3));
    // Der zweite Teil kommt an, die Antwort geht verloren; der Wiederholversuch erhält
    // incorrect_offset und setzt an der bestätigten Stelle fort.
    provider.inject({ kind: 'lost-response', method: 'appendUpload', skip: 1 });
    expect(await transfer(a)).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(provider.getBinary(attachmentPath(ws, attachment.sha256))?.length).toBe(200_000);
    expect(await transfer(b)).toMatchObject({ downloaded: 1, rejected: [] });
    expect(await storedHash(b, attachment.sha256)).toBe(attachment.sha256);
  });

  it('verlorene Antwort beim Abschließen: Datei existiert schon, gilt als hochgeladen', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider);
    const attachment = await add(a, ws, lot.id, photo(100_000, 5));
    provider.inject({ kind: 'lost-response', method: 'finishUpload' });
    expect(await transfer(a)).toMatchObject({ status: 'ok', uploaded: 1 });
    // Sitzung war verbraucht: einmal neu begonnen, Abschluss meldet "exists".
    expect(count(provider, 'startUpload')).toBe(2);
    expect(provider.openSessions).toBe(0);
    expect(await transfer(b)).toMatchObject({ downloaded: 1 });
    expect(await storedHash(b, attachment.sha256)).toBe(attachment.sha256);
  });

  it('abgelaufene Sitzung: Upload beginnt neu und gelingt', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider, { maxAttempts: 1 });
    const attachment = await add(a, ws, lot.id, photo(200_000, 4));
    await a.engine.sync();
    provider.inject({ kind: 'network', method: 'appendUpload', skip: 1 });
    expect((await a.engine.transferAttachments()).status).toBe('error');
    expect(await a.db.transfers.get([attachment.workspaceId, attachment.sha256])).toMatchObject({
      status: 'uploading',
    });
    provider.expireSessions();
    expect(await a.engine.transferAttachments()).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(count(provider, 'startUpload')).toBe(2);
    expect(await transfer(b)).toMatchObject({ downloaded: 1 });
    expect(await storedHash(b, attachment.sha256)).toBe(attachment.sha256);
  });

  it('Sitzung verfällt immer wieder: nach zwei Neustarts Fehler, Zustand bleibt erhalten', async () => {
    const provider = new FakeProvider();
    const { a, ws, lot } = await setup(provider, { maxAttempts: 1 });
    const attachment = await add(a, ws, lot.id, photo(1000, 4));
    await a.engine.sync();
    provider.inject(
      { kind: 'not-found', method: 'appendUpload' },
      { kind: 'not-found', method: 'appendUpload' },
      { kind: 'not-found', method: 'appendUpload' },
    );
    expect(await a.engine.transferAttachments()).toMatchObject({
      status: 'error',
      error: { kind: 'not-found' },
    });
    expect(count(provider, 'startUpload')).toBe(3);
    expect(await a.db.transfers.get([attachment.workspaceId, attachment.sha256])).toMatchObject({
      lastError: 'not-found',
    });
    expect(await a.engine.transferAttachments()).toMatchObject({ status: 'ok', uploaded: 1 });
  });

  it('falscher Inhalt in der Cloud wird nicht übernommen, sondern in Quarantäne gemeldet', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider);
    const attachment = await add(a, ws, lot.id, photo(1000));
    await transfer(a);
    const path = attachmentPath(ws, attachment.sha256);
    const corrupt = new Uint8Array(provider.getBinary(path) ?? []);
    corrupt[10] = (corrupt[10] ?? 0) ^ 0xff;
    provider.putBinary(path, corrupt);
    expect(await transfer(b)).toMatchObject({ status: 'ok', downloaded: 0, rejected: [path] });
    expect(await b.db.blobs.get(attachment.sha256)).toBeUndefined();
    expect(await b.db.quarantine.get(path)).toMatchObject({ workspaceId: ws });
    // Abgeschnittener Inhalt (falsche Größe) ebenso.
    provider.putBinary(path, corrupt.slice(0, 500));
    expect(await transfer(b)).toMatchObject({ downloaded: 0, rejected: [path] });
    expect(await b.db.blobs.count()).toBe(0);
  });

  it('Metadaten vor dem Inhalt: Gerät B wartet und lädt später', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider);
    const attachment = await add(a, ws, lot.id, photo(1000));
    await a.engine.sync(); // nur Metadaten
    expect(await transfer(b)).toMatchObject({ status: 'ok', downloaded: 0, waiting: 1 });
    expect(await b.db.attachments.get(attachment.id)).toBeDefined();
    expect(await b.db.transfers.get([attachment.workspaceId, attachment.sha256])).toMatchObject({
      status: 'missing',
    });
    expect(await b.db.blobs.get(attachment.sha256)).toBeUndefined();
    await a.engine.transferAttachments();
    expect(await transfer(b)).toMatchObject({ downloaded: 1, waiting: 0 });
    expect(await b.db.transfers.get([attachment.workspaceId, attachment.sha256])).toMatchObject({
      status: 'done',
    });
    expect(await storedHash(b, attachment.sha256)).toBe(attachment.sha256);
  });

  it('gleicher Inhalt zweimal: ein Blob, ein Upload, auf B ein Download', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider);
    const data = photo(5000);
    await add(a, ws, lot.id, data, '1.jpg');
    await add(a, ws, lot.id, data, '2.jpg');
    expect(await a.db.blobs.count()).toBe(1);
    expect(await a.db.attachments.count()).toBe(2);
    expect(await transfer(a)).toMatchObject({ uploaded: 1 });
    expect(count(provider, 'startUpload')).toBe(1);
    expect(await transfer(b)).toMatchObject({ downloaded: 1 });
    expect(await b.db.attachments.count()).toBe(2);
    expect(await b.db.blobs.count()).toBe(1);
  });

  it('gelöschtes Foto: Inhalt wird weder hoch- noch heruntergeladen', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider);
    const attachment = await add(a, ws, lot.id, photo(1000));
    await deletePhoto(a.repo, ws, attachment.id);
    expect(await transfer(a)).toMatchObject({ uploaded: 0 });
    expect(await transfer(b)).toMatchObject({ downloaded: 0, waiting: 0 });
    expect(count(provider, 'startUpload')).toBe(0);
  });

  it('Snapshot enthält die Metadaten, aber keine Inhalte; neues Gerät lädt danach den Inhalt', async () => {
    const provider = new FakeProvider();
    const { a, ws, lot } = await setup(provider);
    const attachment = await add(a, ws, lot.id, photo(2000, 11));
    await transfer(a);
    expect(await a.engine.writeSnapshot()).toBe('written');
    const snapshot = JSON.parse(provider.get(snapshotPath(ws)) ?? '{}') as {
      entities: Record<string, { sha256?: string; data?: unknown }[]>;
    };
    expect(snapshot.entities.attachment).toHaveLength(1);
    expect(snapshot.entities.attachment?.[0]?.data).toBeUndefined();
    expect(Object.keys(snapshot.entities)).not.toContain('blob');

    const c = createDevice({
      name: 'C',
      provider,
      workspaceId: ws,
      engine: { uploadChunkSize: chunk },
    });
    devices.push(c);
    await link(c.db, ws);
    expect(await c.engine.bootstrapFromSnapshot()).toBe('loaded');
    expect(await transfer(c)).toMatchObject({ downloaded: 1 });
    expect(await storedHash(c, attachment.sha256)).toBe(attachment.sha256);
  });

  it('nicht verknüpfter Arbeitsbereich: keine Übertragung', async () => {
    const provider = new FakeProvider();
    const { a, ws, lot } = await setup(provider);
    await add(a, ws, lot.id, photo(1000));
    await a.db.syncState.delete(ws);
    expect(await a.engine.transferAttachments()).toMatchObject({
      status: 'error',
      error: { kind: 'not-linked' },
    });
    expect(count(provider, 'startUpload')).toBe(0);
  });
});

describe('P12 über DropboxProvider (simulierte API)', () => {
  const tokens = { getAccessToken: async () => 't', refresh: async () => 't' };

  it('Upload-Sitzung mit verlorener Antwort (incorrect_offset) und Hash-Prüfung auf Gerät B', async () => {
    const server = new FakeDropboxServer();
    const inner = new DropboxProvider(new DropboxClient(tokens, server.fetch));
    // Antwort auf den zweiten Teil geht verloren: Dropbox meldet beim Wiederholen incorrect_offset.
    let appends = 0;
    const provider: SyncProvider = Object.assign(Object.create(inner) as DropboxProvider, {
      appendUpload: async (id: string, offset: number, data: ArrayBuffer) => {
        await inner.appendUpload(id, offset, data);
        appends += 1;
        if (appends === 2) throw lostResponse();
      },
    });
    const { a, b, ws, lot } = await setup(provider);
    const attachment = await add(a, ws, lot.id, photo(250_000, 9), 'beet.jpg');
    expect(await transfer(a)).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(server.openSessions).toBe(0);
    expect(server.fileData(`/Seedly-App/${attachmentPath(ws, attachment.sha256)}`)?.length).toBe(
      250_000,
    );
    expect(await transfer(b)).toMatchObject({ status: 'ok', downloaded: 1 });
    expect(await storedHash(b, attachment.sha256)).toBe(attachment.sha256);
  });

  it('abgelaufene Sitzung und noch fehlender Inhalt', async () => {
    const server = new FakeDropboxServer();
    const inner = new DropboxProvider(new DropboxClient(tokens, server.fetch));
    // Netz bricht beim zweiten Teil weg; danach verfällt die Sitzung bei Dropbox.
    let appends = 0;
    const provider: SyncProvider = Object.assign(Object.create(inner) as DropboxProvider, {
      appendUpload: async (id: string, offset: number, data: ArrayBuffer) => {
        appends += 1;
        if (appends === 2) throw new ProviderError('network', 'Netz weg (simuliert)');
        await inner.appendUpload(id, offset, data);
      },
    });
    const { a, b, ws, lot } = await setup(provider, { maxAttempts: 1 });
    const attachment = await add(a, ws, lot.id, photo(150_000, 2));
    await a.engine.sync();
    expect(await transfer(b)).toMatchObject({ waiting: 1 });
    expect(await a.engine.transferAttachments()).toMatchObject({
      status: 'error',
      error: { kind: 'network' },
    });
    expect(server.openSessions).toBe(1);
    server.expireSessions();
    // not_found beim Anhängen → neue Sitzung, kompletter Upload.
    expect(await a.engine.transferAttachments()).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(await transfer(b)).toMatchObject({ downloaded: 1, waiting: 0 });
    expect(await storedHash(b, attachment.sha256)).toBe(attachment.sha256);
  });
});

describe('Fotoinhalte in mehreren Arbeitsbereichen', () => {
  it('gleicher Inhalt in einem zweiten Arbeitsbereich wird auch dorthin übertragen', async () => {
    const provider = new FakeProvider();
    const { a, ws, lot } = await setup(provider);
    const data = photo(70_000, 7);
    const first = await add(a, ws, lot.id, data);
    expect(await transfer(a)).toMatchObject({ uploaded: 1 });

    // Zweiter Arbeitsbereich auf demselben Gerät, eigener Abgleich (eigener Cloud-Ordner).
    const balkon = await a.repo.createWorkspace('Balkon');
    const a2 = createDevice({ name: 'A2', provider, workspaceId: balkon.id, db: a.db });
    devices.push(a2);
    await link(a.db, balkon.id);
    const otherLot = await createLot(a.repo, balkon.id, {
      materialType: 'seed',
      unit: 'piece',
      label: 'Erbse',
    });
    const second = await add(a2, balkon.id, otherLot.id, data);
    expect(second.sha256).toBe(first.sha256);
    expect(await a.db.blobs.count()).toBe(1);
    expect(await a.db.transfers.get([balkon.id, second.sha256])).toMatchObject({
      status: 'pending',
    });
    expect(await transfer(a2)).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(provider.getBinary(attachmentPath(balkon.id, second.sha256))?.length).toBe(70_000);
    expect(await a.db.transfers.get([ws, first.sha256])).toMatchObject({ status: 'done' });
  });
});
