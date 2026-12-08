import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { z } from 'zod';
import { openDatabase, schemaVersions, type SeedlyDatabase } from '../data/db';
import { entityDefinitions, type EntityRegistry } from '../data/entities';
import { idSchema, nameSchema, timestampSchema } from '../data/model';
import { Repository } from '../data/repository';
import { SyncEngine, type SyncEngineOptions } from './engine';
import { memoryLock, type SyncLock } from './lock';
import type { SyncProvider } from './provider';

// Testhilfen (nur Tests): virtuelle Geräte mit eigener Datenbank, eigener (versetzter) Uhr und
// gemeinsamem Provider. Zusätzlich zwei Test-Entitäten, damit die Szenarien aus Phase 0 auch
// Löschen und unveränderliche Buchungen prüfen, bevor es solche Fachdaten gibt (0.2).

export const testNoteSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  title: nameSchema,
  text: z.string().max(2000),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type TestNote = z.infer<typeof testNoteSchema>;

/** Unveränderliche, additive Buchung (wie später Bestandsbewegungen). */
export const testEntrySchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  amount: z.number().int(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export const testRegistry: EntityRegistry = {
  ...entityDefinitions,
  testNote: {
    type: 'testNote',
    table: 'testNotes',
    schema: testNoteSchema,
    conflictFields: ['title', 'text'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  testEntry: {
    type: 'testEntry',
    table: 'testEntries',
    schema: testEntrySchema,
    conflictFields: [],
    immutable: true,
    softDelete: false,
    workspaceField: 'workspaceId',
  },
};

const testVersions = [
  ...schemaVersions,
  {
    version: schemaVersions.length + 1,
    stores: { testNotes: 'id, workspaceId', testEntries: 'id, workspaceId' },
  },
];

let databaseCounter = 0;

export function newDatabase(name: string): SeedlyDatabase {
  databaseCounter += 1;
  return openDatabase(`sync-${name}-${databaseCounter}`, { indexedDB, IDBKeyRange }, testVersions);
}

/** Verknüpft einen Arbeitsbereich (wie der Controller beim Anlegen oder Beitreten). */
export async function link(db: SeedlyDatabase, workspaceId: string, account = 'dbid:test') {
  const existing = await db.syncState.get(workspaceId);
  if (existing) return;
  await db.syncState.put({
    workspaceId,
    account,
    linkedAt: 0,
    cursors: {},
    lastSyncAt: null,
    lastError: null,
    lastSnapshotAt: null,
  });
}

export class TestRepository extends Repository {
  createNote(workspaceId: string, title: string, text = ''): Promise<TestNote> {
    return this.mutate(async (ctx) => {
      const id = ctx.newId();
      return (await ctx.create('testNote' as never, workspaceId, {
        id,
        workspaceId,
        title,
        text,
        deletedAt: null,
      } as never)) as TestNote;
    });
  }

  editNote(workspaceId: string, id: string, changes: Partial<Pick<TestNote, 'title' | 'text'>>) {
    return this.mutate((ctx) => ctx.update('testNote' as never, workspaceId, id, changes as never));
  }

  deleteNote(workspaceId: string, id: string) {
    return this.mutate((ctx) => ctx.remove('testNote' as never, workspaceId, id));
  }

  addEntry(workspaceId: string, amount: number) {
    return this.mutate(async (ctx) => {
      const id = ctx.newId();
      return ctx.create('testEntry' as never, workspaceId, { id, workspaceId, amount } as never);
    });
  }

  async total(workspaceId: string): Promise<number> {
    const rows = await this.db
      .table<{ workspaceId: string; amount: number }>('testEntries')
      .where('workspaceId')
      .equals(workspaceId)
      .toArray();
    return rows.reduce((sum, row) => sum + row.amount, 0);
  }

  note(id: string): Promise<TestNote | undefined> {
    return this.db.table<TestNote, string>('testNotes').get(id);
  }
}

export interface VirtualDevice {
  name: string;
  db: SeedlyDatabase;
  repo: TestRepository;
  engine: SyncEngine;
  sleeps: number[];
}

export function createDevice(input: {
  name: string;
  provider: SyncProvider;
  workspaceId: string;
  /** Uhrversatz in ms; Geräteuhren laufen bewusst nicht synchron. */
  clockOffset?: number;
  db?: SeedlyDatabase;
  lock?: SyncLock;
  random?: () => number;
  engine?: Partial<SyncEngineOptions>;
}): VirtualDevice {
  const db = input.db ?? newDatabase(input.name);
  let clock = Date.UTC(2026, 11, 8, 8, 0, 0) + (input.clockOffset ?? 0);
  const now = () => (clock += 1000);
  const sleeps: number[] = [];
  const repo = new TestRepository(db, { now, entities: testRegistry });
  const engine = new SyncEngine({
    db,
    provider: input.provider,
    workspaceId: input.workspaceId,
    registry: testRegistry,
    now,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: input.random ?? (() => 0.5),
    lock: input.lock ?? memoryLock(),
    ...input.engine,
  });
  return { name: input.name, db, repo, engine, sleeps };
}

/** Vergleichbarer Fachzustand eines Geräts (ohne lokale Verwaltungsdaten). */
export async function digest(db: SeedlyDatabase, workspaceId: string): Promise<string> {
  const rows = async (table: string) =>
    (
      await db
        .table<Record<string, unknown> & { id: string }>(table)
        .filter((row) => (row.workspaceId ?? row.id) === workspaceId)
        .toArray()
    ).sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify({
    workspaces: await rows('workspaces'),
    notes: await rows('testNotes'),
    entries: await rows('testEntries'),
    versions: (await db.versions.where('workspaceId').equals(workspaceId).toArray()).sort((a, b) =>
      a.key.localeCompare(b.key),
    ),
  });
}

export async function closeAll(devices: VirtualDevice[]): Promise<void> {
  for (const db of new Set(devices.map((device) => device.db))) {
    db.close();
    await db.delete();
  }
}
