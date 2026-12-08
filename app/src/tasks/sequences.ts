import type { CultivationEvent, EventKind } from '../cultivation/model';
import type { PlantFieldValues } from '../library/model';
import type { TaskKind } from './model';

// Feste, mitgelieferte Abläufe (C2): Nach einem Ereignis schlägt der Ablauf genau die nächste
// Tätigkeit als Aufgabe vor. Termine kommen aus der Bibliothek (Keimdauer, Monate „Auspflanzen“
// und „Ernte“); ohne Angaben gelten die hier genannten Vorgaben. Kein Regeleditor (ab 0.4/0.7).

/** Werte der Pflanze, die die Abläufe brauchen (aus der aufgelösten Bibliothek). */
export type PlantTimes = Pick<PlantFieldValues, 'germinationDays' | 'plantOut' | 'harvest'>;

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

/**
 * Nächste Tätigkeit nach `event`, oder null. `groupEvents` sind die übrigen aktiven Ereignisse der
 * Gruppe: Gibt es schon ein späteres Lebenslauf-Ereignis (nachgetragene Erfassung), entsteht
 * keine Aufgabe.
 */
export function followUpOf(
  event: Pick<CultivationEvent, 'id' | 'kind' | 'occurredOn'>,
  groupEvents: readonly Pick<CultivationEvent, 'id' | 'kind' | 'occurredOn' | 'deletedAt'>[],
  times: PlantTimes | null,
): FollowUp | null {
  const others = groupEvents.filter((other) => other.id !== event.id && other.deletedAt === null);
  const later = others.some(
    (other) =>
      stageKinds.includes(other.kind) &&
      stageKinds.indexOf(other.kind) > stageKinds.indexOf(event.kind),
  );
  if (later || others.some((other) => other.kind === 'close')) return null;
  const date = event.occurredOn;
  switch (event.kind) {
    case 'sow-indoor':
    case 'sow-direct': {
      const days = times?.germinationDays ?? sequenceDefaults.germinationDays;
      return {
        kind: 'germination',
        earliest: null,
        due: addDays(date, days.min),
        latest: addDays(date, Math.max(days.max, days.min)),
      };
    }
    case 'germination': {
      const indoor = others.some((other) => other.kind === 'sow-indoor');
      if (indoor) {
        return {
          kind: 'prick-out',
          earliest: null,
          due: addDays(date, sequenceDefaults.prickOutDays.due),
          latest: addDays(date, sequenceDefaults.prickOutDays.latest),
        };
      }
      return harvestWindow(date, times);
    }
    case 'prick-out': {
      const window = monthWindow(
        times?.plantOut ?? null,
        addDays(date, sequenceDefaults.plantOutAfterDays),
      );
      return window
        ? { kind: 'plant-out', earliest: null, due: window.start, latest: window.end }
        : null;
    }
    case 'plant-out':
      return harvestWindow(date, times);
    default:
      return null;
  }
}

function harvestWindow(date: string, times: PlantTimes | null): FollowUp | null {
  const window = monthWindow(
    times?.harvest ?? null,
    addDays(date, sequenceDefaults.harvestAfterDays),
  );
  return window ? { kind: 'harvest', earliest: null, due: window.start, latest: window.end } : null;
}
