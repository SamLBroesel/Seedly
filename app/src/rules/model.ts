import { z } from 'zod';
import { eventKinds } from '../cultivation/model';
import { idSchema, timestampSchema } from '../data/model';
import { taskKinds, type TaskKind } from '../tasks/model';

// Eigene Regeln (0.4 Schritt 1, E3/E8). Eine Regel ist reine Beschreibung (kein ausführbarer
// Code, SECURITY): Auslöser ist ein Ereignis an einer Anbaugruppe, Wirkung eine Aufgabe – einmal
// nach N Tagen oder wiederholt alle N Tage, bis ein Endereignis oder der Abschluss kommt.
// Regeln erzeugen nur Aufgaben, nie Ereignisse; so können sie sich nicht gegenseitig auslösen.
// Keine Zod-Refinements auf Objektebene (der Abgleich leitet Teilschemas ab); Zusammenhänge prüft
// der Schreibpfad (actions.ts).

/** Ereignisse, die eine Regel auslösen können (ohne Aufteilen, Saatgut, Notiz, Abschluss). */
export const ruleTriggers = [
  'sow-indoor',
  'sow-direct',
  'germination',
  'prick-out',
  'plant-out',
  'water',
  'fertilize',
  'prune',
  'harvest',
] as const satisfies readonly (typeof eventKinds)[number][];
export type RuleTrigger = (typeof ruleTriggers)[number];

/** Geltung: alle Gruppen, eine Pflanze (mit ihren Sorten) oder eine Kategorie. */
export const ruleScopes = ['all', 'plant', 'category'] as const;
export type RuleScope = (typeof ruleScopes)[number];

export const ruleModes = ['once', 'repeat'] as const;
export type RuleMode = (typeof ruleModes)[number];

const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable();

export const ruleSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  /** Eigener Name; ohne Namen beschreibt die App die Regel aus ihren Angaben. */
  name: optionalText(200),
  enabled: z.boolean(),
  trigger: z.enum(ruleTriggers),
  scope: z.enum(ruleScopes),
  /** Pflanze (`system:<key>` oder eigene ID) bzw. Kategorie (Systemschlüssel oder eigene ID). */
  scopeRef: z.string().min(1).max(100).nullable(),
  taskKind: z.enum(taskKinds as unknown as [TaskKind, ...TaskKind[]]),
  title: optionalText(200),
  mode: z.enum(ruleModes),
  /** Abstand zum Auslöser in Tagen (einmalig: Termin; wiederholt: erster Termin). */
  offsetDays: z.number().int().min(0).max(730),
  /** Einmalig: Fenster nach dem Termin in Tagen (spätestens); null = ohne Fenster. */
  windowDays: z.number().int().min(0).max(365).nullable(),
  /** Wiederholt: Abstand zwischen zwei Terminen in Tagen. */
  everyDays: z.number().int().min(1).max(365).nullable(),
  /** Wiederholt: endet mit diesem Ereignis (außerdem immer mit dem Abschluss der Gruppe). */
  untilKind: z.enum(eventKinds).nullable(),
  /** Zählt bei jeder Änderung hoch; erzeugte Aufgaben merken sich die Version (CALENDAR). */
  version: z.number().int().min(1),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type Rule = z.infer<typeof ruleSchema>;

/** Felder, die das Formular bearbeitet (alles außer Identität, Version und Zeitstempeln). */
export const ruleFieldNames = [
  'name',
  'enabled',
  'trigger',
  'scope',
  'scopeRef',
  'taskKind',
  'title',
  'mode',
  'offsetDays',
  'windowDays',
  'everyDays',
  'untilKind',
] as const;
