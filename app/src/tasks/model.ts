import { z } from 'zod';
import { eventKinds } from '../cultivation/model';
import { idSchema, timestampSchema } from '../data/model';
import { gardenDateSchema } from '../inventory/model';

// Aufgaben (0.3 Schritt 3, C9). Eine Aufgabe ist etwas, das man im Garten tun will; sie trägt
// einen Termin (empfohlen) mit optionalem Fenster (frühestens, spätestens). „Überfällig“ wird nie
// gespeichert, sondern berechnet. Abschluss einer Aufgabe mit Ereignisart legt das Ereignis an.
// Keine Zod-Refinements auf Objektebene (der Abgleich leitet Teilschemas ab).

/** Arten: alle Ereignisarten außer Aufteilen, dazu „sonstiges“. */
export const taskKinds = [
  ...eventKinds.filter((kind) => kind !== 'split' && kind !== 'seed-collect'),
  'other',
] as const;
export type TaskKind = (typeof taskKinds)[number];

export const taskStatuses = ['planned', 'done', 'skipped'] as const;
export type TaskStatus = (typeof taskStatuses)[number];

/** Herkunft: von Hand oder aus einem festen Ablauf (C2). Empfehlungen (C3) sind keine Aufgaben. */
export const taskOrigins = ['manual', 'sequence'] as const;
export type TaskOrigin = (typeof taskOrigins)[number];

const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable();

export const taskSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  /** Eigener Titel; ohne Titel zeigt die App Art und Gruppe. */
  title: optionalText(200),
  kind: z.enum(taskKinds as unknown as [TaskKind, ...TaskKind[]]),
  groupId: idSchema.nullable(),
  areaId: idSchema.nullable(),
  earliest: gardenDateSchema.nullable(),
  /** Empfohlener Termin; danach im Fenster bis `latest` (ohne: bis zum Termin) noch fristgerecht. */
  due: gardenDateSchema,
  latest: gardenDateSchema.nullable(),
  status: z.enum(taskStatuses),
  origin: z.enum(taskOrigins),
  /** Ereignis, aus dem ein Ablauf die Aufgabe angelegt hat. */
  sourceEventId: idSchema.nullable(),
  /** Ereignis, mit dem die Aufgabe erledigt wurde. */
  eventId: idSchema.nullable(),
  completedOn: gardenDateSchema.nullable(),
  note: optionalText(2000),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type Task = z.infer<typeof taskSchema>;
