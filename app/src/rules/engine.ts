import type { CultivationEvent } from '../cultivation/model';
import type { ResolvedLibrary } from '../library/resolve';
import { addDays } from '../tasks/sequences';
import type { TaskKind } from '../tasks/model';
import type { Rule } from './model';

// Auswertung eigener Regeln (0.4, E3/E8), rein funktional: Aus Regeln, den Ereignissen einer
// Gruppe und dem heutigen Gartendatum ergibt sich die Menge der Aufgaben, die es geben soll. Der
// Runner (runner.ts) legt davon an, was fehlt; der Testlauf zeigt dieselbe Menge ohne zu speichern.

/** Anstehende Wiederholungen werden bis so viele Tage voraus angelegt (wie der Kalender zeigt). */
export const ruleHorizonDays = 14;

/** Was eine Regel über die Pflanze einer Gruppe wissen muss. */
export interface PlantInfo {
  /** Verweis der Pflanze und ihrer Art (Sortenregeln erben von der Art, CALENDAR). */
  refs: readonly string[];
  /** Kategorien (aufgelöst, bei Sorten von der Art geerbt). */
  categories: readonly string[];
}

export function plantInfoOf(library: ResolvedLibrary, plantRef: string | null): PlantInfo | null {
  if (!plantRef) return null;
  const refs: string[] = [];
  let current = library.byRef.get(plantRef);
  if (!current) return { refs: [plantRef], categories: [] };
  const categories = current.values.categories ?? [];
  while (current && !refs.includes(current.ref)) {
    refs.push(current.ref);
    current = current.parentRef ? library.byRef.get(current.parentRef) : undefined;
  }
  return { refs, categories };
}

export function ruleApplies(rule: Rule, plant: PlantInfo | null): boolean {
  switch (rule.scope) {
    case 'all':
      return true;
    case 'plant':
      return plant !== null && rule.scopeRef !== null && plant.refs.includes(rule.scopeRef);
    case 'category':
      return plant !== null && rule.scopeRef !== null && plant.categories.includes(rule.scopeRef);
  }
}

/**
 * Fachliche Identität einer Regelaufgabe über Regelversionen hinweg: einmalig je Auslöser,
 * wiederholt je Gruppe und Termin. Gibt es schon eine (nicht gelöschte) Aufgabe mit derselben
 * Identität, legt der Runner keine weitere an – auch nicht nach einer Regeländerung.
 */
export function ruleTaskSignature(
  mode: Rule['mode'],
  task: { ruleId: string; groupId: string; sourceEventId: string; due: string },
): string {
  return mode === 'once'
    ? `${task.ruleId}:${task.sourceEventId}`
    : `${task.ruleId}:${task.groupId}:${task.due}`;
}

/** Eine Aufgabe, die es nach den Regeln geben soll. */
export interface DesiredTask {
  /**
   * Ausführungsschlüssel (E8) aus Regel, Regelversion, Gruppe und Auslöser bzw. Termin; daraus wird
   * die ID abgeleitet, auf allen Geräten gleich.
   */
  key: string;
  ruleId: string;
  ruleVersion: number;
  groupId: string;
  kind: TaskKind;
  title: string | null;
  due: string;
  latest: string | null;
  /** Auslösendes Ereignis (Löschen des Ereignisses entfernt offene Aufgaben daraus). */
  sourceEventId: string;
}

type EventLike = Pick<CultivationEvent, 'id' | 'kind' | 'occurredOn' | 'deletedAt'>;

const byDate = (a: EventLike, b: EventLike) =>
  a.occurredOn.localeCompare(b.occurredOn) || a.id.localeCompare(b.id);

/**
 * Aufgaben einer Regel für eine Gruppe. Abgeschlossene Gruppen bekommen nichts. Einmalig: je
 * Auslöser eine Aufgabe, sofern ihr Fenster nicht schon vorbei ist (auch für Ereignisse vor der
 * Regel: Eine neue Regel wirkt auf laufende Gruppen). Wiederholt: ab dem ersten Auslöser alle N
 * Tage bis zum Endereignis bzw. Abschluss, angelegt von heute bis zum Horizont (verpasste
 * Wiederholungen werden nicht nachträglich angelegt).
 */
export function desiredTasksOf(
  rule: Rule,
  groupId: string,
  events: readonly EventLike[],
  plant: PlantInfo | null,
  today: string,
): DesiredTask[] {
  if (!rule.enabled || rule.deletedAt !== null || !ruleApplies(rule, plant)) return [];
  const active = events.filter((event) => event.deletedAt === null).sort(byDate);
  if (active.some((event) => event.kind === 'close')) return [];
  const triggers = active.filter((event) => event.kind === rule.trigger);
  const base = {
    ruleId: rule.id,
    ruleVersion: rule.version,
    groupId,
    kind: rule.taskKind,
    title: rule.title,
  };
  if (rule.mode === 'once') {
    const result: DesiredTask[] = [];
    for (const trigger of triggers) {
      const due = addDays(trigger.occurredOn, rule.offsetDays);
      const latest = rule.windowDays === null ? null : addDays(due, rule.windowDays);
      if ((latest ?? due) < today) continue;
      result.push({
        ...base,
        key: `${rule.id}:v${rule.version}:${trigger.id}`,
        due,
        latest,
        sourceEventId: trigger.id,
      });
    }
    return result;
  }
  const anchor = triggers[0];
  if (!anchor || rule.everyDays === null) return [];
  const end = rule.untilKind
    ? active.find((event) => event.kind === rule.untilKind && event.occurredOn >= anchor.occurredOn)
    : undefined;
  const horizon = addDays(today, ruleHorizonDays);
  const result: DesiredTask[] = [];
  let due = addDays(anchor.occurredOn, rule.offsetDays);
  // Bis heute vorspulen (rechnerisch, ohne Schleife über Jahre).
  if (due < today) {
    const gap = daysBetween(due, today);
    due = addDays(due, Math.ceil(gap / rule.everyDays) * rule.everyDays);
  }
  while (due <= horizon) {
    if (end && due >= end.occurredOn) break;
    result.push({
      ...base,
      key: `${rule.id}:v${rule.version}:${groupId}:${due}`,
      due,
      latest: null,
      sourceEventId: anchor.id,
    });
    due = addDays(due, rule.everyDays);
  }
  return result;
}

export function daysBetween(from: string, to: string): number {
  const time = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8));
  return Math.round((time(to) - time(from)) / 86_400_000);
}

/** Endet eine Wiederholung mit einem Ereignis: Datum dieses Ereignisses (für das Aufräumen). */
export function repeatEndOf(rule: Rule, events: readonly EventLike[]): string | null {
  if (rule.mode !== 'repeat') return null;
  const active = events.filter((event) => event.deletedAt === null).sort(byDate);
  const anchor = active.find((event) => event.kind === rule.trigger);
  if (!anchor) return null;
  const end = active.find(
    (event) =>
      (event.kind === rule.untilKind || event.kind === 'close') &&
      event.occurredOn >= anchor.occurredOn,
  );
  return end?.occurredOn ?? null;
}
