import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { operationSchema, type Operation } from '../domain/model';
import { openDatabase, type SeedlyDatabase } from './db';
import { DomainError, Repository, type RepositoryOptions } from './repository';

let counter = 0;
const opened: SeedlyDatabase[] = [];

function setup(options: RepositoryOptions = {}, name = `test-${(counter += 1)}`) {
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

async function snapshot(db: SeedlyDatabase) {
  const [workspaces, lots, movements, notes, tasks, outbox, meta] = await Promise.all([
    db.workspaces.count(),
    db.lots.count(),
    db.movements.count(),
    db.notes.count(),
    db.tasks.count(),
    db.outbox.toArray(),
    db.meta.get('device'),
  ]);
  return { workspaces, lots, movements, notes, tasks, outbox: outbox.length, seq: meta?.deviceSeq };
}

describe('Repository: Fachdaten und Outbox', () => {
  it('legt den Arbeitsbereich genau einmal an', async () => {
    const { db, repo } = setup();
    const [a, b] = await Promise.all([
      repo.ensureWorkspace('Mein Garten'),
      repo.ensureWorkspace('Mein Garten'),
    ]);
    expect(a.id).toBe(b.id);
    expect(await db.workspaces.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
  });

  it('schreibt Charge, Anfangsbestand und Operationen gemeinsam', async () => {
    const { db, repo } = setup();
    const workspace = await repo.ensureWorkspace('Garten');
    const lot = await repo.createLot({
      workspaceId: workspace.id,
      name: '  Tomate Ochsenherz ',
      unit: 'piece',
      initialQuantity: 100,
    });
    expect(lot.name).toBe('Tomate Ochsenherz');

    const outbox = await db.outbox.orderBy('deviceSeq').toArray();
    expect(outbox.map((op) => [op.deviceSeq, op.entityType, op.action])).toEqual([
      [1, 'workspace', 'create'],
      [2, 'lot', 'create'],
      [3, 'movement', 'create'],
    ]);
    // Charge und Anfangsbestand gehören zu einer Transaktion.
    expect(outbox[1]?.batchId).toBe(outbox[2]?.batchId);
    expect(outbox[0]?.batchId).not.toBe(outbox[1]?.batchId);
    for (const op of outbox) expect(() => operationSchema.parse(op)).not.toThrow();
    expect(new Set(outbox.map((op) => op.deviceId)).size).toBe(1);
    expect(outbox.every((op, i, all) => i === 0 || (all[i - 1]?.hlc ?? '') < op.hlc)).toBe(true);

    const [view] = await repo.listLots(workspace.id);
    expect(view?.stock.quantity).toBe(100);
  });

  it('bucht Bewegungen additiv und erlaubt negativen Bestand', async () => {
    const { repo } = setup();
    const ws = await repo.ensureWorkspace('Garten');
    const lot = await repo.createLot({ workspaceId: ws.id, name: 'Bohne', unit: 'piece' });
    await repo.addMovement({ lotId: lot.id, direction: 'in', amount: 100, reason: 'inbound' });
    await repo.addMovement({ lotId: lot.id, direction: 'out', amount: 20, reason: 'outbound' });
    await repo.addMovement({ lotId: lot.id, direction: 'in', amount: 50, reason: 'inbound' });
    expect((await repo.listLots(ws.id))[0]?.stock.quantity).toBe(130);
    await repo.addMovement({ lotId: lot.id, direction: 'out', amount: 200, reason: 'outbound' });
    expect((await repo.listLots(ws.id))[0]?.stock).toMatchObject({ quantity: -70, negative: true });
  });

  it('benennt um (update-Operation nur mit geänderten Feldern) und löscht per Markierung', async () => {
    const { db, repo } = setup();
    const ws = await repo.ensureWorkspace('Garten');
    const lot = await repo.createLot({ workspaceId: ws.id, name: 'Alt', unit: 'gram' });
    await repo.renameLot(lot.id, 'Neu');
    await repo.renameLot(lot.id, 'Neu'); // keine Änderung → keine Operation
    await repo.deleteLot(lot.id);

    const ops = await db.outbox.orderBy('deviceSeq').toArray();
    const lotOps = ops.filter((op) => op.entityId === lot.id);
    expect(lotOps.map((op) => op.action)).toEqual(['create', 'update', 'delete']);
    expect(Object.keys(lotOps[1]?.payload ?? {}).sort()).toEqual(['name', 'updatedAt']);
    expect(await repo.listLots(ws.id)).toEqual([]);
    expect((await db.lots.get(lot.id))?.deletedAt).not.toBeNull();
    await expect(
      repo.addMovement({ lotId: lot.id, direction: 'in', amount: 1, reason: 'inbound' }),
    ).rejects.toThrow(DomainError);
  });

  it('weist unverträgliche Einheiten und ungültige Mengen ohne Schreibrest ab', async () => {
    const { db, repo } = setup();
    const ws = await repo.ensureWorkspace('Garten');
    const lot = await repo.createLot({ workspaceId: ws.id, name: 'Möhre', unit: 'piece' });
    const before = await snapshot(db);

    await expect(
      repo.addMovement({
        lotId: lot.id,
        direction: 'in',
        amount: 5,
        reason: 'inbound',
        unit: 'gram',
      }),
    ).rejects.toMatchObject({ code: 'unit-mismatch' });
    await expect(
      repo.addMovement({ lotId: lot.id, direction: 'in', amount: 1.5, reason: 'inbound' }),
    ).rejects.toMatchObject({ code: 'invalid-quantity' });
    await expect(
      repo.addMovement({ lotId: lot.id, direction: 'in', amount: 0, reason: 'inbound' }),
    ).rejects.toMatchObject({ code: 'invalid-quantity' });
    await expect(
      repo.addMovement({ lotId: lot.id, direction: 'out', amount: -3, reason: 'outbound' }),
    ).rejects.toMatchObject({ code: 'invalid-quantity' });
    await expect(repo.renameLot(lot.id, '   ')).rejects.toBeInstanceOf(ZodError);

    expect(await snapshot(db)).toEqual(before);
  });

  it('verwaltet Notizen mit Löschmarkierung', async () => {
    const { db, repo } = setup();
    const ws = await repo.ensureWorkspace('Garten');
    const lot = await repo.createLot({ workspaceId: ws.id, name: 'Salat', unit: 'packet' });
    const note = await repo.addNote({ lotId: lot.id, text: 'Keimt schlecht bei Kälte' });
    expect(await repo.listNotes(lot.id)).toHaveLength(1);
    await repo.deleteNote(note.id);
    await repo.deleteNote(note.id); // bereits gelöscht → keine zweite Operation
    expect(await repo.listNotes(lot.id)).toHaveLength(0);
    const noteOps = (await db.outbox.toArray()).filter((op) => op.entityId === note.id);
    expect(noteOps.map((op) => op.action)).toEqual(['create', 'delete']);
  });
});

describe('Repository: Aufgabenabschluss (Vorbereitung P10)', () => {
  it('bucht genau eine Entnahme, auch bei doppeltem Abschluss', async () => {
    const { db, repo } = setup();
    const ws = await repo.ensureWorkspace('Garten');
    const lot = await repo.createLot({
      workspaceId: ws.id,
      name: 'Radieschen',
      unit: 'piece',
      initialQuantity: 50,
    });
    const task = await repo.createTask({ lotId: lot.id, title: 'Aussaat Beet 1', quantity: 12 });

    const results = await Promise.all([repo.completeTask(task.id), repo.completeTask(task.id)]);
    expect(results.filter((r) => r.completed)).toHaveLength(1);
    expect(await repo.completeTask(task.id)).toEqual({ completed: false });

    const taskMovements = (await db.movements.toArray()).filter((m) => m.taskId === task.id);
    expect(taskMovements).toHaveLength(1);
    expect(taskMovements[0]).toMatchObject({ direction: 'out', amount: 12, reason: 'task' });
    expect(await db.movements.where('executionKey').equals(`${task.id}:complete`).count()).toBe(1);
    expect((await repo.listLots(ws.id))[0]?.stock.quantity).toBe(38);
    expect((await db.tasks.get(task.id))?.status).toBe('done');

    const completionOps = (await db.outbox.toArray()).filter(
      (op) => op.entityId === task.id && op.action === 'update',
    );
    expect(completionOps).toHaveLength(1);
  });

  it('lehnt Aufgaben mit ungültiger Menge ab', async () => {
    const { repo } = setup();
    const ws = await repo.ensureWorkspace('Garten');
    const lot = await repo.createLot({ workspaceId: ws.id, name: 'Erbse', unit: 'piece' });
    await expect(
      repo.createTask({ lotId: lot.id, title: 'x', quantity: -3 }),
    ).rejects.toMatchObject({ code: 'invalid-quantity' });
  });
});

describe('P03: Atomarität und Neustart', () => {
  it('hinterlässt bei Fehler in der Transaktion weder Fachdaten noch Outbox-Rest', async () => {
    let fail = false;
    const seen: Operation[][] = [];
    const { db, repo } = setup({
      beforeCommit: (ops) => {
        seen.push([...ops]);
        if (fail) throw new Error('erzwungener Fehler nach dem Schreiben');
      },
    });
    const ws = await repo.ensureWorkspace('Garten');
    const before = await snapshot(db);

    fail = true;
    await expect(
      repo.createLot({ workspaceId: ws.id, name: 'Kürbis', unit: 'piece', initialQuantity: 3 }),
    ).rejects.toThrow('erzwungener Fehler');

    // Die Transaktion hatte Charge, Bewegung und zwei Operationen bereits geschrieben ...
    expect(seen.at(-1)?.map((op) => op.entityType)).toEqual(['lot', 'movement']);
    // ... und hat alles zurückgerollt, einschließlich Sequenzzähler.
    expect(await snapshot(db)).toEqual(before);

    fail = false;
    await repo.createLot({ workspaceId: ws.id, name: 'Kürbis', unit: 'piece', initialQuantity: 3 });
    const seqs = (await db.outbox.orderBy('deviceSeq').toArray()).map((op) => op.deviceSeq);
    expect(seqs).toEqual([1, 2, 3]); // keine Lücke durch den gescheiterten Versuch
  });

  it('behält Daten und Gerätekennung nach Schließen und erneutem Öffnen', async () => {
    const first = setup();
    const ws = await first.repo.ensureWorkspace('Garten');
    await first.repo.createLot({
      workspaceId: ws.id,
      name: 'Gurke',
      unit: 'piece',
      initialQuantity: 7,
    });
    const deviceBefore = (await first.repo.outboxSummary()).deviceId;
    first.db.close();

    const second = setup({}, first.name);
    const lots = await second.repo.listLots(ws.id);
    expect(lots.map((view) => [view.lot.name, view.stock.quantity])).toEqual([['Gurke', 7]]);
    const summary = await second.repo.outboxSummary();
    expect(summary.deviceId).toBe(deviceBefore);
    expect(summary.pending).toBe(3);
    expect((await second.repo.ensureWorkspace('anders')).id).toBe(ws.id);
  });
});

describe('Sequenz je Arbeitsbereich (Sync-Cursor)', () => {
  it('zählt jeden Arbeitsbereich lückenlos ab 1', async () => {
    const { db, repo } = setup();
    const first = await repo.ensureWorkspace('Garten');
    await repo.createLot({ workspaceId: first.id, name: 'A', unit: 'piece', initialQuantity: 1 });
    const second = await repo.createWorkspace('Balkon');
    await repo.createLot({ workspaceId: second.id, name: 'B', unit: 'piece', initialQuantity: 0 });
    await repo.renameLot((await repo.listLots(first.id))[0]?.lot.id ?? '', 'A2');
    const seqs = (ws: string) =>
      db.outbox
        .filter((entry) => entry.workspaceId === ws)
        .toArray()
        .then((entries) => entries.map((entry) => entry.deviceSeq).sort((a, b) => a - b));
    expect(await seqs(first.id)).toEqual([1, 2, 3, 4]);
    expect(await seqs(second.id)).toEqual([1, 2]);
  });

  it('löscht nur lokale Arbeitsbereiche, verbundene nicht', async () => {
    const { db, repo } = setup();
    const linked = await repo.ensureWorkspace('Garten');
    const local = await repo.createWorkspace('Alt');
    await repo.createLot({ workspaceId: local.id, name: 'X', unit: 'piece', initialQuantity: 3 });
    await db.syncState.put({
      workspaceId: linked.id,
      cursors: {},
      lastSyncAt: null,
      lastError: null,
    });
    await expect(repo.deleteLocalWorkspace(linked.id)).rejects.toMatchObject({
      code: 'workspace-linked',
    });
    await repo.deleteLocalWorkspace(local.id);
    expect((await repo.listWorkspaces()).map((ws) => ws.id)).toEqual([linked.id]);
    expect(await db.outbox.filter((entry) => entry.workspaceId === local.id).count()).toBe(0);
    expect(await db.lots.count()).toBe(0);
  });
});
