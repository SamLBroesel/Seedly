import { afterEach, describe, expect, it } from 'vitest';
import { DropboxClient } from '../dropbox/api';
import { sha256Hex } from '../data/hash';
import { DropboxProvider } from './dropboxProvider';
import { FakeDropboxServer } from './fakeDropbox';
import { FakeProvider } from './fakeProvider';
import { lostResponse } from './faults';
import { attachmentPath } from './format';
import { ProviderError, type SyncProvider } from './provider';
import { seededRandom } from './random';
import { closeAll, createDevice, newDatabase, type VirtualDevice } from './testing';
import { Repository } from '../data/repository';

// P12: Foto offline ablegen, später übertragen; Hash stimmt auf Gerät B; Abbruch wird fortgesetzt.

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
  const ws = await new Repository(dbA).ensureWorkspace('Garten');
  const options = { uploadChunkSize: chunk, ...engine };
  const a = createDevice({ name: 'A', provider, workspaceId: ws.id, db: dbA, engine: options });
  const b = createDevice({ name: 'B', provider, workspaceId: ws.id, engine: options });
  devices.push(a, b);
  const lot = await a.repo.createLot({
    workspaceId: ws.id,
    name: 'Bohne',
    unit: 'piece',
    initialQuantity: 1,
  });
  return { a, b, ws: ws.id, lot };
}

async function transfer(device: VirtualDevice) {
  expect((await device.engine.sync()).status).toBe('ok');
  return device.engine.transferAttachments();
}

describe('P12: Anhänge', () => {
  it('Foto offline ablegen, später hochladen; auf Gerät B identisch (Hash)', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider);
    const data = photo(300_000);
    const attachment = await a.repo.addAttachment({
      lotId: lot.id,
      name: 'beet.jpg',
      mimeType: 'image/jpeg',
      data,
    });
    expect(attachment.sha256).toBe(await sha256Hex(data));
    expect(await transfer(a)).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(provider.getBinary(attachmentPath(ws, attachment.sha256))?.length).toBe(300_000);
    // 300 000 Bytes in Teilen zu 64 KiB = 5 Teile.
    expect(provider.calls.filter((call) => call.method === 'appendUpload')).toHaveLength(5);

    expect(await transfer(b)).toMatchObject({ status: 'ok', downloaded: 1 });
    const [view] = await b.repo.listAttachments(lot.id);
    expect(view).toMatchObject({ local: true, transfer: { status: 'done' } });
    const stored = await b.repo.getBlob(attachment.sha256);
    expect(await sha256Hex(stored?.data ?? new ArrayBuffer(0))).toBe(attachment.sha256);
    expect(await transfer(a)).toMatchObject({ uploaded: 0, downloaded: 0 });
  });

  it('abgebrochener Upload wird an der bestätigten Stelle fortgesetzt', async () => {
    const provider = new FakeProvider();
    const { a, b, lot } = await setup(provider, { maxAttempts: 1 });
    const attachment = await a.repo.addAttachment({
      lotId: lot.id,
      name: 'gross.jpg',
      mimeType: 'image/jpeg',
      data: photo(600_000, 7),
    });
    await a.engine.sync();
    // Netz bricht nach drei bestätigten Teilen weg (kein Wiederholen: maxAttempts 1).
    const realAppend = provider.appendUpload.bind(provider);
    let appended = 0;
    provider.appendUpload = async (...args) => {
      appended += 1;
      if (appended === 4) throw new ProviderError('network', 'Netz weg (simuliert)');
      return realAppend(...args);
    };
    const appends = () => provider.calls.filter((c) => c.method === 'appendUpload').length;
    const failed = await a.engine.transferAttachments();
    expect(failed).toMatchObject({ status: 'error', error: { kind: 'network' } });
    const saved = await a.db.transfers.get(attachment.sha256);
    expect(saved?.status).toBe('uploading');
    expect(saved?.offset).toBeGreaterThan(0);
    expect(saved?.offset).toBeLessThan(600_000);

    // Neustart der App: gleiche Datenbank, neuer Lauf setzt fort statt neu zu beginnen.
    provider.appendUpload = realAppend;
    const before = appends();
    expect(await a.engine.transferAttachments()).toMatchObject({ status: 'ok', uploaded: 1 });
    const remainingChunks = Math.ceil((600_000 - (saved?.offset ?? 0)) / chunk);
    expect(appends() - before).toBe(remainingChunks);
    expect(provider.calls.filter((c) => c.method === 'startUpload')).toHaveLength(1);

    expect(await transfer(b)).toMatchObject({ downloaded: 1 });
    const stored = await b.repo.getBlob(attachment.sha256);
    expect(await sha256Hex(stored?.data ?? new ArrayBuffer(0))).toBe(attachment.sha256);
  });

  it('verlorene Antwort beim Anhängen: weiter am bestätigten Versatz, Inhalt korrekt', async () => {
    const provider = new FakeProvider();
    const { a, b, lot } = await setup(provider);
    const attachment = await a.repo.addAttachment({
      lotId: lot.id,
      name: 'x.jpg',
      mimeType: 'image/jpeg',
      data: photo(200_000, 3),
    });
    provider.inject({ kind: 'lost-response', method: 'appendUpload' });
    expect(await transfer(a)).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(await transfer(b)).toMatchObject({ downloaded: 1, rejected: [] });
    const stored = await b.repo.getBlob(attachment.sha256);
    expect(await sha256Hex(stored?.data ?? new ArrayBuffer(0))).toBe(attachment.sha256);
  });

  it('abgelaufene Sitzung: Upload beginnt neu und gelingt', async () => {
    const provider = new FakeProvider();
    const { a, lot } = await setup(provider, { maxAttempts: 1 });
    await a.repo.addAttachment({
      lotId: lot.id,
      name: 'x.jpg',
      mimeType: 'image/jpeg',
      data: photo(200_000, 4),
    });
    await a.engine.sync();
    let calls = 0;
    const realAppend = provider.appendUpload.bind(provider);
    provider.appendUpload = async (...args) => {
      calls += 1;
      if (calls === 2) throw new ProviderError('network', 'weg');
      return realAppend(...args);
    };
    expect((await a.engine.transferAttachments()).status).toBe('error');
    provider.appendUpload = realAppend;
    provider.expireSessions();
    expect(await a.engine.transferAttachments()).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(provider.calls.filter((c) => c.method === 'startUpload')).toHaveLength(2);
  });

  it('falscher Inhalt in der Cloud wird nicht übernommen', async () => {
    const provider = new FakeProvider();
    const { a, b, ws, lot } = await setup(provider);
    const attachment = await a.repo.addAttachment({
      lotId: lot.id,
      name: 'x.jpg',
      mimeType: 'image/jpeg',
      data: photo(1000),
    });
    await transfer(a);
    const path = attachmentPath(ws, attachment.sha256);
    const corrupt = new Uint8Array(provider.getBinary(path) ?? []);
    corrupt[10] = (corrupt[10] ?? 0) ^ 0xff;
    provider.putBinary(path, corrupt);
    expect(await transfer(b)).toMatchObject({ downloaded: 0, rejected: [path] });
    expect(await b.repo.getBlob(attachment.sha256)).toBeUndefined();
    expect(await b.db.quarantine.get(path)).toBeDefined();
  });

  it('Metadaten vor dem Inhalt: Gerät B wartet und lädt später', async () => {
    const provider = new FakeProvider();
    const { a, b, lot } = await setup(provider);
    await a.repo.addAttachment({
      lotId: lot.id,
      name: 'x.jpg',
      mimeType: 'image/jpeg',
      data: photo(1000),
    });
    await a.engine.sync(); // nur Metadaten
    expect(await transfer(b)).toMatchObject({ downloaded: 0, waiting: 1 });
    expect((await b.repo.listAttachments(lot.id))[0]).toMatchObject({
      local: false,
      transfer: { status: 'missing' },
    });
    await a.engine.transferAttachments();
    expect(await transfer(b)).toMatchObject({ downloaded: 1, waiting: 0 });
  });

  it('gleicher Inhalt zweimal: ein Blob, ein Upload; Größenlimit', async () => {
    const provider = new FakeProvider();
    const { a, lot } = await setup(provider);
    const data = photo(5000);
    await a.repo.addAttachment({ lotId: lot.id, name: '1.jpg', mimeType: 'image/jpeg', data });
    await a.repo.addAttachment({ lotId: lot.id, name: '2.jpg', mimeType: 'image/jpeg', data });
    expect(await a.db.blobs.count()).toBe(1);
    expect(await transfer(a)).toMatchObject({ uploaded: 1 });
    await expect(
      a.repo.addAttachment({
        lotId: lot.id,
        name: 'leer.jpg',
        mimeType: 'image/jpeg',
        data: new ArrayBuffer(0),
      }),
    ).rejects.toMatchObject({ code: 'attachment-size' });
    // Hartes Limit 5 MB (nach dem Verkleinern).
    await expect(
      a.repo.addAttachment({
        lotId: lot.id,
        name: 'riesig.jpg',
        mimeType: 'image/jpeg',
        data: new ArrayBuffer(5 * 1024 * 1024 + 1),
      }),
    ).rejects.toMatchObject({ code: 'attachment-size' });
  });
});

describe('P12 über DropboxProvider (simulierte API)', () => {
  it('Upload-Sitzung mit verlorener Antwort und Hash-Prüfung auf Gerät B', async () => {
    const server = new FakeDropboxServer();
    const tokens = { getAccessToken: async () => 't', refresh: async () => 't' };
    const inner = new DropboxProvider(new DropboxClient(tokens, server.fetch));
    // Antwort auf den zweiten Teil geht verloren: Dropbox meldet beim Wiederholen incorrect_offset.
    let appends = 0;
    const provider: SyncProvider = Object.assign(Object.create(inner) as DropboxProvider, {
      appendUpload: async (id: string, offset: number, data: ArrayBuffer) => {
        await inner.appendUpload(id, offset, data);
        appends += 1;
        if (appends === 2) {
          throw lostResponse();
        }
      },
    });
    const { a, b, lot } = await setup(provider);
    const attachment = await a.repo.addAttachment({
      lotId: lot.id,
      name: 'beet.jpg',
      mimeType: 'image/jpeg',
      data: photo(250_000, 9),
    });
    expect(await transfer(a)).toMatchObject({ status: 'ok', uploaded: 1 });
    expect(server.openSessions).toBe(0);
    expect(await transfer(b)).toMatchObject({ status: 'ok', downloaded: 1 });
    const stored = await b.repo.getBlob(attachment.sha256);
    expect(await sha256Hex(stored?.data ?? new ArrayBuffer(0))).toBe(attachment.sha256);
  });
});
