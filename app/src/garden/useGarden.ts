import { useMemo } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { buildTree, type Tree, type TreeNode } from '../data/tree';
import { useDeviceSettings } from '../settings';
import { useWorkspaces } from '../workspace';
import type { GardenArea } from './model';

export type AreaNode = TreeNode<GardenArea>;
export type AreaTree = Tree<GardenArea>;

export type GardenState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | {
      status: 'ready';
      workspaceId: string;
      tree: AreaTree;
      /** Alle Flächen einschließlich gelöschter (für Verweise und wirksame Fläche). */
      areas: ReadonlyMap<string, GardenArea>;
    };

/** Gärten und Flächen des aktiven Arbeitsbereichs, live (auch Änderungen aus dem Abgleich). */
export function useGarden(): GardenState {
  const [{ locale }] = useDeviceSettings();
  const workspaces = useWorkspaces();
  const workspaceId = workspaces.status === 'ready' ? (workspaces.active?.id ?? null) : null;
  const data = useRepositoryQuery(
    async (repository) =>
      workspaceId
        ? repository.db.gardenAreas.where('workspaceId').equals(workspaceId).toArray()
        : null,
    `garden:${workspaceId ?? 'none'}`,
  );
  const view = useMemo(() => {
    if (data.status !== 'ready' || !data.value) return null;
    return {
      tree: buildTree(data.value, locale),
      areas: new Map(data.value.map((area) => [area.id, area])),
    };
  }, [data, locale]);
  if (data.status === 'error') return { status: 'error', error: data.error };
  if (!view || !workspaceId) return { status: 'loading' };
  return { status: 'ready', workspaceId, ...view };
}
