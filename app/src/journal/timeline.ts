import {
  isGroupEvent,
  type CultivationEvent,
  type CultivationGroup,
  type IndividualPlant,
} from '../cultivation/model';
import type { JournalEntry, JournalSubject } from './model';

// Zeitleiste des Tagebuchs (0.5, E1): eigene Einträge und Ereignisse des Anbaus, beim Anzeigen
// zusammengeführt (nichts wird kopiert). Neueste zuerst. Rein und ohne Datenbank, damit testbar.

export interface TimelineFilter {
  /** null = alles. */
  subject: JournalSubject | null;
  /** Gartendatum einschließlich; null = offen. */
  from: string | null;
  to: string | null;
}

export type TimelineItem =
  | { type: 'entry'; date: string; entry: JournalEntry }
  | { type: 'event'; date: string; event: CultivationEvent };

export interface TimelineData {
  entries: readonly JournalEntry[];
  events: readonly CultivationEvent[];
  /** Alle Gruppen einschließlich gelöschter. */
  groups: readonly CultivationGroup[];
  /** Alle Einzelpflanzen einschließlich gelöschter. */
  plants: readonly IndividualPlant[];
  /** Fläche und alle darunterliegenden (Garten → Beete). */
  areaWithChildren: (areaId: string) => Iterable<string>;
}

interface Matcher {
  entry(entry: JournalEntry): boolean;
  event(event: CultivationEvent): boolean;
}

/**
 * Was zu einem Bezug gehört:
 * - Fläche: Einträge der Fläche, der Flächen darunter, der Gruppen und Pflanzen dort; Ereignisse
 *   der Gruppen dort.
 * - Gruppe: Einträge der Gruppe und ihrer Pflanzen; alle Ereignisse der Gruppe.
 * - Pflanze: Einträge der Pflanze; ihre eigenen Ereignisse und die der ganzen Gruppe (wie auf der
 *   Seite der Pflanze).
 * - Charge: Einträge der Charge; Einträge und Ereignisse der daraus gesäten Gruppen.
 */
function matcherFor(subject: JournalSubject, data: TimelineData): Matcher {
  const areas = new Set<string>();
  const groups = new Set<string>();
  const plants = new Set<string>();
  const groupArea = new Map(data.groups.map((group) => [group.id, group.areaId]));
  const has = (entry: JournalEntry) => {
    const own = entry.subject;
    if (!own) return false;
    if (own.kind === 'area') return areas.has(own.id);
    if (own.kind === 'group') return groups.has(own.id);
    if (own.kind === 'plant') return plants.has(own.id);
    return own.kind === subject.kind && own.id === subject.id;
  };
  switch (subject.kind) {
    case 'area': {
      for (const id of data.areaWithChildren(subject.id)) areas.add(id);
      areas.add(subject.id);
      for (const group of data.groups) {
        if (group.areaId !== null && areas.has(group.areaId)) groups.add(group.id);
      }
      for (const plant of data.plants) {
        const area = plant.areaId ?? groupArea.get(plant.groupId) ?? null;
        if (area !== null && areas.has(area)) plants.add(plant.id);
      }
      return { entry: has, event: (event) => groups.has(event.groupId) };
    }
    case 'group': {
      groups.add(subject.id);
      for (const plant of data.plants) if (plant.groupId === subject.id) plants.add(plant.id);
      return { entry: has, event: (event) => groups.has(event.groupId) };
    }
    case 'plant': {
      plants.add(subject.id);
      const groupId = data.plants.find((plant) => plant.id === subject.id)?.groupId ?? null;
      return {
        entry: has,
        event: (event) =>
          (event.plantIds ?? []).includes(subject.id) ||
          (event.groupId === groupId && isGroupEvent(event) && event.kind !== 'split'),
      };
    }
    case 'lot': {
      for (const group of data.groups) if (group.originLotId === subject.id) groups.add(group.id);
      for (const plant of data.plants) if (groups.has(plant.groupId)) plants.add(plant.id);
      return { entry: has, event: (event) => groups.has(event.groupId) };
    }
  }
}

const everything: Matcher = { entry: () => true, event: () => true };

export function buildTimeline(data: TimelineData, filter: TimelineFilter): TimelineItem[] {
  const matcher = filter.subject ? matcherFor(filter.subject, data) : everything;
  const deletedGroups = new Set(
    data.groups.filter((group) => group.deletedAt !== null).map((group) => group.id),
  );
  const inRange = (date: string) =>
    (filter.from === null || date >= filter.from) && (filter.to === null || date <= filter.to);
  const items: (TimelineItem & { createdAt: number; id: string })[] = [];
  for (const entry of data.entries) {
    if (entry.deletedAt !== null || !inRange(entry.occurredOn) || !matcher.entry(entry)) continue;
    items.push({
      type: 'entry',
      date: entry.occurredOn,
      entry,
      createdAt: entry.createdAt,
      id: entry.id,
    });
  }
  for (const event of data.events) {
    if (event.deletedAt !== null || deletedGroups.has(event.groupId)) continue;
    if (!inRange(event.occurredOn) || !matcher.event(event)) continue;
    items.push({
      type: 'event',
      date: event.occurredOn,
      event,
      createdAt: event.createdAt,
      id: event.id,
    });
  }
  items.sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt || b.id.localeCompare(a.id),
  );
  return items;
}
