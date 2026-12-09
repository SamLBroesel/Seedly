import { z } from 'zod';
import { idSchema, timestampSchema } from '../data/model';
import { gardenDateSchema, plantRefSchema } from '../inventory/model';

// Anbauplanung (0.4 Schritt 2, E1/E6/E7). Ein Planeintrag sagt, was man in einer Saison anbauen
// will: Pflanze, wie viele Pflanzen am Ende, wie (Vorkultur, Direktsaat, Jungpflanzen setzen),
// wann und wo. Daraus rechnet Seedly den Saatgutbedarf (need.ts) und legt eine Aufgabe an;
// Erledigen startet die Anbaugruppe. Keine Zod-Refinements (Teilschema im Abgleich).

export const planMethods = ['sow-indoor', 'sow-direct', 'plant-out'] as const;
export type PlanMethod = (typeof planMethods)[number];

export const planStatuses = ['planned', 'started', 'discarded'] as const;
export type PlanStatus = (typeof planStatuses)[number];

const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable();

export const planEntrySchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  /** Saison = Gartenjahr (E7). */
  season: z.number().int().min(2000).max(2100),
  plantRef: plantRefSchema,
  label: optionalText(200),
  /** Gewünschte Pflanzen am Ende (nach Keimung und Anwachsen). */
  targetCount: z.number().int().min(1).max(100_000),
  method: z.enum(planMethods),
  /** Geplanter Termin der Aussaat bzw. Pflanzung. */
  plannedOn: gardenDateSchema,
  areaId: idSchema.nullable(),
  /** Gewählte Charge (Keimquote und Bestand; Buchung beim Start). */
  lotId: idSchema.nullable(),
  /** Eigener Anwuchsfaktor in Prozent; null = Vorgabe je Verfahren (E6). */
  establishmentPercent: z.number().int().min(1).max(100).nullable(),
  /** Eigene Reserve in Prozent; null = Vorgabe 20 %. */
  reservePercent: z.number().int().min(0).max(300).nullable(),
  status: z.enum(planStatuses),
  /** Gestartete Anbaugruppe. */
  groupId: idSchema.nullable(),
  note: optionalText(2000),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type PlanEntry = z.infer<typeof planEntrySchema>;

export const planEntryConflictFields = [
  'plantRef',
  'label',
  'targetCount',
  'method',
  'plannedOn',
  'areaId',
  'lotId',
  'establishmentPercent',
  'reservePercent',
  'status',
  'note',
] as const;
