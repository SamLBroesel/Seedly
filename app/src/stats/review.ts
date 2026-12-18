import type { JournalEntry } from '../journal/model';
import type { Attachment } from '../photos/model';
import type { PlanRow, SeasonStats, YieldRow } from './season';

// Saisonrückblick (0.5 Schritt 4, E4): Auswahl von Bestem und Schwächstem sowie von Fotos und
// Notizen einer Saison. Rein funktional aus der Statistik (season.ts) und dem Tagebuch.
// Gewichte verschiedener Pflanzen werden nicht gegeneinander „bewertet“; „Bestes“ heißt: größte
// Erntemengen, höchste Keimquote, erreichte Planziele; „Schwächstes“: niedrigste Keimquote, die
// meisten Verluste, verfehlte oder nicht begonnene Planziele.

/** Keimquoten erst ab so vielen gesäten Samen vergleichen (kleine Stichproben streuen stark). */
export const minSownForComparison = 5;
/** Höchstens so viele Pflanzen mit dem größten Ertrag. */
export const topYieldCount = 3;
export const reviewPhotoCount = 6;
export const reviewNoteCount = 6;

export interface GerminationPick {
  name: string;
  rate: number;
  sown: number;
}

export interface Highlights {
  /** Größte Erträge nach Gewicht (nur Pflanzen mit Gewicht). */
  topYield: YieldRow[];
  bestGermination: GerminationPick | null;
  /** Nur, wenn mindestens zwei Pflanzen vergleichbar sind. */
  weakGermination: GerminationPick | null;
  mostLosses: { name: string; lost: number } | null;
  /** Gestartete Planeinträge mit erreichtem Ziel. */
  targetsReached: PlanRow[];
  /** Gestartet, aber unter dem Ziel. */
  targetsMissed: PlanRow[];
  /** Geplant, nie gestartet (nicht verworfen). */
  notStarted: PlanRow[];
}

export function highlights(stats: SeasonStats): Highlights {
  const comparable = stats.germinationByPlant
    .filter((row) => row.sown >= minSownForComparison)
    .map((row) => ({ name: row.name, rate: row.rate, sown: row.sown }));
  const byRate = [...comparable].sort((a, b) => b.rate - a.rate || b.sown - a.sown);
  const best = byRate[0] ?? null;
  const weak = byRate.length >= 2 ? (byRate.at(-1) ?? null) : null;
  const started = stats.plan.rows.filter((row) => row.status === 'started');
  const lost = stats.losses[0];
  return {
    topYield: stats.yieldByPlant.filter((row) => row.totals.weight).slice(0, topYieldCount),
    bestGermination: best,
    weakGermination: weak && best && weak.rate < best.rate ? weak : null,
    mostLosses: lost ? { name: lost.name, lost: lost.lost } : null,
    targetsReached: started.filter((row) => row.achieved !== null && row.achieved >= row.target),
    targetsMissed: started.filter((row) => row.achieved !== null && row.achieved < row.target),
    notStarted: stats.plan.rows.filter((row) => row.status === 'planned'),
  };
}

/**
 * Verteilt die Auswahl über die Saison: reihum je Monat (yyyy-mm) das früheste noch nicht
 * gewählte Element, bis `max` erreicht ist; Ergebnis nach Datum. So füllt ein Monat mit vielen
 * Einträgen den Rückblick nicht allein.
 */
export function spreadByMonth<T>(items: readonly T[], dateOf: (item: T) => string, max: number) {
  const sorted = [...items].sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
  const months = new Map<string, T[]>();
  for (const item of sorted) {
    const month = dateOf(item).slice(0, 7);
    const list = months.get(month);
    if (list) list.push(item);
    else months.set(month, [item]);
  }
  const queues = [...months.values()];
  const picked: T[] = [];
  for (
    let round = 0;
    picked.length < max && queues.some((queue) => queue.length > round);
    round++
  ) {
    for (const queue of queues) {
      const item = queue[round];
      if (item !== undefined && picked.length < max) picked.push(item);
    }
  }
  return picked.sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
}

const inSeason = (entry: JournalEntry, season: number) =>
  entry.deletedAt === null && Number(entry.occurredOn.slice(0, 4)) === season;

export interface ReviewPhoto {
  entry: JournalEntry;
  photo: Attachment;
}

/** Je Eintrag der Saison mit Fotos höchstens das erste Foto, über die Monate verteilt. */
export function reviewPhotos(
  entries: readonly JournalEntry[],
  photosOf: ReadonlyMap<string, readonly Attachment[]>,
  season: number,
  max = reviewPhotoCount,
): ReviewPhoto[] {
  const candidates: ReviewPhoto[] = [];
  for (const entry of entries) {
    if (!inSeason(entry, season)) continue;
    const photo = (photosOf.get(entry.id) ?? []).find((item) => item.deletedAt === null);
    if (photo) candidates.push({ entry, photo });
  }
  return spreadByMonth(candidates, (item) => item.entry.occurredOn, max);
}

/** Einträge der Saison mit Text, über die Monate verteilt. */
export function reviewNotes(
  entries: readonly JournalEntry[],
  season: number,
  max = reviewNoteCount,
): JournalEntry[] {
  return spreadByMonth(
    entries.filter((entry) => inSeason(entry, season) && entry.text !== null),
    (entry) => entry.occurredOn,
    max,
  );
}

/** Text für den Rückblick kürzen (an einer Wortgrenze, mit …). */
export function shorten(text: string, max = 280): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()} …`;
}
