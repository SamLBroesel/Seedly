import type { DexieOptions } from 'dexie';
import { createSnapshot, readStoredVersion, type SnapshotInfo } from './backup';
import {
  defaultDatabaseName,
  latestVersion,
  openDatabase,
  schemaVersions,
  type SchemaVersion,
} from './db';
import { Repository } from './repository';

// Start der lokalen Datenbank (Ablauf aus Phase 0, P04 bestanden).

export type DatabaseFailure = 'open' | 'backup' | 'migration' | 'newer-version';

export type DatabaseState =
  | { status: 'opening' }
  | {
      status: 'ready';
      repository: Repository;
      version: number;
      /** Version vor der Migration in diesem Start; null, wenn keine Migration lief. */
      migratedFrom: number | null;
      snapshot: SnapshotInfo | null;
    }
  | {
      status: 'failed';
      reason: DatabaseFailure;
      detail: string;
      storedVersion: number | null;
      snapshot: SnapshotInfo | null;
    }
  /** Ein anderes Fenster hat eine neuere Version geöffnet; dieses muss neu laden. */
  | { status: 'outdated' };

export interface InitOptions {
  name?: string;
  dexieOptions?: DexieOptions;
  appVersion: string;
  /** Testnaht: Schema-Versionen (z. B. künstliche v2 im Migrationstest). */
  versions?: readonly SchemaVersion[];
  /** Testnaht für den Fehlerpfad „Sicherung fehlgeschlagen“. */
  snapshot?: typeof createSnapshot;
  onOutdated?: () => void;
}

/**
 * Öffnet die lokale Datenbank:
 * 1. gespeicherte Version ermitteln, ohne etwas zu verändern,
 * 2. vor jeder Migration eine vollständige Sicherung in einer eigenen Datenbank anlegen,
 *    ohne erfolgreiche Sicherung wird nicht migriert,
 * 3. öffnen und migrieren; bricht die Migration ab, bleibt die alte Version unverändert.
 */
export async function initDatabase(options: InitOptions): Promise<DatabaseState> {
  const name = options.name ?? defaultDatabaseName;
  const dexieOptions = options.dexieOptions;
  const versions = options.versions ?? schemaVersions;
  const target = latestVersion(versions);
  let storedVersion: number | null;
  try {
    storedVersion = await readStoredVersion(name, dexieOptions);
  } catch (error) {
    return failed('open', error, null, null);
  }
  if (storedVersion !== null && storedVersion > target) {
    return failed(
      'newer-version',
      `Gespeichert v${storedVersion}, App kennt bis v${target}`,
      storedVersion,
      null,
    );
  }

  let snapshot: SnapshotInfo | null = null;
  const needsMigration = storedVersion !== null && storedVersion < target;
  if (needsMigration) {
    try {
      snapshot = await (options.snapshot ?? createSnapshot)({
        databaseName: name,
        toVersion: target,
        appVersion: options.appVersion,
        ...(dexieOptions ? { options: dexieOptions } : {}),
      });
    } catch (error) {
      return failed('backup', error, storedVersion, null);
    }
  }

  const db = openDatabase(name, dexieOptions, versions);
  try {
    await db.open();
  } catch (error) {
    db.close();
    return failed(needsMigration ? 'migration' : 'open', error, storedVersion, snapshot);
  }
  db.on('versionchange', () => {
    db.close();
    options.onOutdated?.();
  });
  return {
    status: 'ready',
    repository: new Repository(db),
    version: db.verno,
    migratedFrom: needsMigration ? storedVersion : null,
    snapshot,
  };
}

function failed(
  reason: DatabaseFailure,
  error: unknown,
  storedVersion: number | null,
  snapshot: SnapshotInfo | null,
): DatabaseState {
  const detail =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === 'string'
        ? error
        : String(error);
  return { status: 'failed', reason, detail, storedVersion, snapshot };
}

// ---------- Zustand für die App (ein Fenster, eine Verbindung) ----------

let state: DatabaseState = { status: 'opening' };
let started = false;
const listeners = new Set<() => void>();

function setState(next: DatabaseState) {
  state = next;
  for (const listener of listeners) listener();
}

export const databaseStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getState(): DatabaseState {
    return state;
  },
};

/** Beim App-Start einmal aufrufen; eine Migration läuft damit vor der ersten Nutzung. */
export function startDatabase(appVersion: string): void {
  if (started) return;
  started = true;
  void initDatabase({ appVersion, onOutdated: () => setState({ status: 'outdated' }) }).then(
    setState,
  );
}

export function getRepository(): Repository {
  if (state.status !== 'ready') throw new Error('Lokale Datenbank ist nicht bereit');
  return state.repository;
}
