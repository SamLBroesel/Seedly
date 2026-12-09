import type { CultivationEvent, EventKind } from '../cultivation/model';
import type { PlantFieldValues } from '../library/model';
import type { TaskKind } from './model';

// Feste, mitgelieferte Abläufe (C2): Nach einem Ereignis schlägt der Ablauf genau die nächste
// Tätigkeit als Aufgabe vor. Termine kommen aus der Bibliothek (Keimdauer, Monate „Auspflanzen“
// und „Ernte“, ab 0.4 auch Pikier-, Auspflanz- und Erntedauer je Pflanze); ohne Angaben gelten die
// hier genannten Vorgaben. Eigene Regeln stehen in src/rules (0.4, E3).

/** Werte der Pflanze, die die Abläufe brauchen (aus der aufgelösten Bibliothek). */
export type PlantTimes = Pick<
  PlantFieldValues,
  'germinationDays' | 'plantOut' | 'harvest' | 'prickOutDays' | 'plantOutDays' | 'harvestDays'
>;

export interface FollowUp {
  kind: TaskKind;
  earliest: string | null;
  due: string;
  latest: string | null;
}

/** Vorgaben ohne Bibliothekswerte (Vorschlag, in DECISIONS dokumentiert). */
export const sequenceDefaults = {
  /** Keimkontrolle: ab Tag 7, spätestens Tag 21 nach der Aussaat. */
  germinationDays: { min: 7, max: 21 },
  /** Pikieren: 14 Tage nach der Keimung, spätestens nach 28 Tagen. */
  prickOutDays: { due: 14, latest: 28 },
  /** Auspflanzen frühestens 21 Tage nach dem Pikieren (Abhärten). */
  plantOutAfterDays: 21,
  /** Ernte frühestens 30 Tage nach dem Auspflanzen bzw. der Keimung bei Direktsaat. */
  harvestAfterDays: 30,
} as const;

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const value = new Date(Date.UTC(year, month - 1, day + days));
  return value.toISOString().slice(0, 10);
}

function monthStart(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

function monthEnd(year: number, month: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

/**
 * Nächstes Fenster aus Monatsangaben ab `from` (einschließlich): vom ersten passenden Tag bis zum
 * Ende der zusammenhängenden Monate (auch über den Jahreswechsel). null ohne Monate.
 */
export function monthWindow(
  months: readonly number[] | null,
  from: string,
): { start: string; end: string } | null {
  if (!months || months.length === 0) return null;
  const set = new Set(months);
  let year = Number(from.slice(0, 4));
  let month = Number(from.slice(5, 7));
  for (let step = 0; step < 12; step += 1) {
    if (set.has(month)) {
      const start = step === 0 ? from : monthStart(year, month);
      let endYear = year;
      let endMonth = month;
      for (let more = 0; more < 11; more += 1) {
        const nextMonth = (endMonth % 12) + 1;
        if (!set.has(nextMonth) || (nextMonth === month && more > 0)) break;
        endYear = nextMonth === 1 ? endYear + 1 : endYear;
        endMonth = nextMonth;
      }
      return { start, end: monthEnd(endYear, endMonth) };
    }
    month = (month % 12) + 1;
    if (month === 1) year += 1;
  }
  return null;
}

const stageKinds: readonly EventKind[] = [
  'sow-indoor',
  'sow-direct',
  'germination',
  'prick-out',
  'plant-out',
  'harvest',
];

/** Schritte der festen Abläufe; jeder lässt sich je Arbeitsbereich abschalten (0.4, E3). */
export const sequenceSteps = ['germination', 'prick-out', 'plant-out', 'harvest'] as const;
export type SequenceStep = (typeof sequenceSteps)[number];

/**
 * Nächste Tätigkeit nach `event`, oder null. `groupEvents` sind die übrigen aktiven Ereignisse der
 * Gruppe: Gibt es schon ein späteres Lebenslauf-Ereignis (nachgetragene Erfassung), entsteht
 * keine Aufgabe. Abgeschaltete Schritte (`disabled`) werden übersprungen: Der nächste Schritt
 * rechnet dann vom erwarteten Termin des übersprungenen aus (z. B. ohne Pikieren: Auspflanzen ab
 * Keimung + Pikier- + Auspflanzdauer).
 */
export function followUpOf(
  event: Pick<CultivationEvent, 'id' | 'kind' | 'occurredOn'>,
  groupEvents: readonly Pick<CultivationEvent, 'id' | 'kind' | 'occurredOn' | 'deletedAt'>[],
  times: PlantTimes | null,
  disabled: readonly SequenceStep[] = [],
): FollowUp | null {
  const others = groupEvents.filter((other) => other.id !== event.id && other.deletedAt === null);
  const later = others.some(
    (other) =>
      stageKinds.includes(other.kind) &&
      stageKinds.indexOf(other.kind) > stageKinds.indexOf(event.kind),
  );
  if (later || others.some((other) => other.kind === 'close')) return null;
  const indoor = event.kind === 'sow-indoor' || others.some((other) => other.kind === 'sow-indoor');

  let step: SequenceStep | null = nextStep(event.kind, indoor);
  let base = event.occurredOn;
  while (step) {
    const candidate = stepAfter(step, base, times);
    if (!candidate) return null;
    if (!disabled.includes(step)) return candidate;
    base = candidate.due;
    step = nextStep(step, indoor);
  }
  return null;
}

function nextStep(kind: EventKind | SequenceStep, indoor: boolean): SequenceStep | null {
  switch (kind) {
    case 'sow-indoor':
    case 'sow-direct':
      return 'germination';
    case 'germination':
      return indoor ? 'prick-out' : 'harvest';
    case 'prick-out':
      return 'plant-out';
    case 'plant-out':
      return 'harvest';
    default:
      return null;
  }
}

/** Termin eines Schritts, gerechnet ab dem Datum des vorigen (Ereignis oder erwarteter Termin). */
function stepAfter(step: SequenceStep, date: string, times: PlantTimes | null): FollowUp | null {
  switch (step) {
    case 'germination': {
      const days = times?.germinationDays ?? sequenceDefaults.germinationDays;
      return {
        kind: 'germination',
        earliest: null,
        due: addDays(date, days.min),
        latest: addDays(date, Math.max(days.max, days.min)),
      };
    }
    case 'prick-out': {
      const due = times?.prickOutDays ?? sequenceDefaults.prickOutDays.due;
      const slack = sequenceDefaults.prickOutDays.latest - sequenceDefaults.prickOutDays.due;
      return {
        kind: 'prick-out',
        earliest: null,
        due: addDays(date, due),
        latest: addDays(date, due + slack),
      };
    }
    case 'plant-out':
      return datedWindow(
        'plant-out',
        date,
        times?.plantOutDays ?? null,
        sequenceDefaults.plantOutAfterDays,
        times?.plantOut ?? null,
      );
    case 'harvest':
      return datedWindow(
        'harvest',
        date,
        times?.harvestDays ?? null,
        sequenceDefaults.harvestAfterDays,
        times?.harvest ?? null,
      );
  }
}

/**
 * Auspflanzen und Ernte: frühestens nach `days` (Pflanzenwert, sonst Vorgabe) im nächsten Fenster
 * der Monatsangabe. Ohne Monate nur mit eigenem Pflanzenwert (Termin ohne Fenster), sonst keine
 * Aufgabe – eine Vorgabe allein ist für diese Schritte zu ungenau.
 */
function datedWindow(
  kind: 'plant-out' | 'harvest',
  date: string,
  days: number | null,
  fallbackDays: number,
  months: readonly number[] | null,
): FollowUp | null {
  const from = addDays(date, days ?? fallbackDays);
  const window = monthWindow(months, from);
  if (window) return { kind, earliest: null, due: window.start, latest: window.end };
  return days !== null ? { kind, earliest: null, due: from, latest: null } : null;
}
