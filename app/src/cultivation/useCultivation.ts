import { useMemo } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { effectiveNode } from '../data/tree';
import { useGarden, type AreaNode, type AreaTree } from '../garden/useGarden';
import type { GardenArea } from '../garden/model';
import { useInventory, type InventoryState } from '../inventory/useInventory';
import { useDeviceSettings } from '../settings';
import {
  plantStates,
  sortEvents,
  summarizeGroups,
  type GroupSummary,
  type PlantState,
} from './lifecycle';
import type { CultivationEvent, CultivationGroup, IndividualPlant } from './model';
import type { Task } from '../tasks/model';
import type { FollowUpOptions } from '../tasks/rules';
import type { SequenceStep } from '../tasks/sequences';
import type { PlanEntry } from '../planning/model';
import { needOf, type LotInfo, type Need } from '../planning/need';
import { lotInfosOf } from '../planning/lots';
import { gardenDate } from '../inventory/actions';
import type { ResolvedLibrary } from '../library/resolve';

export interface TaskView {
  task: Task;
  /** Gruppe der Aufgabe (auch gelöscht, für den Verlauf). */
  group: GroupView | null;
  /** Wirksame Fläche: die der Gruppe, sonst die eigene. */
  area: AreaNode | null;
  /** Offen und sichtbar: geplant, Gruppe weder gelöscht noch abgeschlossen. */
  open: boolean;
  /** Aufgabe aus der Anbauplanung: Eintrag und Bedarf (0.4, E1). */
  plan: { entry: PlanEntry; need: Need } | null;
}

/**
 * Folgeaufgaben (C2): heute, die Werte der Pflanze aus der Bibliothek und die im Arbeitsbereich
 * abgeschalteten Schritte (0.4, E3).
 */
export function followUpsFor(
  library: ResolvedLibrary,
  plantRef: string | null,
  disabled: readonly SequenceStep[] = [],
): FollowUpOptions {
  const values = plantRef ? library.byRef.get(plantRef)?.values : undefined;
  return {
    today: gardenDate(),
    times: values
      ? {
          germinationDays: values.germinationDays,
          plantOut: values.plantOut,
          harvest: values.harvest,
          prickOutDays: values.prickOutDays,
          plantOutDays: values.plantOutDays,
          harvestDays: values.harvestDays,
        }
      : null,
    disabled,
  };
}

/** Einzelpflanze (0.4, E2). */
export interface PlantView {
  plant: IndividualPlant;
  state: PlantState;
  /** Wirksame Fläche: die eigene, sonst die der Gruppe. */
  area: AreaNode | null;
  /** Ereignisse mit Bezug auf diese Pflanze (aus allen Gruppen), chronologisch. */
  events: CultivationEvent[];
}

export interface GroupView {
  group: CultivationGroup;
  /** Anzeigename: Pflanze und/oder eigene Bezeichnung. */
  name: string;
  summary: GroupSummary;
  /** Wirksame Fläche (bei gelöschter Fläche der nächste aktive Vorfahre). */
  area: AreaNode | null;
  /** Ereignisse chronologisch, ohne gelöschte. */
  events: CultivationEvent[];
  /** Einzelpflanzen ohne gelöschte, nach Nummer; leer = nicht einzeln geführt. */
  plants: PlantView[];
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
      /** Einzelpflanzen einschließlich gelöschter (0.4, E2). */
      plantById: ReadonlyMap<string, PlantView>;
      /** Aufgaben ohne gelöschte, nach Termin. */
      tasks: TaskView[];
      /** Abgeschaltete Schritte der festen Abläufe (0.4, E3). */
      disabledSequences: readonly SequenceStep[];
      /** Planeinträge aller Saisons ohne gelöschte (0.4, E1). */
      plans: PlanEntry[];
      /** Chargen für die Bedarfsrechnung (auch gelöschte, für Verweise). */
      lotInfos: LotInfo[];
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
      const [groups, events, tasks, workspace, plans, individuals] = await Promise.all([
        db.cultivationGroups.where('workspaceId').equals(workspaceId).toArray(),
        db.cultivationEvents.where('workspaceId').equals(workspaceId).toArray(),
        db.tasks.where('workspaceId').equals(workspaceId).toArray(),
        db.workspaces.get(workspaceId),
        db.planEntries.where('workspaceId').equals(workspaceId).toArray(),
        db.individualPlants.where('workspaceId').equals(workspaceId).toArray(),
      ]);
      return {
        groups,
        individuals,
        events,
        tasks,
        plans,
        disabledSequences: workspace?.disabledSequences ?? [],
      };
    },
    `cultivation:${workspaceId ?? 'none'}`,
  );

  const view = useMemo(() => {
    if (inventory.status !== 'ready' || garden.status !== 'ready') return null;
    if (data.status !== 'ready' || !data.value) return null;
    const { groups, events, tasks, disabledSequences, individuals } = data.value;
    const summaries = summarizeGroups(groups, events, individuals);
    const lotInfos = lotInfosOf(inventory.lotById.values(), groups, summaries);
    const plans = data.value.plans.filter((entry) => entry.deletedAt === null);
    const planById = new Map(plans.map((entry) => [entry.id, entry]));
    const active = sortEvents(events.filter((event) => event.deletedAt === null));
    const eventsOf = new Map<string, CultivationEvent[]>();
    const eventsOfPlant = new Map<string, CultivationEvent[]>();
    for (const event of active) {
      eventsOf.set(event.groupId, [...(eventsOf.get(event.groupId) ?? []), event]);
      for (const id of event.plantIds ?? []) {
        eventsOfPlant.set(id, [...(eventsOfPlant.get(id) ?? []), event]);
      }
    }
    const states = plantStates(individuals, events);
    const plantById = new Map<string, PlantView>();
    const plantsOf = new Map<string, PlantView[]>();
    const groupAreas = new Map(groups.map((group) => [group.id, group.areaId]));
    for (const plant of [...individuals].sort((a, b) => a.number - b.number)) {
      const groupAreaId = groupAreas.get(plant.groupId) ?? null;
      const view: PlantView = {
        plant,
        state: states.get(plant.id) ?? { status: 'alive', since: null },
        area: effectiveNode(plant.areaId ?? groupAreaId, garden.areas, garden.tree),
        events: eventsOfPlant.get(plant.id) ?? [],
      };
      plantById.set(plant.id, view);
      if (plant.deletedAt === null) {
        plantsOf.set(plant.groupId, [...(plantsOf.get(plant.groupId) ?? []), view]);
      }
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
        plants: plantsOf.get(group.id) ?? [],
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
    const taskViews: TaskView[] = tasks
      .filter((task) => task.deletedAt === null)
      .sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id))
      .map((task) => {
        const group = task.groupId ? (groupById.get(task.groupId) ?? null) : null;
        const area = group ? group.area : effectiveNode(task.areaId, garden.areas, garden.tree);
        const groupOpen =
          !group || (group.group.deletedAt === null && group.summary.status !== 'closed');
        const entry = task.planEntryId ? planById.get(task.planEntryId) : undefined;
        return {
          task,
          group,
          area,
          open: task.status === 'planned' && groupOpen,
          plan: entry ? { entry, need: needOf(entry, lotInfos) } : null,
        };
      });
    return {
      groups: list,
      groupById,
      plantById,
      tasks: taskViews,
      disabledSequences,
      plans,
      lotInfos,
    };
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
