import { afterEach, describe, expect, it } from 'vitest';
import { DropboxClient } from '../dropbox/api';
import { DropboxProvider } from './dropboxProvider';
import { FakeDropboxServer } from './fakeDropbox';
import { FakeProvider } from './fakeProvider';
import { FaultyProvider } from './faults';
import { ProviderError, type SyncProvider } from './provider';
import { closeAll, createDevice, newDatabase, stockOf, type VirtualDevice } from './testing';
import { Repository } from '../data/repository';

// Vertragstests: Jede Provider-Implementierung muss dieselben Zusagen erfüllen (A10).
// Später läuft Google Drive gegen dieselbe Suite.

const tokens = { getAccessToken: async () => 'test', refresh: async () => 'test' };

function dropboxProvider(server = new FakeDropboxServer()) {
  return { server, provider: new DropboxProvider(new DropboxClient(tokens, server.fetch)) };
}

const implementations: [string, () => SyncProvider][] = [
  ['FakeProvider', () => new FakeProvider()],
  ['DropboxProvider', () => dropboxProvider().provider],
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
});

describe('DropboxProvider: Fehlerabbildung', () => {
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

  it('ungültige Anfrage ist nicht wiederholbar', async () => {
    const { server, provider } = dropboxProvider();
    server.failures.push({ status: 400, summary: 'Error in call' });
    await expect(provider.read('a.json')).rejects.toMatchObject({ kind: 'other' });
  });
});

describe('FaultyProvider vor echtem Provider (Gerätetest P15)', () => {
  it('verlorene Antwort: Datei ist angelegt, Aufrufer sieht Netzabbruch', async () => {
    const inner = new FakeProvider();
    const faulty = new FaultyProvider(inner);
    faulty.faults.inject({ kind: 'lost-response', method: 'createIfAbsent' });
    await expect(faulty.createIfAbsent('p.json', 'x')).rejects.toMatchObject({ kind: 'network' });
    expect(inner.get('p.json')).toBe('x');
    expect(await faulty.createIfAbsent('p.json', 'x')).toBe('exists');
  });
});

describe('Sync über DropboxProvider (simulierte API)', () => {
  let devices: VirtualDevice[] = [];
  afterEach(async () => {
    await closeAll(devices);
    devices = [];
  });

  it('P08: 100, A −20, B +50 → 130 auf beiden Geräten', async () => {
    const { provider } = dropboxProvider();
    const dbA = newDatabase('DA');
    const ws = await new Repository(dbA).ensureWorkspace('Garten');
    const a = createDevice({ name: 'DA', provider, workspaceId: ws.id, db: dbA });
    const b = createDevice({ name: 'DB', provider, workspaceId: ws.id });
    devices.push(a, b);
    const lot = await a.repo.createLot({
      workspaceId: ws.id,
      name: 'Bohne',
      unit: 'piece',
      initialQuantity: 100,
    });
    await a.engine.sync();
    await b.engine.sync();
    await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 20, reason: 'outbound' });
    await b.repo.addMovement({ lotId: lot.id, direction: 'in', amount: 50, reason: 'inbound' });
    for (const d of [b, a, b]) expect((await d.engine.sync()).status).toBe('ok');
    expect(await stockOf(a, ws.id, 'Bohne')).toBe(130);
    expect(await stockOf(b, ws.id, 'Bohne')).toBe(130);
    expect(await a.engine.writeSnapshot()).toBe('written');
  });
});
