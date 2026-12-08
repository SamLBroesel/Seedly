import { useMemo } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { effectiveNode } from '../data/tree';
import { useGarden, type AreaNode, type AreaTree } from '../garden/useGarden';
import type { GardenArea } from '../garden/model';
import { useInventory, type InventoryState } from '../inventory/useInventory';
import { useDeviceSettings } from '../settings';
import { sortEvents, summarizeGroups, type GroupSummary } from './lifecycle';
import type { CultivationEvent, CultivationGroup } from './model';

export interface GroupView {
  group: CultivationGroup;
  /** Anzeigename: Pflanze und/oder eigene Bezeichnung. */
  name: string;
  summary: GroupSummary;
  /** Wirksame Fläche (bei gelöschter Fläche der nächste aktive Vorfahre). */
  area: AreaNode | null;
  /** Ereignisse chronologisch, ohne gelöschte. */
  events: CultivationEvent[];
}

type InventoryReady = Extract<InventoryState, { status: 'ready' }>;

export type CultivationState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | {
      status: 'ready';
      workspaceId: string;
      inventory: InventoryReady;
      tree: AreaTree;
      areas: ReadonlyMap<string, GardenArea>;
      /** Aktive Gruppen, nach Beginn (neueste zuerst) und Name. */
      groups: GroupView[];
      /** Alle Gruppen einschließlich gelöschter. */
      groupById: ReadonlyMap<string, GroupView>;
    };

/** Anbau des aktiven Arbeitsbereichs, live (auch Änderungen aus dem Abgleich). */
export function useCultivation(): CultivationState {
  const [{ locale }] = useDeviceSettings();
  const inventory = useInventory();
  const garden = useGarden();
  const workspaceId = inventory.status === 'ready' ? inventory.workspaceId : null;
  const data = useRepositoryQuery(
    async (repository) => {
      if (!workspaceId) return null;
      const db = repository.db;
      const [groups, events] = await Promise.all([
        db.cultivationGroups.where('workspaceId').equals(workspaceId).toArray(),
        db.cultivationEvents.where('workspaceId').equals(workspaceId).toArray(),
      ]);
      return { groups, events };
    },
    `cultivation:${workspaceId ?? 'none'}`,
  );

  const view = useMemo(() => {
    if (inventory.status !== 'ready' || garden.status !== 'ready') return null;
    if (data.status !== 'ready' || !data.value) return null;
    const { groups, events } = data.value;
    const summaries = summarizeGroups(groups, events);
    const active = sortEvents(events.filter((event) => event.deletedAt === null));
    const eventsOf = new Map<string, CultivationEvent[]>();
    for (const event of active) {
      eventsOf.set(event.groupId, [...(eventsOf.get(event.groupId) ?? []), event]);
    }
    const library = inventory.library;
    const groupById = new Map<string, GroupView>();
    for (const group of groups) {
      const plantName = group.plantRef ? library.byRef.get(group.plantRef)?.values.name : null;
      const summary = summaries.get(group.id);
      if (!summary) continue;
      groupById.set(group.id, {
        group,
        name:
          plantName && group.label
            ? `${plantName} – ${group.label}`
            : (plantName ?? group.label ?? '?'),
        summary,
        area: effectiveNode(group.areaId, garden.areas, garden.tree),
        events: eventsOf.get(group.id) ?? [],
      });
    }
    const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
    const list = [...groupById.values()]
      .filter((entry) => entry.group.deletedAt === null)
      .sort(
        (a, b) =>
          (b.summary.startedOn ?? '9999').localeCompare(a.summary.startedOn ?? '9999') ||
          collator.compare(a.name, b.name) ||
          a.group.id.localeCompare(b.group.id),
      );
    return { groups: list, groupById };
  }, [inventory, garden, data, locale]);

  if (inventory.status === 'error') return inventory;
  if (garden.status === 'error') return garden;
  if (data.status === 'error') return { status: 'error', error: data.error };
  if (!view || inventory.status !== 'ready' || garden.status !== 'ready') {
    return { status: 'loading' };
  }
  return {
    status: 'ready',
    workspaceId: inventory.workspaceId,
    inventory,
    tree: garden.tree,
    areas: garden.areas,
    ...view,
  };
}
