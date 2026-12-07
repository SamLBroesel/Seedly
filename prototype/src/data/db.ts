import { Dexie, type DexieOptions, type EntityTable } from 'dexie';
import { migrateMovementV1 } from '../domain/migrations';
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
export const currentDatabaseVersion = 2;

/** Schema v1 (Schritt 3, Build 9264c9f) – eingefroren, nie ändern. */
export const schemaV1 = {
  workspaces: 'id',
  lots: 'id, workspaceId',
  movements: 'id, lotId, workspaceId, executionKey',
  notes: 'id, lotId, workspaceId',
  tasks: 'id, lotId, workspaceId',
  outbox: 'operationId, deviceSeq, status',
  meta: 'key',
} as const;

/**
 * Alle Schema-Versionen. Neue Versionen nur anhängen, bestehende nie ändern.
 * Eine Upgrade-Funktion läuft in der Versionswechsel-Transaktion: Wirft sie, rollt IndexedDB
 * zurück und die Daten bleiben in der alten Version vollständig erhalten.
 */
export function openDatabase(
  name: string = defaultDatabaseName,
  options?: DexieOptions,
): SeedlyDatabase {
  const db = new Dexie(name, options) as SeedlyDatabase;
  db.version(1).stores(schemaV1);
  // v2: Bewegung mit Richtung + positiver Menge statt vorzeichenbehafteter Menge.
  db.version(2)
    .stores({})
    .upgrade(async (tx) => {
      const table = tx.table('movements');
      const migrated = (await table.toArray()).map(migrateMovementV1);
      await table.bulkPut(migrated);
    });
  return db;
}
