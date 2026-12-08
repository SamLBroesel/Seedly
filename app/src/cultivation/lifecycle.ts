import type { CultivationEvent, CultivationGroup, EventKind } from './model';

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
}

const sumOf = (events: readonly CultivationEvent[]) => {
  const counted = events.filter((event) => event.count !== null);
  return counted.length === 0 ? null : counted.reduce((sum, event) => sum + (event.count ?? 0), 0);
};

/**
 * Zusammenfassung aller Gruppen eines Arbeitsbereichs. Eine aufgeteilte Gruppe ohne eigene
 * Lebenslauf-Ereignisse übernimmt den Status ihrer Herkunftsgruppe.
 */
export function summarizeGroups(
  groups: readonly CultivationGroup[],
  events: readonly CultivationEvent[],
): Map<string, GroupSummary> {
  const active = events.filter((event) => event.deletedAt === null);
  const own = new Map<string, CultivationEvent[]>();
  const incoming = new Map<string, CultivationEvent[]>();
  for (const event of sortEvents(active)) {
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
    result.set(group.id, {
      status: statusOf(group.id),
      count:
        base === null && added === null ? null : Math.max(0, (base ?? 0) + (added ?? 0) - removed),
      approximate: counted.some((event) => event.approximate),
      sown,
      germinated,
      startedOn: list[0]?.occurredOn ?? null,
      last: list.at(-1) ?? null,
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
