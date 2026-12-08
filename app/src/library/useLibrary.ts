import { useEffect, useMemo, useState } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { useDeviceSettings } from '../settings';
import { useWorkspaces } from '../workspace';
import type { PlantCategory } from './model';
import { resolveLibrary, type ResolvedLibrary } from './resolve';
import { loadSystemLibrary, type SystemLibrary } from './system';

export type LibraryState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | {
      status: 'ready';
      workspaceId: string;
      system: SystemLibrary;
      library: ResolvedLibrary;
      /** Eigene Kategorien (ohne gelöschte). */
      categories: PlantCategory[];
    };

/** Systembibliothek einmal laden (eigener Baustein, offline vom Service Worker). */
function useSystemLibrary(): SystemLibrary | Error | null {
  const [system, setSystem] = useState<SystemLibrary | Error | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadSystemLibrary().then(
      (library) => !cancelled && setSystem(library),
      (error: unknown) =>
        !cancelled && setSystem(error instanceof Error ? error : new Error(String(error))),
    );
    return () => {
      cancelled = true;
    };
  }, []);
  return system;
}

/** Bibliothek des aktiven Arbeitsbereichs, live (auch Änderungen aus dem Abgleich). */
export function useLibrary(): LibraryState {
  const [{ locale }] = useDeviceSettings();
  const workspaces = useWorkspaces();
  const workspaceId = workspaces.status === 'ready' ? (workspaces.active?.id ?? null) : null;
  const system = useSystemLibrary();
  const own = useRepositoryQuery(
    async (repository) => {
      if (!workspaceId) return null;
      const [overrides, plants, categories] = await Promise.all([
        repository.db.plantOverrides.where('workspaceId').equals(workspaceId).toArray(),
        repository.db.plants.where('workspaceId').equals(workspaceId).toArray(),
        repository.db.plantCategories.where('workspaceId').equals(workspaceId).toArray(),
      ]);
      return { overrides, plants, categories };
    },
    `library:${workspaceId ?? 'none'}`,
  );
  const library = useMemo(() => {
    if (!(system && !(system instanceof Error)) || own.status !== 'ready' || !own.value) {
      return null;
    }
    return resolveLibrary({
      system,
      overrides: own.value.overrides,
      plants: own.value.plants,
      locale,
    });
  }, [system, own, locale]);

  if (system instanceof Error) return { status: 'error', error: system };
  if (own.status === 'error') return { status: 'error', error: own.error };
  if (!system || !library || !workspaceId || own.status !== 'ready' || !own.value) {
    return { status: 'loading' };
  }
  return {
    status: 'ready',
    workspaceId,
    system,
    library,
    categories: own.value.categories
      .filter((category) => category.deletedAt === null)
      .sort((a, b) => a.name.localeCompare(b.name, locale)),
  };
}
