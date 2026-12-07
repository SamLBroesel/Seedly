import { Dexie, type DexieOptions, type EntityTable } from 'dexie';
import type { Lot, Movement, Note, Operation, Task, Workspace } from '../domain/model';
import type { HlcState } from './hlc';

/** Gerätezustand je Installation; liegt in derselben Datenbank wie die Outbox. */
export interface DeviceMeta {
  key: 'device';
  deviceId: string;
  /** Höchste vergebene Sequenznummer dieses Geräts. */
  deviceSeq: number;
  hlc: HlcState | null;
}

export type SeedlyDatabase = Dexie & {
  workspaces: EntityTable<Workspace, 'id'>;
  lots: EntityTable<Lot, 'id'>;
  movements: EntityTable<Movement, 'id'>;
  notes: EntityTable<Note, 'id'>;
  tasks: EntityTable<Task, 'id'>;
  outbox: EntityTable<Operation, 'operationId'>;
  meta: EntityTable<DeviceMeta, 'key'>;
};

export const defaultDatabaseName = 'seedly-prototype';

/**
 * Schema-Version 1. Spätere Versionen (P04) nur additiv über `db.version(n).upgrade(...)`,
 * nie bestehende Versionen ändern.
 */
export function openDatabase(
  name: string = defaultDatabaseName,
  options?: DexieOptions,
): SeedlyDatabase {
  const db = new Dexie(name, options) as SeedlyDatabase;
  db.version(1).stores({
    workspaces: 'id',
    lots: 'id, workspaceId',
    movements: 'id, lotId, workspaceId, executionKey',
    notes: 'id, lotId, workspaceId',
    tasks: 'id, lotId, workspaceId',
    outbox: 'operationId, deviceSeq, status',
    meta: 'key',
  });
  return db;
}
