import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { openDatabase, type SeedlyDatabase } from '../data/db';
import { Repository } from '../data/repository';
import { SyncEngine, type SyncEngineOptions } from './engine';
import type { SyncProvider } from './provider';
import { memoryLock, type SyncLock } from './lock';

// Testhilfen: virtuelle Geräte mit eigener Datenbank, eigener (versetzter) Uhr und
// gemeinsamem FakeProvider. Nur für Tests.

let databaseCounter = 0;

export function newDatabase(name: string): SeedlyDatabase {
  databaseCounter += 1;
  return openDatabase(`sync-${name}-${databaseCounter}`, { indexedDB, IDBKeyRange });
}

export interface VirtualDevice {
  name: string;
  db: SeedlyDatabase;
  repo: Repository;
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
  let clock = Date.UTC(2026, 11, 7, 8, 0, 0) + (input.clockOffset ?? 0);
  const now = () => (clock += 1000);
  const sleeps: number[] = [];
  const repo = new Repository(db, { now });
  const engine = new SyncEngine({
    db,
    provider: input.provider,
    workspaceId: input.workspaceId,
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
export async function digest(db: SeedlyDatabase): Promise<string> {
  const byId = <T extends { id: string }>(rows: T[]) =>
    rows.sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify({
    workspaces: byId(await db.workspaces.toArray()),
    lots: byId(await db.lots.toArray()),
    movements: byId(await db.movements.toArray()),
    notes: byId(await db.notes.toArray()),
    tasks: byId(await db.tasks.toArray()),
    attachments: byId(await db.attachments.toArray()),
    versions: (await db.versions.toArray()).sort((a, b) => a.key.localeCompare(b.key)),
  });
}

export async function stockOf(device: VirtualDevice, workspaceId: string, lotName: string) {
  const lots = await device.repo.listLots(workspaceId);
  return lots.find((view) => view.lot.name === lotName)?.stock.quantity;
}

export async function closeAll(devices: VirtualDevice[]): Promise<void> {
  for (const db of new Set(devices.map((device) => device.db))) {
    db.close();
    await db.delete();
  }
}
