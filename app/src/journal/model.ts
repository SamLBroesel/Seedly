import { z } from 'zod';
import { idSchema, timestampSchema } from '../data/model';
import { gardenDateSchema } from '../inventory/model';

// Tagebuch (0.5 Schritt 1, E1): eigene Einträge mit Datum, Text und Fotos, optional bezogen auf
// eine Fläche, Anbaugruppe, Einzelpflanze oder Charge. Die Ereignisse des Anbaus werden nicht
// kopiert; die Zeitleiste führt beides beim Anzeigen zusammen. Keine Zod-Refinements auf
// Objektebene (der Abgleich leitet Teilschemas ab).

export const journalSubjectKinds = ['area', 'group', 'plant', 'lot'] as const;
export type JournalSubjectKind = (typeof journalSubjectKinds)[number];

/**
 * Bezug als ein Feld: Art und ID ändern sich nur gemeinsam, auch wenn zwei Geräte gleichzeitig
 * einen anderen Bezug wählen (feldweises Zusammenführen ergäbe sonst ein unpassendes Paar).
 */
export const journalSubjectSchema = z.object({
  kind: z.enum(journalSubjectKinds),
  id: idSchema,
});
export type JournalSubject = z.infer<typeof journalSubjectSchema>;

export const maxJournalText = 10_000;

/**
 * Feste Messgrößen (0.5 Schritt 2, E3) mit ihrer Einheit; daneben eigene Größen mit Name und
 * Einheit. Sensoren (0.7) sollen dieselbe Struktur füllen.
 */
export const measureQuantities = [
  'height',
  'soil-temperature',
  'air-temperature',
  'soil-ph',
  'soil-moisture',
  'precipitation',
  'fruit-weight',
] as const;
export type MeasureQuantity = (typeof measureQuantities)[number];

/** Einheit der festen Größen (leer: ohne Einheit, z. B. pH). */
export const measureUnits: Record<MeasureQuantity, string> = {
  height: 'cm',
  'soil-temperature': '°C',
  'air-temperature': '°C',
  'soil-ph': '',
  'soil-moisture': '%',
  precipitation: 'mm',
  'fruit-weight': 'g',
};

/** Höchstens so viele Messwerte je Eintrag. */
export const maxMeasurements = 20;

/**
 * Ein Messwert: feste Größe (`quantity`) oder eigene Größe (`quantity` null, `name` und
 * optional `unit`). Dass eine eigene Größe einen Namen hat, prüfen die Schreibaktionen.
 */
export const measurementSchema = z.object({
  quantity: z.enum(measureQuantities).nullable(),
  name: z.string().trim().min(1).max(100).nullable(),
  unit: z.string().trim().min(1).max(20).nullable(),
  value: z.number().min(-1_000_000).max(1_000_000),
});
export type Measurement = z.infer<typeof measurementSchema>;

export const journalEntrySchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  occurredOn: gardenDateSchema,
  /** Leer erlaubt, wenn der Eintrag nur aus Fotos besteht. */
  text: z.string().trim().min(1).max(maxJournalText).nullable(),
  /** null = Eintrag für den ganzen Garten. Gelöschte Bezüge bleiben stehen (Anzeige „gelöscht“). */
  subject: journalSubjectSchema.nullable(),
  /** Messwerte (0.5 Schritt 2, E3); optional ohne Standardwert (Nutzlast-Schema 7). */
  measurements: z.array(measurementSchema).max(maxMeasurements).optional(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type JournalEntry = z.infer<typeof journalEntrySchema>;

/** Die Messwerte eines Eintrags sind ein Feld: zwei Geräte ändern die Liste nur als Ganzes. */
export const journalConflictFields = ['occurredOn', 'text', 'subject', 'measurements'] as const;

/** Schlüssel einer Messreihe: feste Größe oder eigene Größe mit Einheit (Groß/klein egal). */
export function seriesKey(measurement: Measurement): string {
  return (
    measurement.quantity ??
    `custom:${(measurement.name ?? '').toLocaleLowerCase()}|${measurement.unit ?? ''}`
  );
}

/** Einheit eines Messwerts (fest oder eigene); leer ohne Einheit. */
export function unitOf(measurement: Measurement): string {
  return measurement.quantity ? measureUnits[measurement.quantity] : (measurement.unit ?? '');
}

/** Bezug als Text für Adressen und Auswahlfelder: `<art>:<id>`. */
export function subjectKey(subject: JournalSubject): string {
  return `${subject.kind}:${subject.id}`;
}

export function parseSubjectKey(text: string | null | undefined): JournalSubject | null {
  if (!text) return null;
  const [kind, id] = text.split(':');
  const parsed = journalSubjectSchema.safeParse({ kind, id });
  return parsed.success ? parsed.data : null;
}
