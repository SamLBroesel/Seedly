import { Dexie, type DexieOptions, type EntityTable } from 'dexie';
import { uuidv7 } from './ids';

// Lokale Sicherung des vollständigen Datenbankinhalts (aus Phase 0 übernommen, P04 bestanden).
// Liegt in einer eigenen Datenbank, damit sie eine abgebrochene Migration übersteht.

/** Lokale Sicherung des vollständigen Datenbankinhalts. */
export interface Snapshot {
  id: string;
  createdAt: number;
  databaseName: string;
  fromVersion: number;
  toVersion: number;
  appVersion: string;
  /** Anlass: Schema-Migration, Löschen eines Arbeitsbereichs, Wiederherstellen einer Sicherung. */
  reason: BackupReason;
  tables: Record<string, unknown[]>;
}

export type BackupReason = 'before-migration' | 'before-delete' | 'before-import';

export type SnapshotInfo = Omit<Snapshot, 'tables'> & { rowCount: number };

type BackupDatabase = Dexie & { snapshots: EntityTable<Snapshot, 'id'> };

export function backupDatabaseName(databaseName: string): string {
  return `${databaseName}-backups`;
}

/** Eigene Datenbank: übersteht eine abgebrochene Migration der Hauptdatenbank. */
function openBackupDatabase(databaseName: string, options?: DexieOptions): BackupDatabase {
  const db = new Dexie(backupDatabaseName(databaseName), options) as BackupDatabase;
  db.version(1).stores({ snapshots: 'id, createdAt' });
  return db;
}

/** Liefert die gespeicherte Version, ohne ein Schema anzulegen; null, wenn es keine Datenbank gibt. */
export async function readStoredVersion(
  databaseName: string,
  options?: DexieOptions,
): Promise<number | null> {
  const factory = (options?.indexedDB as IDBFactory | undefined) ?? indexedDB;
  const existing = await factory.databases();
  if (!existing.some((info) => info.name === databaseName)) return null;
  const probe = new Dexie(databaseName, options);
  try {
    await probe.open();
    return probe.verno;
  } finally {
    probe.close();
  }
}

/**
 * Sichert alle Tabellen der bestehenden Datenbank, ohne sie zu verändern (dynamisches Öffnen
 * ohne Schema). Wirft, wenn die Sicherung nicht vollständig geschrieben werden konnte.
 */
export async function createSnapshot(input: {
  databaseName: string;
  toVersion: number;
  appVersion: string;
  options?: DexieOptions;
  now?: number;
  reason?: BackupReason;
}): Promise<SnapshotInfo> {
  const now = input.now ?? Date.now();
  const probe = new Dexie(input.databaseName, input.options);
  let snapshot: Snapshot;
  try {
    await probe.open();
    const tables: Record<string, unknown[]> = {};
    await probe.transaction('r', probe.tables, async () => {
      for (const table of probe.tables) tables[table.name] = await table.toArray();
    });
    snapshot = {
      id: uuidv7(now),
      createdAt: now,
      databaseName: input.databaseName,
      fromVersion: probe.verno,
      toVersion: input.toVersion,
      appVersion: input.appVersion,
      reason: input.reason ?? 'before-migration',
      tables,
    };
  } finally {
    probe.close();
  }
  const backups = openBackupDatabase(input.databaseName, input.options);
  try {
    await backups.snapshots.add(snapshot);
    const stored = await backups.snapshots.get(snapshot.id);
    if (!stored || countRows(stored) !== countRows(snapshot)) {
      throw new Error('Sicherung unvollständig gespeichert');
    }
  } finally {
    backups.close();
  }
  return describeSnapshot(snapshot);
}

export async function listSnapshots(
  databaseName: string,
  options?: DexieOptions,
): Promise<SnapshotInfo[]> {
  const backups = openBackupDatabase(databaseName, options);
  try {
    const all = await backups.snapshots.orderBy('createdAt').reverse().toArray();
    return all.map(describeSnapshot);
  } finally {
    backups.close();
  }
}

export async function readSnapshot(
  databaseName: string,
  id: string,
  options?: DexieOptions,
): Promise<Snapshot | undefined> {
  const backups = openBackupDatabase(databaseName, options);
  try {
    return await backups.snapshots.get(id);
  } finally {
    backups.close();
  }
}

/** JSON für den Download; enthält Format-Kennung und Version für einen späteren Import. */
export function snapshotToJson(snapshot: Snapshot): string {
  return JSON.stringify(
    { format: 'seedly-local-snapshot', formatVersion: 1, ...snapshot },
    null,
    2,
  );
}

function countRows(snapshot: Pick<Snapshot, 'tables'>): number {
  return Object.values(snapshot.tables).reduce((sum, rows) => sum + rows.length, 0);
}

function describeSnapshot(snapshot: Snapshot): SnapshotInfo {
  const { tables, ...info } = snapshot;
  return { ...info, rowCount: countRows({ tables }) };
}
