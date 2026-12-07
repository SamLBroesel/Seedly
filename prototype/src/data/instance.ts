import type { DexieOptions } from 'dexie';
import { createSnapshot, readStoredVersion, type SnapshotInfo } from './backup';
import { currentDatabaseVersion, defaultDatabaseName, openDatabase } from './db';
import { Repository } from './repository';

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
  /** Ein anderer Tab hat eine neuere Version geöffnet; dieser Tab muss neu laden. */
  | { status: 'outdated' };

export interface InitOptions {
  name?: string;
  dexieOptions?: DexieOptions;
  appVersion: string;
  /** Testnaht für den Fehlerpfad „Sicherung fehlgeschlagen“. */
  snapshot?: typeof createSnapshot;
  onOutdated?: () => void;
}

/**
 * Öffnet die lokale Datenbank (P04):
 * 1. gespeicherte Version ermitteln, ohne etwas zu verändern,
 * 2. vor jeder Migration eine vollständige Sicherung in einer eigenen Datenbank anlegen,
 *    ohne erfolgreiche Sicherung wird nicht migriert,
 * 3. öffnen und migrieren; bricht die Migration ab, bleibt die alte Version unverändert.
 */
export async function initDatabase(options: InitOptions): Promise<DatabaseState> {
  const name = options.name ?? defaultDatabaseName;
  const dexieOptions = options.dexieOptions;
  let storedVersion: number | null;
  try {
    storedVersion = await readStoredVersion(name, dexieOptions);
  } catch (error) {
    return failed('open', error, null, null);
  }
  if (storedVersion !== null && storedVersion > currentDatabaseVersion) {
    return failed(
      'newer-version',
      `Gespeichert v${storedVersion}, App kennt bis v${currentDatabaseVersion}`,
      storedVersion,
      null,
    );
  }

  let snapshot: SnapshotInfo | null = null;
  const needsMigration = storedVersion !== null && storedVersion < currentDatabaseVersion;
  if (needsMigration) {
    try {
      snapshot = await (options.snapshot ?? createSnapshot)({
        databaseName: name,
        toVersion: currentDatabaseVersion,
        appVersion: options.appVersion,
        ...(dexieOptions ? { options: dexieOptions } : {}),
      });
    } catch (error) {
      return failed('backup', error, storedVersion, null);
    }
  }

  const db = openDatabase(name, dexieOptions);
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

// ---------- Zustand für die App (ein Tab, eine Verbindung) ----------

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

/** Beim App-Start einmal aufrufen; Migration läuft damit vor der ersten Nutzung. */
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
