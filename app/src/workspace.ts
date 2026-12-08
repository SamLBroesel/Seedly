import { useSyncExternalStore } from 'react';
import { databaseStore } from './data/instance';
import type { Workspace } from './data/model';
import { useLiveQuery } from './data/useLiveQuery';
import { storageKeys } from './storageKeys';

// Aktiver Arbeitsbereich: gilt für dieses Gerät (localStorage), nicht synchronisiert. Die Liste
// kommt live aus der Datenbank, damit sie auch nach Änderungen in anderen Fenstern stimmt.

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

let selectedId: string | null = (() => {
  try {
    return storage()?.getItem(storageKeys.activeWorkspace) ?? null;
  } catch {
    return null;
  }
})();
const listeners = new Set<() => void>();

export const activeWorkspaceStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => selectedId,
  select(id: string) {
    selectedId = id;
    try {
      storage()?.setItem(storageKeys.activeWorkspace, id);
    } catch {
      // nicht speicherbar: gilt bis zum Neuladen
    }
    for (const listener of listeners) listener();
  },
};

/** Gewählter Arbeitsbereich, sonst der älteste (z. B. wenn der gewählte gelöscht wurde). */
export function resolveActive(workspaces: readonly Workspace[], id: string | null) {
  return workspaces.find((workspace) => workspace.id === id) ?? workspaces[0] ?? null;
}

export type WorkspacesState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; workspaces: Workspace[]; active: Workspace | null };

export function useWorkspaces(): WorkspacesState {
  const database = useSyncExternalStore(databaseStore.subscribe, databaseStore.getState);
  const selected = useSyncExternalStore(activeWorkspaceStore.subscribe, activeWorkspaceStore.get);
  const repository = database.status === 'ready' ? database.repository : null;
  const list = useLiveQuery(
    () => (repository ? repository.listWorkspaces() : Promise.resolve(null)),
    repository ? 'workspaces' : 'no-database',
  );
  if (database.status === 'opening') return { status: 'loading' };
  if (database.status !== 'ready') return { status: 'unavailable' };
  if (list.status !== 'ready' || !list.value) return { status: 'loading' };
  return {
    status: 'ready',
    workspaces: list.value,
    active: resolveActive(list.value, selected),
  };
}
