import { afterEach, describe, expect, it } from 'vitest';
import { FakeProvider } from '../sync/fakeProvider';
import {
  closeAll,
  createDevice,
  digest,
  newDatabase,
  stockOf,
  type VirtualDevice,
} from '../sync/testing';
import {
  BackupFormatError,
  exportBackup,
  manifestSchema,
  readBackup,
  restoreBackup,
} from './backupFile';
import { currentDatabaseVersion, type SeedlyDatabase } from './db';
import { sha256Hex } from './hash';
import { Repository } from './repository';

// P14: Export, lokale Daten löschen, Import – Daten und Fotos vollständig wiederhergestellt.

const opened: SeedlyDatabase[] = [];
let devices: VirtualDevice[] = [];
afterEach(async () => {
  await closeAll(devices);
  devices = [];
  for (const db of opened.splice(0)) {
    db.close();
    await db.delete();
  }
});

function database(name: string) {
  const db = newDatabase(name);
  opened.push(db);
  return db;
}

function bytes(length: number, seed: number): ArrayBuffer {
  const data = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) data[i] = (i * 31 + seed) % 256;
  return data.buffer;
}

async function populated() {
  const db = database('quelle');
  const repo = new Repository(db);
  const ws = await repo.ensureWorkspace('Garten');
  const lot = await repo.createLot({
    workspaceId: ws.id,
    name: 'Bohne',
    unit: 'piece',
    initialQuantity: 100,
  });
  await repo.addMovement({ lotId: lot.id, direction: 'out', amount: 30, reason: 'outbound' });
  await repo.addNote({ lotId: lot.id, text: 'Keimtest' });
  await repo.createTask({ lotId: lot.id, title: 'Aussaat', quantity: 5 });
  const photo = await repo.addAttachment({
    lotId: lot.id,
    name: 'beet.jpg',
    mimeType: 'image/jpeg',
    data: bytes(70_000, 1),
  });
  const balkon = await repo.createWorkspace('Balkon');
  await repo.createLot({
    workspaceId: balkon.id,
    name: 'Kresse',
    unit: 'gram',
    initialQuantity: 50,
  });
  return { db, repo, ws, lot, photo };
}

/** Fachzustand ohne Gerätedaten (Kennung, Outbox, Sync-Verwaltung). */
async function business(db: SeedlyDatabase) {
  const full = JSON.parse(await digest(db)) as Record<string, unknown>;
  const blobs = await Promise.all(
    (await db.blobs.toArray()).map(async (blob) => [blob.sha256, await sha256Hex(blob.data)]),
  );
  return { ...full, blobs: blobs.sort() };
}

/** Manifest einer Datei umschreiben (für Fehlerfälle). */
async function withManifest(blob: Blob, change: (manifest: Record<string, unknown>) => void) {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const length = new DataView(head.buffer).getUint32(12, true);
  const manifest = JSON.parse(await blob.slice(16, 16 + length).text()) as Record<string, unknown>;
  change(manifest);
  const encoded = new TextEncoder().encode(JSON.stringify(manifest));
  new DataView(head.buffer).setUint32(12, encoded.byteLength, true);
  return new Blob([head, encoded, blob.slice(16 + length)]);
}

async function flipByte(blob: Blob, position: number): Promise<Blob> {
  const data = new Uint8Array(await blob.arrayBuffer());
  data[position] = (data[position] ?? 0) ^ 0xff;
  return new Blob([data]);
}

describe('P14: Sicherung und Wiederherstellung', () => {
  it('Rundreise: Daten und Fotos nach Löschen vollständig wieder da, neue Gerätekennung', async () => {
    const { db, photo } = await populated();
    const before = await business(db);
    const oldDevice = (await db.meta.get('device'))?.deviceId;
    const { blob, manifest } = await exportBackup(db, { appVersion: 'test' });
    expect(manifest).toMatchObject({ dbVersion: currentDatabaseVersion, deviceId: oldDevice });
    expect(manifest.attachments).toHaveLength(1);

    // Lokale Datenbank löschen (wie im Test vorgesehen) und aus der Datei wiederherstellen.
    const target = database('ziel');
    const parsed = await readBackup(blob);
    expect(parsed.preview.workspaces).toEqual([
      expect.objectContaining({
        name: 'Garten',
        lots: 1,
        movements: 2,
        notes: 1,
        tasks: 1,
        photos: 1,
      }),
      expect.objectContaining({ name: 'Balkon', lots: 1, movements: 1 }),
    ]);
    expect(parsed.preview.photoBytes).toBe(70_000);
    const { deviceId } = await restoreBackup(target, parsed);
    expect(deviceId).not.toBe(oldDevice);
    expect(await business(target)).toEqual(before);
    const stored = await new Repository(target).getBlob(photo.sha256);
    expect(await sha256Hex(stored?.data ?? new ArrayBuffer(0))).toBe(photo.sha256);
    // Ausstehende Operationen werden als neue Operationen dieses Geräts gesendet.
    const outbox = await target.outbox.toArray();
    expect(outbox.every((entry) => entry.deviceId === deviceId && entry.status === 'pending')).toBe(
      true,
    );
    expect(outbox).toHaveLength(await db.outbox.count());
  });

  it('ersetzt vorhandene Daten vollständig', async () => {
    const { db } = await populated();
    const { blob } = await exportBackup(db, { appVersion: 'test' });
    const target = database('ziel');
    const other = new Repository(target);
    const ws = await other.ensureWorkspace('Alt');
    await other.createLot({
      workspaceId: ws.id,
      name: 'Verschwindet',
      unit: 'piece',
      initialQuantity: 1,
    });
    await restoreBackup(target, await readBackup(blob));
    expect((await target.lots.toArray()).map((lot) => lot.name).sort()).toEqual([
      'Bohne',
      'Kresse',
    ]);
    expect(await target.workspaces.get(ws.id)).toBeUndefined();
  });

  it('weist beschädigte, fremde und zu neue Dateien ab', async () => {
    const { db } = await populated();
    const { blob } = await exportBackup(db, { appVersion: 'test' });
    await expect(readBackup(await flipByte(blob, blob.size - 10))).rejects.toThrow(/Prüfsumme/);
    await expect(readBackup(await flipByte(blob, 2))).rejects.toThrow(/Keine Seedly-Sicherung/);
    await expect(readBackup(blob.slice(0, blob.size - 100))).rejects.toThrow(/abgeschnitten/);
    await expect(readBackup(new Blob(['{"kein":"backup"}']))).rejects.toBeInstanceOf(
      BackupFormatError,
    );
    const newer = await withManifest(blob, (m) => {
      m.dbVersion = currentDatabaseVersion + 1;
    });
    await expect(readBackup(newer)).rejects.toThrow(/neueren Seedly-Version/);
    const tampered = await withManifest(blob, (m) => {
      (m.data as { sha256: string }).sha256 = '0'.repeat(64);
    });
    await expect(readBackup(tampered)).rejects.toThrow(/Prüfsumme/);
    expect(manifestSchema.safeParse({}).success).toBe(false);
  });

  it('bricht ohne Teilergebnis ab, wenn das Schreiben scheitert', async () => {
    const { db } = await populated();
    const { blob } = await exportBackup(db, { appVersion: 'test' });
    const parsed = await readBackup(blob);
    const target = database('ziel');
    const keep = new Repository(target);
    const ws = await keep.ensureWorkspace('Bleibt');
    const broken = {
      ...parsed,
      data: { ...parsed.data, tasks: [{ ...parsed.data.tasks[0], id: undefined }] },
    } as unknown as typeof parsed;
    await expect(restoreBackup(target, broken)).rejects.toThrow();
    expect((await target.workspaces.toArray()).map((w) => w.id)).toEqual([ws.id]);
  });

  it('Foto ohne Inhalt (noch nicht geladen) ist zulässig und wird gemeldet', async () => {
    const { db, photo } = await populated();
    await db.blobs.delete(photo.sha256);
    const parsed = await readBackup((await exportBackup(db, { appVersion: 'test' })).blob);
    expect(parsed.preview.missingPhotos).toBe(1);
  });
});

describe('P14 mit Cloud-Abgleich: Wiederherstellen als neues Gerät', () => {
  it('holt Änderungen nach der Sicherung nach, sendet Ausstehendes, ohne Doppelbuchung', async () => {
    const provider = new FakeProvider();
    const dbA = newDatabase('A');
    const ws = await new Repository(dbA).ensureWorkspace('Garten');
    const a = createDevice({ name: 'A', provider, workspaceId: ws.id, db: dbA });
    devices.push(a);
    const lot = await a.repo.createLot({
      workspaceId: ws.id,
      name: 'Bohne',
      unit: 'piece',
      initialQuantity: 100,
    });
    await a.engine.sync();
    // Noch nicht übertragen, als die Sicherung entsteht:
    await a.repo.addMovement({ lotId: lot.id, direction: 'out', amount: 10, reason: 'outbound' });
    const parsed = await readBackup((await exportBackup(a.db, { appVersion: 'test' })).blob);

    // Das alte Gerät arbeitet weiter.
    await a.engine.sync();
    await a.repo.addMovement({ lotId: lot.id, direction: 'in', amount: 5, reason: 'inbound' });
    await a.engine.sync();

    const dbC = newDatabase('C');
    await restoreBackup(dbC, parsed);
    const c = createDevice({ name: 'C', provider, workspaceId: ws.id, db: dbC });
    devices.push(c);
    const result = await c.engine.sync();
    expect(result).toMatchObject({ status: 'ok', conflicts: [] });
    expect(result.uploadedOperations).toBe(1);
    expect(await stockOf(c, ws.id, 'Bohne')).toBe(95);
    expect((await a.engine.sync()).conflicts).toEqual([]);
    expect(await stockOf(a, ws.id, 'Bohne')).toBe(95);

    // Ein weiteres Gerät tritt bei und sieht denselben Stand.
    const d = createDevice({ name: 'D', provider, workspaceId: ws.id });
    devices.push(d);
    await d.engine.sync();
    expect(await stockOf(d, ws.id, 'Bohne')).toBe(95);
    expect(JSON.parse(await digest(d.db)).movements).toEqual(
      JSON.parse(await digest(a.db)).movements,
    );
  });
});
