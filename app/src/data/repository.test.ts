import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { openDatabase, versionKey, type SeedlyDatabase } from './db';
import { operationSchema } from './model';
import { DomainError, Repository, type RepositoryOptions } from './repository';

let counter = 0;
const opened: SeedlyDatabase[] = [];

function setup(options: RepositoryOptions = {}, name = `repo-${(counter += 1)}`) {
  const db = openDatabase(name, { indexedDB, IDBKeyRange });
  opened.push(db);
  return { db, repo: new Repository(db, options), name };
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await db.delete();
  }
});

describe('Schreibpfad: Fachdaten, Feldversionen und Outbox gemeinsam', () => {
  it('Anlegen erzeugt Entität, vollständige create-Operation und Feldversionen', async () => {
    const { db, repo } = setup({ now: () => 1_000 });
    const workspace = await repo.createWorkspace('  Mein Garten ');
    expect(workspace).toMatchObject({ name: 'Mein Garten', createdAt: 1_000, updatedAt: 1_000 });

    const [operation] = await db.outbox.toArray();
    expect(operationSchema.parse(operation)).toMatchObject({
      workspaceId: workspace.id,
      entityType: 'workspace',
      entityId: workspace.id,
      action: 'create',
      deviceSeq: 1,
      base: null,
      payload: workspace,
    });
    expect(operation?.status).toBe('pending');
    const versions = await db.versions.get(versionKey('workspace', workspace.id));
    expect(Object.keys(versions?.fields ?? {}).sort()).toEqual(
      ['createdAt', 'id', 'name', 'updatedAt'].sort(),
    );
  });

  it('Ändern überträgt nur geänderte Felder mit Basisversion; ohne Änderung keine Operation', async () => {
    let now = 1_000;
    const { db, repo } = setup({ now: () => now });
    const workspace = await repo.createWorkspace('Garten');
    const created = (await db.outbox.toArray())[0];
    now = 2_000;
    await repo.renameWorkspace(workspace.id, 'Schrebergarten');
    await repo.renameWorkspace(workspace.id, ' Schrebergarten ');

    const outbox = await db.outbox.orderBy('[workspaceId+deviceSeq]').toArray();
    expect(outbox).toHaveLength(2);
    expect(outbox[1]).toMatchObject({
      action: 'update',
      deviceSeq: 2,
      payload: { name: 'Schrebergarten', updatedAt: 2_000 },
      base: { name: created?.hlc },
    });
    expect((await db.workspaces.get(workspace.id))?.name).toBe('Schrebergarten');
  });

  it('Fehler vor dem Festschreiben rollt alles zurück (keine Daten, keine Outbox, kein Zähler)', async () => {
    let fail = false;
    const { db, repo } = setup({
      beforeCommit: () => {
        if (fail) throw new Error('Simulierter Absturz');
      },
    });
    const workspace = await repo.createWorkspace('Garten');
    const before = await db.meta.get('device');
    fail = true;
    await expect(repo.renameWorkspace(workspace.id, 'Anders')).rejects.toThrow('Simulierter');
    await expect(repo.createWorkspace('Zweiter')).rejects.toThrow('Simulierter');

    expect(await db.workspaces.count()).toBe(1);
    expect((await db.workspaces.get(workspace.id))?.name).toBe('Garten');
    expect(await db.outbox.count()).toBe(1);
    expect(await db.meta.get('device')).toEqual(before);
    const versions = await db.versions.get(versionKey('workspace', workspace.id));
    expect(versions?.fields.name).toBe((await db.outbox.toArray())[0]?.hlc);
  });

  it('ungültige Eingaben werden vor dem Schreiben abgewiesen', async () => {
    const { db, repo } = setup();
    await expect(repo.createWorkspace('   ')).rejects.toBeInstanceOf(ZodError);
    await expect(repo.renameWorkspace(crypto.randomUUID(), 'X')).rejects.toBeInstanceOf(
      DomainError,
    );
    expect(await db.outbox.count()).toBe(0);
    expect(await db.meta.get('device')).toBeUndefined();
  });

  it('Sequenzen lückenlos je Arbeitsbereich; HLC monoton auch bei zurückspringender Uhr', async () => {
    let now = 5_000;
    const { db, repo } = setup({ now: () => now });
    const a = await repo.createWorkspace('A');
    const b = await repo.createWorkspace('B');
    now = 4_000; // Uhr springt zurück
    await repo.renameWorkspace(a.id, 'A2');
    await repo.renameWorkspace(b.id, 'B2');
    await repo.renameWorkspace(a.id, 'A3');

    const outbox = await db.outbox.toArray();
    const seqs = (id: string) =>
      outbox
        .filter((entry) => entry.workspaceId === id)
        .map((entry) => entry.deviceSeq)
        .sort((x, y) => x - y);
    expect(seqs(a.id)).toEqual([1, 2, 3]);
    expect(seqs(b.id)).toEqual([1, 2]);
    const hlcs = outbox.map((entry) => entry.hlc);
    expect([...hlcs].sort()).toEqual(hlcs.sort());
    expect(new Set(hlcs).size).toBe(hlcs.length);
    expect(new Set(outbox.map((entry) => entry.deviceId)).size).toBe(1);
  });

  it('nach Neustart: Daten, Gerät und Zähler bleiben; Zählung läuft weiter', async () => {
    const name = `repo-restart-${(counter += 1)}`;
    const first = setup({}, name);
    const workspace = await first.repo.createWorkspace('Garten');
    const device = await first.repo.getDevice();
    first.db.close();

    const second = setup({}, name);
    await second.repo.renameWorkspace(workspace.id, 'Garten 2');
    expect(await second.repo.getDevice()).toEqual(device);
    expect(await second.repo.listWorkspaces()).toMatchObject([
      { id: workspace.id, name: 'Garten 2' },
    ]);
    const seqs = (await second.db.outbox.toArray()).map((entry) => entry.deviceSeq).sort();
    expect(seqs).toEqual([1, 2]);
    expect(await second.repo.pendingOperations(workspace.id)).toBe(2);
  });

  it('mehrere Änderungen in einer Transaktion teilen sich eine batchId', async () => {
    const { db, repo } = setup();
    await repo.mutate(async (ctx) => {
      const id = ctx.newId();
      await ctx.create('workspace', id, { id, name: 'Eins' });
      await ctx.update('workspace', id, id, { name: 'Zwei' });
    });
    const outbox = await db.outbox.toArray();
    expect(outbox).toHaveLength(2);
    expect(new Set(outbox.map((entry) => entry.batchId)).size).toBe(1);
  });
});

describe('Arbeitsbereiche: erster Start und lokales Löschen', () => {
  it('erster Start legt genau einen Arbeitsbereich an, auch bei gleichzeitigen Aufrufen', async () => {
    const { db, repo } = setup();
    const [a, b] = await Promise.all([
      repo.ensureWorkspace('Mein Garten'),
      repo.ensureWorkspace('Mein Garten'),
    ]);
    expect(a.id).toBe(b.id);
    expect(await db.workspaces.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
    expect((await repo.ensureWorkspace('Anders')).id).toBe(a.id);
  });

  it('löscht alle Daten des Arbeitsbereichs, andere bleiben unberührt; Zähler bleibt stehen', async () => {
    const { db, repo } = setup();
    const keep = await repo.createWorkspace('Bleibt');
    const drop = await repo.createWorkspace('Weg');
    await repo.renameWorkspace(drop.id, 'Weg 2');
    // Zeilen in Sync-Tabellen, wie sie ab Schritt 5 entstehen.
    for (const id of [keep.id, drop.id]) {
      await db.appliedOps.add({
        operationId: crypto.randomUUID(),
        workspaceId: id,
        deviceId: crypto.randomUUID(),
        deviceSeq: 1,
        hlc: 'x',
        appliedAt: 1,
      });
      await db.quarantine.add({
        id: crypto.randomUUID(),
        workspaceId: id,
        path: 'p',
        reason: 'r',
        detectedAt: 1,
        dbVersion: 1,
      });
    }

    await repo.deleteLocalWorkspace(drop.id);

    expect((await repo.listWorkspaces()).map((w) => w.id)).toEqual([keep.id]);
    for (const table of db.tables) {
      if (table.name === 'meta') continue;
      const rows = (await table.toArray()) as { workspaceId?: string; id?: string }[];
      expect(
        rows.filter((row) => row.workspaceId === drop.id || row.id === drop.id),
        table.name,
      ).toEqual([]);
    }
    expect(await db.appliedOps.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
    expect((await db.meta.get('device'))?.workspaceSeqs[drop.id]).toBe(2);
  });

  it('letzter und verknüpfter Arbeitsbereich werden nicht gelöscht', async () => {
    const { db, repo } = setup();
    const only = await repo.createWorkspace('Einziger');
    await expect(repo.deleteLocalWorkspace(only.id)).rejects.toMatchObject({
      code: 'last-workspace',
    });
    const linked = await repo.createWorkspace('Verknüpft');
    await db.syncState.put({
      workspaceId: linked.id,
      account: 'dbid:test',
      linkedAt: 1,
      cursors: {},
      lastSyncAt: null,
      lastError: null,
      lastSnapshotAt: null,
    });
    await expect(repo.deleteLocalWorkspace(linked.id)).rejects.toMatchObject({
      code: 'workspace-linked',
    });
    await expect(repo.deleteLocalWorkspace(crypto.randomUUID())).rejects.toMatchObject({
      code: 'not-found',
    });
    expect(await db.workspaces.count()).toBe(2);
  });
});
