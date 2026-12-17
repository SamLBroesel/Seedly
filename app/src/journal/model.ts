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

export const journalEntrySchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  occurredOn: gardenDateSchema,
  /** Leer erlaubt, wenn der Eintrag nur aus Fotos besteht. */
  text: z.string().trim().min(1).max(maxJournalText).nullable(),
  /** null = Eintrag für den ganzen Garten. Gelöschte Bezüge bleiben stehen (Anzeige „gelöscht“). */
  subject: journalSubjectSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type JournalEntry = z.infer<typeof journalEntrySchema>;

export const journalConflictFields = ['occurredOn', 'text', 'subject'] as const;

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
