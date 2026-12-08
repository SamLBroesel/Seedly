import { afterEach, describe, expect, it } from 'vitest';
import { DropboxAuthError } from '../dropbox/auth';
import { DropboxClient } from '../dropbox/api';
import { DropboxProvider, dropboxRoot, toProviderError } from './dropboxProvider';
import { FakeDropboxServer } from './fakeDropbox';
import { FakeProvider } from './fakeProvider';
import { FaultyProvider } from './faults';
import { ProviderError, UploadOffsetError, type SyncProvider } from './provider';
import {
  closeAll,
  createDevice,
  link,
  newDatabase,
  TestRepository,
  type VirtualDevice,
} from './testing';

// Vertragstests: Jede Provider-Implementierung muss dieselben Zusagen erfüllen (A10).
// Später läuft Google Drive gegen dieselbe Suite.

const tokens = { getAccessToken: async () => 'test', refresh: async () => 'test' };

function dropboxProvider(server = new FakeDropboxServer()) {
  return { server, provider: new DropboxProvider(new DropboxClient(tokens, server.fetch)) };
}

const implementations: [string, () => SyncProvider][] = [
  ['FakeProvider', () => new FakeProvider()],
  ['DropboxProvider', () => dropboxProvider().provider],
  ['FaultyProvider ohne Fehler', () => new FaultyProvider(new FakeProvider())],
];

describe.each(implementations)('Provider-Vertrag: %s', (_name, create) => {
  it('createIfAbsent legt an und meldet danach "exists" ohne zu überschreiben', async () => {
    const provider = create();
    expect(await provider.createIfAbsent('A/b.json', 'eins')).toBe('created');
    expect(await provider.createIfAbsent('A/b.json', 'zwei')).toBe('exists');
    expect((await provider.read('A/b.json'))?.content).toBe('eins');
  });

  it('read liefert null für fehlende Dateien und eine Revision für vorhandene', async () => {
    const provider = create();
    expect(await provider.read('fehlt.json')).toBeNull();
    await provider.createIfAbsent('da.json', 'x');
    expect((await provider.read('da.json'))?.rev).toBeTruthy();
  });

  it('write ist bedingt: neu nur ohne Datei, Überschreiben nur mit aktueller Revision', async () => {
    const provider = create();
    const first = await provider.write('s.json', '1', null);
    await expect(provider.write('s.json', '2', null)).rejects.toMatchObject({ kind: 'conflict' });
    const second = await provider.write('s.json', '2', first.rev);
    await expect(provider.write('s.json', '3', first.rev)).rejects.toMatchObject({
      kind: 'conflict',
    });
    expect(second.rev).not.toBe(first.rev);
    expect((await provider.read('s.json'))?.content).toBe('2');
  });

  it('list liefert rekursiv alle Dateien unterhalb des Präfixes, relativ und sortiert', async () => {
    const provider = create();
    for (const path of ['W/1/O/d1/a.json', 'W/1/O/d1/b.json', 'W/1/O/d2/c.json', 'W/2/x.json']) {
      await provider.createIfAbsent(path, '{}');
    }
    expect(await provider.list('W/1/O/')).toEqual([
      'W/1/O/d1/a.json',
      'W/1/O/d1/b.json',
      'W/1/O/d2/c.json',
    ]);
    expect(await provider.list('Nichts/')).toEqual([]);
  });

  it('listChildren liefert nur direkte Einträge', async () => {
    const provider = create();
    await provider.createIfAbsent('W/1/O/a.json', '{}');
    await provider.createIfAbsent('W/2/snapshot.json', '{}');
    expect(await provider.listChildren('W/')).toEqual(['1', '2']);
    expect(await provider.listChildren('Nichts/')).toEqual([]);
  });

  // ---------- Binärinhalte (Fotos, P12) ----------

  it('Upload-Sitzung: Teile anhängen, abschließen, Inhalt bytegenau lesen', async () => {
    const provider = create();
    const data = bytes(1000);
    const session = await provider.startUpload();
    await provider.appendUpload(session, 0, data.slice(0, 600).buffer);
    await provider.appendUpload(session, 600, data.slice(600).buffer);
    expect(await provider.finishUpload(session, 1000, 'W/1/Attachments/abc')).toBe('created');
    const read = await provider.readBinary('W/1/Attachments/abc');
    expect(read && new Uint8Array(read)).toEqual(data);
    expect(await provider.listChildren('W/1/')).toEqual(['Attachments']);
  });

  it('readBinary liefert null für fehlende Inhalte', async () => {
    const provider = create();
    expect(await provider.readBinary('W/1/Attachments/fehlt')).toBeNull();
  });

  it('falscher Versatz: UploadOffsetError mit bestätigtem Versatz (anhängen und abschließen)', async () => {
    const provider = create();
    const session = await provider.startUpload();
    await provider.appendUpload(session, 0, bytes(100).buffer);
    // Wiederholung eines schon angekommenen Teils (Antwort ging verloren).
    const append = await provider
      .appendUpload(session, 0, bytes(100).buffer)
      .catch((error: unknown) => error);
    expect(append).toBeInstanceOf(UploadOffsetError);
    expect(append).toMatchObject({ correctOffset: 100 });
    const finish = await provider
      .finishUpload(session, 50, 'W/1/Attachments/x')
      .catch((error: unknown) => error);
    expect(finish).toBeInstanceOf(UploadOffsetError);
    expect(finish).toMatchObject({ correctOffset: 100 });
    expect(await provider.finishUpload(session, 100, 'W/1/Attachments/x')).toBe('created');
  });

  it('unbekannte oder abgelaufene Sitzung: not-found', async () => {
    const provider = create();
    await expect(provider.appendUpload('gibt-es-nicht', 0, bytes(10).buffer)).rejects.toMatchObject(
      { kind: 'not-found' },
    );
    await expect(provider.finishUpload('gibt-es-nicht', 0, 'W/x')).rejects.toMatchObject({
      kind: 'not-found',
    });
    // Abgeschlossene Sitzung ist verbraucht.
    const session = await provider.startUpload();
    await provider.appendUpload(session, 0, bytes(10).buffer);
    await provider.finishUpload(session, 10, 'W/y');
    await expect(provider.appendUpload(session, 10, bytes(10).buffer)).rejects.toMatchObject({
      kind: 'not-found',
    });
  });

  it('gleicher Pfad zweimal: "exists", vorhandener Inhalt bleibt', async () => {
    const provider = create();
    const upload = async (data: Uint8Array) => {
      const session = await provider.startUpload();
      await provider.appendUpload(session, 0, data.slice().buffer);
      return provider.finishUpload(session, data.length, 'W/1/Attachments/same');
    };
    expect(await upload(bytes(20, 1))).toBe('created');
    expect(await upload(bytes(20, 2))).toBe('exists');
    const read = await provider.readBinary('W/1/Attachments/same');
    expect(read && new Uint8Array(read)).toEqual(bytes(20, 1));
  });
});

/** Deterministische Testbytes. */
function bytes(length: number, seed = 0): Uint8Array<ArrayBuffer> {
  return new Uint8Array(length).map((_, i) => (i * 31 + seed * 7) % 256);
}

describe('DropboxProvider', () => {
  it('legt alles unter der Produkt-Wurzel /Seedly-App ab, getrennt vom Prototyp', async () => {
    const server = new FakeDropboxServer();
    const { provider } = dropboxProvider(server);
    const prototype = new DropboxProvider(new DropboxClient(tokens, server.fetch), '/Seedly');
    await prototype.createIfAbsent('Workspaces/alt/snapshot.json', '{}');
    await provider.createIfAbsent('Workspaces/neu/snapshot.json', '{}');
    expect(dropboxRoot).toBe('/Seedly-App');
    expect(await provider.listChildren('Workspaces/')).toEqual(['neu']);
  });

  it('429 mit Retry-After wird zu rate-limit', async () => {
    const { server, provider } = dropboxProvider();
    server.failures.push({ status: 429, summary: 'too_many_requests/', retryAfter: 7 });
    const error = await provider.read('x.json').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ kind: 'rate-limit', retryAfterSeconds: 7 });
  });

  it('5xx wird zu server, volle Ablage zu quota', async () => {
    const { server, provider } = dropboxProvider();
    server.failures.push({ status: 503, summary: 'unavailable' });
    await expect(provider.list('W/')).rejects.toMatchObject({ kind: 'server' });
    server.failures.push({ status: 409, summary: 'path/insufficient_space/..' });
    await expect(provider.createIfAbsent('a.json', 'x')).rejects.toMatchObject({ kind: 'quota' });
  });

  it('Upload-Sitzungen liegen unter der Produkt-Wurzel; Serverfehler bleiben wiederholbar', async () => {
    const { server, provider } = dropboxProvider();
    const session = await provider.startUpload();
    await provider.appendUpload(session, 0, bytes(5).buffer);
    expect(await provider.finishUpload(session, 5, 'Workspaces/w/Attachments/h')).toBe('created');
    expect(server.fileData('/Seedly-App/Workspaces/w/Attachments/h')).toEqual(bytes(5));
    expect(server.openSessions).toBe(0);
    server.failures.push({ status: 503, summary: 'unavailable' });
    await expect(provider.readBinary('Workspaces/w/Attachments/h')).rejects.toMatchObject({
      kind: 'server',
    });
  });

  it('ungültige Anfrage ist nicht wiederholbar', async () => {
    const { server, provider } = dropboxProvider();
    server.failures.push({ status: 400, summary: 'Error in call' });
    await expect(provider.read('a.json')).rejects.toMatchObject({ kind: 'other' });
  });

  it('Tokenerneuerung ohne Netz ist ein Netzfehler (wiederholbar), keine Abmeldung', () => {
    expect(toProviderError(new DropboxAuthError('network', 'offline'))).toMatchObject({
      kind: 'network',
    });
    expect(toProviderError(new DropboxAuthError('invalid_grant', 'entzogen'))).toMatchObject({
      kind: 'auth',
    });
  });
});

describe('FaultyProvider vor echtem Provider (Fehlersimulation unter Diagnose)', () => {
  it('verlorene Antwort: Datei ist angelegt, Aufrufer sieht Netzabbruch', async () => {
    const inner = new FakeProvider();
    const faulty = new FaultyProvider(inner);
    faulty.faults.inject({ kind: 'lost-response', method: 'createIfAbsent' });
    await expect(faulty.createIfAbsent('p.json', 'x')).rejects.toMatchObject({ kind: 'network' });
    expect(inner.get('p.json')).toBe('x');
    expect(await faulty.createIfAbsent('p.json', 'x')).toBe('exists');
  });

  it('simulierte Fehler wirken genau einmal und nur auf passende Aufrufe', async () => {
    const faulty = new FaultyProvider(new FakeProvider());
    faulty.faults.inject({ kind: 'quota', method: 'write' });
    expect(await faulty.read('a.json')).toBeNull();
    await expect(faulty.write('a.json', 'x', null)).rejects.toMatchObject({ kind: 'quota' });
    expect(faulty.faults.size).toBe(0);
    await expect(faulty.write('a.json', 'x', null)).resolves.toBeTruthy();
  });

  it('Binärmethoden: verlorene Antwort beim Anhängen, Fehler beim Lesen', async () => {
    const inner = new FakeProvider();
    const faulty = new FaultyProvider(inner);
    const session = await faulty.startUpload();
    faulty.faults.inject({ kind: 'lost-response', method: 'appendUpload' });
    await expect(faulty.appendUpload(session, 0, bytes(10).buffer)).rejects.toMatchObject({
      kind: 'network',
    });
    // Der Teil ist angekommen: Wiederholung meldet den bestätigten Versatz.
    await expect(faulty.appendUpload(session, 0, bytes(10).buffer)).rejects.toMatchObject({
      correctOffset: 10,
    });
    expect(await faulty.finishUpload(session, 10, 'W/b')).toBe('created');
    faulty.faults.inject({ kind: 'server', method: 'readBinary' });
    await expect(faulty.readBinary('W/b')).rejects.toMatchObject({ kind: 'server' });
    expect((await faulty.readBinary('W/b'))?.byteLength).toBe(10);
    expect(faulty.faults.size).toBe(0);
  });
});

describe('Sync über DropboxProvider (simulierte API)', () => {
  let devices: VirtualDevice[] = [];
  afterEach(async () => {
    await closeAll(devices);
    devices = [];
  });

  it('P08: 100, A −20, B +50 → 130 auf beiden Geräten; Snapshot wird geschrieben', async () => {
    const { provider } = dropboxProvider();
    const dbA = newDatabase('DA');
    const ws = await new TestRepository(dbA).createWorkspace('Garten');
    const a = createDevice({ name: 'DA', provider, workspaceId: ws.id, db: dbA });
    const b = createDevice({ name: 'DB', provider, workspaceId: ws.id });
    devices.push(a, b);
    await link(a.db, ws.id);
    await link(b.db, ws.id);
    await a.repo.addEntry(ws.id, 100);
    await a.engine.sync();
    await b.engine.sync();
    await a.repo.addEntry(ws.id, -20);
    await b.repo.addEntry(ws.id, 50);
    for (const d of [b, a, b]) expect((await d.engine.sync()).status).toBe('ok');
    expect(await a.repo.total(ws.id)).toBe(130);
    expect(await b.repo.total(ws.id)).toBe(130);
    expect(await a.engine.writeSnapshot()).toBe('written');
  });
});
