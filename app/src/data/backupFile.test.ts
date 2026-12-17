import { afterEach, describe, expect, it } from 'vitest';
import { FakeProvider } from '../sync/fakeProvider';
import {
  closeAll,
  createDevice,
  digest,
  link,
  newDatabase,
  TestRepository,
  testRegistry,
  type VirtualDevice,
} from '../sync/testing';
import {
  BackupFormatError,
  exportBackup,
  manifestSchema,
  readBackup,
  restoreBackup,
} from './backupFile';
import { createLot } from '../inventory/actions';
import { addPhoto } from '../photos/actions';
import { currentDatabaseVersion, type SeedlyDatabase } from './db';

// 0.1 Schritt 6: .seedly-Sicherung – Rundlauf, Manipulation, Rückrollen, neues Gerät.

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

const options = { appVersion: 'test', registry: testRegistry };

async function populated() {
  const db = database('quelle');
  const repo = new TestRepository(db, { entities: testRegistry });
  const garden = await repo.createWorkspace('Garten');
  const note = await repo.createNote(garden.id, 'Keimtest', 'Bohnen');
  await repo.addEntry(garden.id, 100);
  await repo.addEntry(garden.id, -30);
  await repo.deleteNote(garden.id, note.id);
  await repo.createNote(garden.id, 'Aussaat');
  const balkon = await repo.createWorkspace('Balkon');
  await repo.addEntry(balkon.id, 50);
  return { db, repo, garden, balkon };
}

async function businessState(db: SeedlyDatabase, workspaceIds: string[]) {
  return Promise.all(workspaceIds.map((id) => digest(db, id)));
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

async function withVersion(blob: Blob, version: number) {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  new DataView(head.buffer).setUint32(8, version, true);
  return new Blob([head, blob.slice(16)]);
}

async function flipByte(blob: Blob, position: number): Promise<Blob> {
  const data = new Uint8Array(await blob.arrayBuffer());
  data[position] = (data[position] ?? 0) ^ 0xff;
  return new Blob([data]);
}

describe('Sicherung und Wiederherstellung', () => {
  it('Rundlauf: nach Löschen der Daten vollständig wieder da, mit neuer Gerätekennung', async () => {
    const { db, garden, balkon } = await populated();
    const before = await businessState(db, [garden.id, balkon.id]);
    const { blob, manifest } = await exportBackup(db, options);
    expect(new TextDecoder().decode(await blob.slice(0, 8).arrayBuffer())).toBe('SEEDLYBK');
    expect(manifest).toMatchObject({ format: 'seedly-backup', formatVersion: 3 });

    const parsed = await readBackup(blob, testRegistry);
    expect(parsed.preview.workspaces).toEqual([
      { id: garden.id, name: 'Garten', items: 3, linked: false, pending: 6, photos: 0 },
      { id: balkon.id, name: 'Balkon', items: 1, linked: false, pending: 2, photos: 0 },
    ]);

    const target = database('ziel');
    const { deviceId } = await restoreBackup(target, parsed, { registry: testRegistry });
    expect(await businessState(target, [garden.id, balkon.id])).toEqual(before);
    expect(deviceId).not.toBe((await db.meta.get('device'))?.deviceId);
    // Ausstehende Änderungen bleiben ausstehend, lückenlos neu nummeriert.
    const seqs = (await target.outbox.toArray())
      .filter((entry) => entry.workspaceId === garden.id)
      .map((entry) => entry.deviceSeq)
      .sort((a, b) => a - b);
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6]);
    // Weiterarbeiten nach dem Wiederherstellen setzt die Nummern fort.
    const repo = new TestRepository(target, { entities: testRegistry });
    await repo.addEntry(garden.id, 1);
    expect(await repo.total(garden.id)).toBe(71);
    expect(Math.max(...(await target.outbox.toArray()).map((entry) => entry.deviceSeq))).toBe(7);
  });

  it('ersetzt vorhandene Daten vollständig', async () => {
    const { db } = await populated();
    const parsed = await readBackup((await exportBackup(db, options)).blob, testRegistry);
    const target = database('ziel');
    const other = await new TestRepository(target).createWorkspace('Wird ersetzt');
    await restoreBackup(target, parsed, { registry: testRegistry });
    expect(await target.workspaces.get(other.id)).toBeUndefined();
    expect((await target.workspaces.toArray()).map((ws) => ws.name).sort()).toEqual([
      'Balkon',
      'Garten',
    ]);
  });

  it('weist beschädigte, fremde, manipulierte und zu neue Dateien ab', async () => {
    const { db } = await populated();
    const { blob } = await exportBackup(db, options);
    const code = async (file: Blob) =>
      readBackup(file, testRegistry).then(
        () => 'ok',
        (error: unknown) => (error instanceof BackupFormatError ? error.code : String(error)),
      );
    expect(await code(await flipByte(blob, blob.size - 10))).toBe('checksum');
    expect(await code(await flipByte(blob, 2))).toBe('not-seedly');
    expect(await code(blob.slice(0, blob.size - 100))).toBe('truncated');
    expect(await code(new Blob(['{"kein":"backup"}']))).toBe('not-seedly');
    expect(await code(await withVersion(blob, 1))).toBe('prototype');
    expect(await code(await withVersion(blob, 4))).toBe('newer-version');
    expect(
      await code(
        await withManifest(blob, (m) => {
          m.dbVersion = currentDatabaseVersion + 1;
        }),
      ),
    ).toBe('newer-version');
    expect(
      await code(
        await withManifest(blob, (m) => {
          (m.data as { sha256: string }).sha256 = '0'.repeat(64);
        }),
      ),
    ).toBe('checksum');
    expect(
      await code(
        await withManifest(blob, (m) => {
          delete m.deviceId;
        }),
      ),
    ).toBe('manifest');
    expect(manifestSchema.safeParse({}).success).toBe(false);
  });

  it('weist gültig signierte, aber inhaltlich falsche Daten ab (Schema je Entität)', async () => {
    const { db } = await populated();
    // Unbekannte Entitätsart: im Produkt (ohne Test-Entitäten) nicht lesbar.
    const { blob } = await exportBackup(db, options);
    await expect(readBackup(blob)).rejects.toMatchObject({ code: 'schema' });
  });

  it('bricht ohne Teilergebnis ab, wenn das Schreiben scheitert', async () => {
    const { db } = await populated();
    const parsed = await readBackup((await exportBackup(db, options)).blob, testRegistry);
    const target = database('ziel');
    const keep = await new TestRepository(target).createWorkspace('Bleibt');
    const broken = {
      ...parsed,
      data: { ...parsed.data, appliedOps: [{ operationId: undefined }] },
    } as unknown as typeof parsed;
    await expect(restoreBackup(target, broken, { registry: testRegistry })).rejects.toThrow();
    expect((await target.workspaces.toArray()).map((ws) => ws.id)).toEqual([keep.id]);
  });
});

describe('Wiederherstellen mit Cloud-Abgleich: neues Gerät', () => {
  it('holt Änderungen nach der Sicherung nach, sendet Ausstehendes, ohne Doppelbuchung', async () => {
    const provider = new FakeProvider();
    const dbA = newDatabase('A');
    const ws = await new TestRepository(dbA).createWorkspace('Garten');
    const a = createDevice({ name: 'A', provider, workspaceId: ws.id, db: dbA });
    devices.push(a);
    await link(a.db, ws.id);
    await a.repo.addEntry(ws.id, 100);
    await a.engine.sync();
    // Noch nicht übertragen, als die Sicherung entsteht:
    await a.repo.addEntry(ws.id, -10);
    const parsed = await readBackup((await exportBackup(a.db, options)).blob, testRegistry);
    expect(parsed.preview.workspaces[0]).toMatchObject({ linked: true, pending: 1 });

    // Das alte Gerät arbeitet weiter.
    await a.engine.sync();
    await a.repo.addEntry(ws.id, 5);
    await a.engine.sync();

    const dbC = newDatabase('C');
    await restoreBackup(dbC, parsed, { registry: testRegistry });
    const c = createDevice({ name: 'C', provider, workspaceId: ws.id, db: dbC });
    devices.push(c);
    const result = await c.engine.sync();
    expect(result).toMatchObject({ status: 'ok', conflicts: [] });
    expect(result.uploadedOperations).toBe(1);
    expect(await c.repo.total(ws.id)).toBe(95);
    expect((await a.engine.sync()).conflicts).toEqual([]);
    expect(await a.repo.total(ws.id)).toBe(95);

    // Ein weiteres Gerät tritt bei und sieht denselben Stand.
    const d = createDevice({ name: 'D', provider, workspaceId: ws.id });
    devices.push(d);
    await link(d.db, ws.id);
    await d.engine.sync();
    expect(await d.repo.total(ws.id)).toBe(95);
    expect(await digest(d.db, ws.id)).toBe(await digest(a.db, ws.id));
  });
});

describe('Sicherung mit Fotos (Formatversion 3)', () => {
  async function withPhoto() {
    const db = database('foto-quelle');
    const repo = new TestRepository(db);
    const garden = await repo.createWorkspace('Garten');
    const lot = await createLot(repo, garden.id, {
      label: 'Bohnen',
      materialType: 'seed',
      unit: 'piece',
    });
    const bytes = new Uint8Array(3000).map((_, index) => (index * 7) % 256);
    const photo = await addPhoto(
      repo,
      garden.id,
      { kind: 'lot', id: lot.id },
      {
        name: 'tuete.jpg',
        mimeType: 'image/jpeg',
        data: bytes.buffer,
      },
    );
    return { db, garden, photo, bytes };
  }

  it('Rundlauf: Fotoinhalt, Vorschau und Upload-Stand kommen wieder', async () => {
    const { db, garden, photo, bytes } = await withPhoto();
    const { blob, manifest } = await exportBackup(db, { appVersion: 'test' });
    expect(manifest.attachments).toEqual([
      expect.objectContaining({ sha256: photo.sha256, length: 3000, mimeType: 'image/jpeg' }),
    ]);
    const parsed = await readBackup(blob);
    expect(parsed.preview).toMatchObject({ photoBytes: 3000, missingPhotos: 0 });
    expect(parsed.preview.workspaces[0]).toMatchObject({ photos: 1, items: 2 });
    const target = database('foto-ziel');
    await restoreBackup(target, parsed);
    const stored = await target.blobs.get(photo.sha256);
    expect(new Uint8Array(stored?.data ?? new ArrayBuffer(0))).toEqual(bytes);
    expect(await target.attachments.get(photo.id)).toEqual(photo);
    // Noch nicht hochgeladen: wartet nach dem Wiederherstellen auf den Upload.
    expect(await target.transfers.get([garden.id, photo.sha256])).toMatchObject({
      status: 'pending',
      offset: 0,
    });
  });

  it('fehlender Inhalt ist zulässig; verfälschtes Foto wird abgelehnt', async () => {
    const { db, photo } = await withPhoto();
    const { blob, manifest } = await exportBackup(db, { appVersion: 'test' });
    const code = (file: Blob) =>
      readBackup(file).then(
        () => 'ok',
        (error: unknown) => (error instanceof BackupFormatError ? error.code : String(error)),
      );
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const manifestLength = new DataView(head.buffer).getUint32(12, true);
    const photoStart = 16 + manifestLength + (manifest.attachments[0]?.offset ?? 0);
    expect(await code(await flipByte(blob, photoStart + 10))).toBe('checksum');
    expect(await code(blob.slice(0, blob.size - 1))).toBe('truncated');

    const withoutPhoto = await withManifest(blob.slice(0, photoStart), (m) => {
      m.attachments = [];
    });
    const parsed = await readBackup(withoutPhoto);
    expect(parsed.preview).toMatchObject({ photoBytes: 0, missingPhotos: 1 });
    expect(parsed.blobs).toEqual([]);
    expect(photo.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('Dateien der Formatversion 2 (0.1, ohne Fotos) werden weiter gelesen', async () => {
    const { db } = await populated();
    const { blob } = await exportBackup(db, options);
    const v2 = await withVersion(
      await withManifest(blob, (m) => {
        m.formatVersion = 2;
        delete m.attachments;
      }),
      2,
    );
    const parsed = await readBackup(v2, testRegistry);
    expect(parsed.preview.manifest.formatVersion).toBe(2);
    expect(parsed.blobs).toEqual([]);
    // Kennung 2, Manifest 3: widersprüchlich → abgelehnt.
    expect(
      await readBackup(await withVersion(blob, 2), testRegistry).then(
        () => 'ok',
        (error: unknown) => (error instanceof BackupFormatError ? error.code : '?'),
      ),
    ).toBe('manifest');
  });
});
