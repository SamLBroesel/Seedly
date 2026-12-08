import { useSyncExternalStore } from 'react';
import { databaseStore } from './instance';
import type { Repository } from './repository';
import { useLiveQuery, type LiveResult } from './useLiveQuery';

/**
 * Live-Abfrage auf der lokalen Datenbank, erst wenn sie geöffnet ist; vorher `loading`.
 * Vermeidet Zugriffe während des Starts oder einer Migration.
 */
export function useRepositoryQuery<T>(
  query: (repository: Repository) => Promise<T>,
  key: string,
): LiveResult<T> {
  const database = useSyncExternalStore(databaseStore.subscribe, databaseStore.getState);
  const repository = database.status === 'ready' ? database.repository : null;
  const result = useLiveQuery(
    () => (repository ? query(repository) : Promise.resolve(null)),
    repository ? key : `${key}:not-ready`,
  );
  if (!repository || result.status !== 'ready') {
    return result.status === 'error' ? result : { status: 'loading' };
  }
  return result as LiveResult<T>;
}
