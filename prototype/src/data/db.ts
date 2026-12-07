import { Dexie, type DexieOptions, type EntityTable } from 'dexie';
import { migrateMovementV1 } from '../domain/migrations';
import type {
  Attachment,
  Conflict,
  EntityType,
  Lot,
  Movement,
  Note,
  OutboxEntry,
  Task,
  Workspace,
} from '../domain/model';
import type { HlcState } from './hlc';

/** Gerätezustand je Installation; liegt in derselben Datenbank wie die Outbox. */
export interface DeviceMeta {
  key: 'device';
  deviceId: string;
  /** Höchste vergebene Sequenznummer dieses Geräts. */
  deviceSeq: number;
  hlc: HlcState | null;
  /**
   * Laufende Nummer je Arbeitsbereich (ab Schritt 7). Fehlt ein Eintrag, wird er aus der Outbox
   * ermittelt (bis dahin hatte jedes Gerät genau einen Arbeitsbereich).
   */
  workspaceSeqs?: Record<string, number>;
}

/** HLC der letzten wirksamen Änderung je Feld einer Entität (Grundlage der Konflikterkennung). */
export interface FieldVersions {
  /** `<entityType>:<entityId>` */
  key: string;
  workspaceId: string;
  entityType: EntityType;
  entityId: string;
  fields: Record<string, string>;
}

/** Angewandte fremde Operation (Idempotenz, Cursor). */
export interface AppliedOperation {
  operationId: string;
  workspaceId: string;
  deviceId: string;
  deviceSeq: number;
  hlc: string;
  appliedAt: number;
}

/** Sync-Zustand je Arbeitsbereich: Cursor = höchste lückenlos angewandte Sequenz je Gerät. */
export interface SyncState {
  workspaceId: string;
  cursors: Record<string, number>;
  lastSyncAt: number | null;
  lastError: string | null;
}

/** Nicht verwendbare entfernte Datei; wird angezeigt statt die App abstürzen zu lassen. */
export interface QuarantineEntry {
  id: string;
  workspaceId: string;
  path: string;
  reason: string;
  detectedAt: number;
  /**
   * Datenbankversion beim Erkennen (ab v5). Eine neuere App liest die Datei erneut: Sie kennt
   * vielleicht, was die ältere nicht lesen konnte (z. B. neue Entitätsarten).
   */
  dbVersion?: number;
}

/** Lokal gespeicherter Inhalt eines Anhangs, Schlüssel = SHA-256 (gleicher Inhalt nur einmal). */
export interface StoredBlob {
  sha256: string;
  mimeType: string;
  size: number;
  data: ArrayBuffer;
  storedAt: number;
}

/**
 * Übertragungszustand eines Inhalts (nur lokal). Für den wiederaufnehmbaren Upload werden
 * Sitzung und bestätigter Versatz nach jedem Teil gespeichert.
 */
export interface Transfer {
  sha256: string;
  workspaceId: string;
  /** pending: noch hochzuladen; uploading: Sitzung offen; done: in der Cloud; missing: Inhalt fehlt lokal und in der Cloud noch nicht vorhanden. */
  status: 'pending' | 'uploading' | 'done' | 'missing';
  sessionId: string | null;
  offset: number;
  size: number;
  lastError: string | null;
  updatedAt: number;
}

export type SeedlyDatabase = Dexie & {
  workspaces: EntityTable<Workspace, 'id'>;
  lots: EntityTable<Lot, 'id'>;
  movements: EntityTable<Movement, 'id'>;
  notes: EntityTable<Note, 'id'>;
  tasks: EntityTable<Task, 'id'>;
  outbox: EntityTable<OutboxEntry, 'operationId'>;
  meta: EntityTable<DeviceMeta, 'key'>;
  versions: EntityTable<FieldVersions, 'key'>;
  appliedOps: EntityTable<AppliedOperation, 'operationId'>;
  syncState: EntityTable<SyncState, 'workspaceId'>;
  conflicts: EntityTable<Conflict, 'id'>;
  quarantine: EntityTable<QuarantineEntry, 'id'>;
  attachments: EntityTable<Attachment, 'id'>;
  blobs: EntityTable<StoredBlob, 'sha256'>;
  transfers: EntityTable<Transfer, 'sha256'>;
};

export const defaultDatabaseName = 'seedly-prototype';
export const currentDatabaseVersion = 5;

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
  // v3: Tabellen für die Synchronisierung (rein additiv, keine Datenumwandlung).
  db.version(3).stores({
    versions: 'key, workspaceId',
    appliedOps: 'operationId, [deviceId+deviceSeq], workspaceId',
    syncState: 'workspaceId',
    conflicts: 'id, workspaceId',
    quarantine: 'id, workspaceId',
  });
  // v4: Feldversionen für Daten aus der Zeit vor v3 aus der eigenen Outbox nachtragen.
  // Ohne sie meldete der erste Sync falsche Konflikte (Basisversion fehlte).
  db.version(4)
    .stores({})
    .upgrade(async (tx) => {
      const operations = (await tx.table('outbox').toArray()) as OutboxEntry[];
      const existing = (await tx.table('versions').toArray()) as FieldVersions[];
      const rows = backfillVersions(operations, existing);
      await tx.table('versions').bulkPut(rows);
    });
  // v5: Anhänge (Metadaten synchronisiert), lokale Inhalte und Übertragungszustand; rein additiv.
  db.version(5).stores({
    attachments: 'id, lotId, workspaceId, sha256',
    blobs: 'sha256',
    transfers: 'sha256, workspaceId, status',
  });
  return db;
}

/**
 * Berechnet Feldversionen aus Operationen (create: alle Felder, update: geänderte Felder,
 * delete: deletedAt und updatedAt) und führt sie mit vorhandenen zusammen (je Feld die spätere).
 */
export function backfillVersions(
  operations: readonly OutboxEntry[],
  existing: readonly FieldVersions[],
): FieldVersions[] {
  const rows = new Map(existing.map((row) => [row.key, { ...row, fields: { ...row.fields } }]));
  for (const op of operations) {
    if (op.entityType === 'movement') continue;
    const key = versionKey(op.entityType, op.entityId);
    const row = rows.get(key) ?? {
      key,
      workspaceId: op.workspaceId,
      entityType: op.entityType,
      entityId: op.entityId,
      fields: {},
    };
    const fields = op.action === 'delete' ? ['deletedAt', 'updatedAt'] : Object.keys(op.payload);
    for (const field of fields) {
      const current = row.fields[field];
      if (current === undefined || op.hlc > current) row.fields[field] = op.hlc;
    }
    rows.set(key, row);
  }
  return [...rows.values()];
}

/** Alle Tabellen mit Fachdaten oder Sync-Zustand (für Transaktionen über alles). */
export function allTables(db: SeedlyDatabase) {
  return [
    db.workspaces,
    db.lots,
    db.movements,
    db.notes,
    db.tasks,
    db.outbox,
    db.meta,
    db.versions,
    db.appliedOps,
    db.syncState,
    db.conflicts,
    db.quarantine,
    db.attachments,
    db.blobs,
    db.transfers,
  ];
}

export function versionKey(entityType: EntityType, entityId: string): string {
  return `${entityType}:${entityId}`;
}
