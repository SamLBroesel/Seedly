import type { ResolvedLibrary, ResolvedPlant } from '../library/resolve';
import type { Task } from './model';

// Kalenderlogik (0.3 Schritt 3): Fälligkeit wird berechnet, nie gespeichert; Empfehlungen (C3)
// sind Kalendereinträge aus den Monatsangaben der Bibliothek, keine Aufgaben.

export type Timing = 'overdue' | 'today' | 'upcoming';

/** Letzter fristgerechter Tag: Ende des Fensters, sonst der Termin. */
export function deadlineOf(task: Pick<Task, 'due' | 'latest'>): string {
  return task.latest ?? task.due;
}

/**
 * Überfällig: nach dem letzten fristgerechten Tag. Heute: Termin erreicht, Fenster noch offen.
 * Anstehend: Termin in der Zukunft.
 */
export function timingOf(task: Pick<Task, 'due' | 'latest'>, today: string): Timing {
  if (deadlineOf(task) < today) return 'overdue';
  if (task.due <= today) return 'today';
  return 'upcoming';
}

export interface Agenda<T extends Pick<Task, 'due' | 'latest' | 'id'>> {
  overdue: T[];
  today: T[];
  upcoming: T[];
}

/** Offene Aufgaben nach Fälligkeit; anstehend nur bis `horizonDays` Tage voraus. */
export function agendaOf<T extends Pick<Task, 'due' | 'latest' | 'id'>>(
  tasks: readonly T[],
  today: string,
  horizonEnd: string,
): Agenda<T> {
  const sorted = [...tasks].sort(
    (a, b) =>
      a.due.localeCompare(b.due) ||
      deadlineOf(a).localeCompare(deadlineOf(b)) ||
      a.id.localeCompare(b.id),
  );
  const agenda: Agenda<T> = { overdue: [], today: [], upcoming: [] };
  for (const task of sorted) {
    const timing = timingOf(task, today);
    if (timing === 'upcoming' && task.due > horizonEnd) continue;
    agenda[timing].push(task);
  }
  return agenda;
}

/** Aufgaben eines Monats (`YYYY-MM`) nach Tag ihres Termins. */
export function tasksByDay<T extends Pick<Task, 'due' | 'id'>>(
  tasks: readonly T[],
  month: string,
): Map<string, T[]> {
  const days = new Map<string, T[]>();
  for (const task of [...tasks].sort(
    (a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id),
  )) {
    if (!task.due.startsWith(`${month}-`)) continue;
    days.set(task.due, [...(days.get(task.due) ?? []), task]);
  }
  return days;
}

/** Monat verschieben (`YYYY-MM`). */
export function shiftMonth(month: string, delta: number): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1 + delta;
  const shiftedYear = year + Math.floor(index / 12);
  const shiftedMonth = ((index % 12) + 12) % 12;
  return `${shiftedYear}-${String(shiftedMonth + 1).padStart(2, '0')}`;
}

export const recommendationKinds = ['sow-indoor', 'sow-direct', 'plant-out'] as const;
export type RecommendationKind = (typeof recommendationKinds)[number];

export interface Recommendation {
  plant: ResolvedPlant;
  kinds: RecommendationKind[];
  /** Saatgut dieser Pflanze ist im Bestand. */
  inStock: boolean;
}

/** Charge, soweit für Empfehlungen nötig. */
export interface StockedLot {
  plantRef: string | null;
  /** Bestand null = Menge unbekannt (zählt als vorhanden). */
  quantity: number | null;
  deleted: boolean;
}

/** Pflanzen mit Bestand (aufgebraucht zählt nicht; Menge unbekannt zählt). */
export function plantsInStock(lots: readonly StockedLot[]): Set<string> {
  const refs = new Set<string>();
  for (const lot of lots) {
    if (lot.deleted || lot.plantRef === null) continue;
    if (lot.quantity !== null && lot.quantity <= 0) continue;
    refs.add(lot.plantRef);
  }
  return refs;
}

/**
 * Empfehlungen eines Monats (1–12) aus „Aussaat drinnen/draußen“ und „Auspflanzen“ (C3). Ohne
 * `all` nur Pflanzen mit Bestand (Sorten erben die Monate ihrer Art); sortiert nach Name.
 */
export function recommendationsFor(
  month: number,
  library: ResolvedLibrary,
  stocked: ReadonlySet<string>,
  all: boolean,
): Recommendation[] {
  const result: Recommendation[] = [];
  for (const plant of library.list) {
    const inStock = stocked.has(plant.ref);
    if (!all && !inStock) continue;
    const kinds: RecommendationKind[] = [];
    if (plant.values.sowIndoors?.includes(month)) kinds.push('sow-indoor');
    if (plant.values.sowOutdoors?.includes(month)) kinds.push('sow-direct');
    if (plant.values.plantOut?.includes(month)) kinds.push('plant-out');
    if (kinds.length > 0) result.push({ plant, kinds, inStock });
  }
  return result;
}
