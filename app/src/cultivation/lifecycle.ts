import {
  isGroupEvent,
  type CultivationEvent,
  type CultivationGroup,
  type EventKind,
  type IndividualPlant,
} from './model';

// Rechenlogik des Anbaus: Status, Anzahl und tatsächliche Keimquote nur aus Ereignissen.
// Reihenfolgeunabhängig, damit jedes Gerät nach dem Abgleich dasselbe zeigt.

export const groupStatuses = [
  'planned',
  'sown',
  'germinated',
  'pricked',
  'planted',
  'harvesting',
  'closed',
] as const;
export type GroupStatus = (typeof groupStatuses)[number];

const statusOfKind: Partial<Record<EventKind, GroupStatus>> = {
  'sow-indoor': 'sown',
  'sow-direct': 'sown',
  germination: 'germinated',
  'prick-out': 'pricked',
  'plant-out': 'planted',
  harvest: 'harvesting',
};

/** Chronologisch (Gartendatum, dann Erfassung, dann ID). */
export function sortEvents<T extends CultivationEvent>(events: readonly T[]): T[] {
  return [...events].sort(
    (a, b) =>
      a.occurredOn.localeCompare(b.occurredOn) ||
      a.createdAt - b.createdAt ||
      a.id.localeCompare(b.id),
  );
}

export interface GroupSummary {
  status: GroupStatus;
  /**
   * Aktuelle Anzahl Pflanzen: gekeimt (sonst gesät, sonst zuletzt gepflanzt) plus übernommen
   * aus Aufteilungen, minus Verluste und abgegebene; null ohne Angaben.
   */
  count: number | null;
  approximate: boolean;
  sown: number | null;
  germinated: number | null;
  /** Erstes Ereignis (Beginn), letztes Ereignis. */
  startedOn: string | null;
  last: CultivationEvent | null;
  /** Einzeln geführt (0.4, E2): Pflanzen der Gruppe nach Status; null = nicht einzeln geführt. */
  plants: { alive: number; lost: number; closed: number } | null;
}

export type PlantStatus = 'alive' | 'lost' | 'closed';

export interface PlantState {
  status: PlantStatus;
  /** Datum des Verlusts bzw. Abschlusses. */
  since: string | null;
}

/**
 * Status jeder Einzelpflanze aus Ereignissen: verloren mit einem Verlust, der sie nennt;
 * abgeschlossen mit einem Abschluss, der sie nennt, oder mit dem Abschluss ihrer Gruppe.
 * Löscht man das Ereignis, lebt die Pflanze wieder (keine gespeicherten Zustände).
 */
export function plantStates(
  plants: readonly IndividualPlant[],
  events: readonly CultivationEvent[],
): Map<string, PlantState> {
  const lost = new Map<string, string>();
  const closed = new Map<string, string>();
  const groupClosed = new Map<string, string>();
  const first = (map: Map<string, string>, key: string, date: string) => {
    const current = map.get(key);
    if (current === undefined || date < current) map.set(key, date);
  };
  for (const event of events) {
    if (event.deletedAt !== null) continue;
    if (event.kind !== 'loss' && event.kind !== 'close') continue;
    if (isGroupEvent(event)) {
      if (event.kind === 'close') first(groupClosed, event.groupId, event.occurredOn);
      continue;
    }
    for (const id of event.plantIds ?? []) {
      first(event.kind === 'loss' ? lost : closed, id, event.occurredOn);
    }
  }
  const result = new Map<string, PlantState>();
  for (const plant of plants) {
    const lostOn = lost.get(plant.id);
    const closedOn = closed.get(plant.id) ?? groupClosed.get(plant.groupId);
    result.set(
      plant.id,
      lostOn !== undefined
        ? { status: 'lost', since: lostOn }
        : closedOn !== undefined
          ? { status: 'closed', since: closedOn }
          : { status: 'alive', since: null },
    );
  }
  return result;
}

const sumOf = (events: readonly CultivationEvent[]) => {
  const counted = events.filter((event) => event.count !== null);
  return counted.length === 0 ? null : counted.reduce((sum, event) => sum + (event.count ?? 0), 0);
};

/**
 * Zusammenfassung aller Gruppen eines Arbeitsbereichs. Eine aufgeteilte Gruppe ohne eigene
 * Lebenslauf-Ereignisse übernimmt den Status ihrer Herkunftsgruppe. Status und Anzahl rechnen nur
 * mit Ereignissen der ganzen Gruppe; bei einzeln geführten Gruppen (0.4, E2) ist die Anzahl die
 * der lebenden Pflanzen.
 */
export function summarizeGroups(
  groups: readonly CultivationGroup[],
  events: readonly CultivationEvent[],
  individuals: readonly IndividualPlant[] = [],
): Map<string, GroupSummary> {
  const all = sortEvents(events.filter((event) => event.deletedAt === null));
  const active = all.filter(isGroupEvent);
  const plants = individuals.filter((plant) => plant.deletedAt === null);
  const states = plantStates(plants, all);
  const plantsOf = new Map<string, { alive: number; lost: number; closed: number }>();
  for (const plant of plants) {
    const counts = plantsOf.get(plant.groupId) ?? { alive: 0, lost: 0, closed: 0 };
    counts[states.get(plant.id)?.status ?? 'alive'] += 1;
    plantsOf.set(plant.groupId, counts);
  }
  const anyOf = new Map<string, CultivationEvent[]>();
  for (const event of all) anyOf.set(event.groupId, [...(anyOf.get(event.groupId) ?? []), event]);
  const own = new Map<string, CultivationEvent[]>();
  const incoming = new Map<string, CultivationEvent[]>();
  for (const event of active) {
    own.set(event.groupId, [...(own.get(event.groupId) ?? []), event]);
    if (event.kind === 'split' && event.targetGroupId) {
      incoming.set(event.targetGroupId, [...(incoming.get(event.targetGroupId) ?? []), event]);
    }
  }
  const byId = new Map(groups.map((group) => [group.id, group]));
  const result = new Map<string, GroupSummary>();
  const ownStatus = (id: string): GroupStatus | null => {
    const list = own.get(id) ?? [];
    if (list.some((event) => event.kind === 'close')) return 'closed';
    const stages = list.filter((event) => statusOfKind[event.kind]);
    const latest = stages.at(-1);
    return latest ? (statusOfKind[latest.kind] ?? null) : null;
  };
  const statusOf = (id: string): GroupStatus => {
    const seen = new Set<string>();
    let current: string | null = id;
    while (current !== null && !seen.has(current)) {
      seen.add(current);
      const status = ownStatus(current);
      if (status) return status;
      current = byId.get(current)?.parentGroupId ?? null;
    }
    return 'planned';
  };
  for (const group of groups) {
    const list = own.get(group.id) ?? [];
    const of = (...kinds: EventKind[]) => list.filter((event) => kinds.includes(event.kind));
    const sown = sumOf(of('sow-indoor', 'sow-direct'));
    const germinated = sumOf(of('germination'));
    const planted = of('prick-out', 'plant-out')
      .filter((event) => event.count !== null)
      .at(-1);
    const base = germinated ?? sown ?? planted?.count ?? null;
    const added = sumOf(incoming.get(group.id) ?? []);
    const removed = (sumOf(of('loss')) ?? 0) + (sumOf(of('split')) ?? 0);
    const counted = [...list, ...(incoming.get(group.id) ?? [])].filter(
      (event) => event.count !== null,
    );
    const individual = plantsOf.get(group.id) ?? null;
    const any = anyOf.get(group.id) ?? [];
    result.set(group.id, {
      status: statusOf(group.id),
      count: individual
        ? individual.alive
        : base === null && added === null
          ? null
          : Math.max(0, (base ?? 0) + (added ?? 0) - removed),
      approximate: !individual && counted.some((event) => event.approximate),
      sown,
      germinated,
      startedOn: any[0]?.occurredOn ?? null,
      last: any.at(-1) ?? null,
      plants: individual,
    });
  }
  return result;
}

/**
 * Tatsächliche Keimquote einer Charge aus Aussaaten (F02: „tatsächliche Aussaaten auswerten“):
 * nur Gruppen mit gesäter und gekeimter Anzahl; getrennt von Keimtests und Herstellerangaben.
 */
export function sowingGermination(
  lotId: string,
  groups: readonly CultivationGroup[],
  summaries: ReadonlyMap<string, GroupSummary>,
): { sown: number; germinated: number; rate: number; groups: number } | null {
  let sown = 0;
  let germinated = 0;
  let count = 0;
  for (const group of groups) {
    if (group.originLotId !== lotId || group.deletedAt !== null) continue;
    const summary = summaries.get(group.id);
    if (!summary || summary.sown === null || summary.germinated === null || summary.sown === 0) {
      continue;
    }
    sown += summary.sown;
    germinated += Math.min(summary.germinated, summary.sown);
    count += 1;
  }
  if (count === 0) return null;
  return { sown, germinated, rate: Math.round((germinated / sown) * 100), groups: count };
}
