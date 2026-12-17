import { z } from 'zod';
import { idSchema, timestampSchema } from '../data/model';
import { gardenDateSchema, plantRefSchema } from '../inventory/model';

// Anbau (0.3 Schritt 2, F03, Vorschläge C5–C8). Eine Anbaugruppe ist eine Menge gleicher Pflanzen
// mit gemeinsamem Lebenslauf; was mit ihr geschieht, steht in Ereignissen. Anzahl und Status
// werden nie gespeichert, sondern aus den Ereignissen berechnet (additiv, abgleichsicher).
// Keine Zod-Refinements auf Objektebene (der Abgleich leitet Teilschemas ab).

const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable();

export const cultivationGroupSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  /** Pflanze der Bibliothek; ohne Verweis zählt die eigene Bezeichnung. */
  plantRef: plantRefSchema.nullable(),
  label: optionalText(200),
  /** Aktuelle Fläche (Auspflanzen setzt sie mit); null = ohne Fläche. */
  areaId: idSchema.nullable(),
  /** Charge, aus der gesät wurde (Herkunft, tatsächliche Keimquote). */
  originLotId: idSchema.nullable(),
  /** Herkunftsgruppe nach dem Aufteilen (C8). */
  parentGroupId: idSchema.nullable(),
  note: optionalText(2000),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type CultivationGroup = z.infer<typeof cultivationGroupSchema>;

/** Ereignisarten (C6); Symbole aus assets/branding/icons, wo vorhanden. */
export const eventKinds = [
  'sow-indoor',
  'sow-direct',
  'germination',
  'prick-out',
  'plant-out',
  'water',
  'fertilize',
  'prune',
  'loss',
  'harvest',
  'seed-collect',
  'split',
  'close',
  'note',
] as const;
export type EventKind = (typeof eventKinds)[number];

export const sowKinds = ['sow-indoor', 'sow-direct'] as const satisfies readonly EventKind[];
/** Ereignisse, die man direkt an einer Gruppe erfasst (Aufteilen und Saatgut haben eigene Wege). */
export const simpleEventKinds = [
  'sow-indoor',
  'sow-direct',
  'germination',
  'prick-out',
  'plant-out',
  'water',
  'fertilize',
  'prune',
  'loss',
  'harvest',
  'close',
  'note',
] as const satisfies readonly EventKind[];
export type SimpleEventKind = (typeof simpleEventKinds)[number];

/** Einheiten einer Ernte; Kilogramm seit 0.5 (E2, Nutzlast-Schema 7). */
export const harvestUnits = ['piece', 'gram', 'kilogram', 'portion'] as const;
export type HarvestUnit = (typeof harvestUnits)[number];

/** Qualität einer Ernte (0.5 Schritt 2, E2). */
export const harvestQualities = ['good', 'medium', 'poor'] as const;
export type HarvestQuality = (typeof harvestQualities)[number];

/** Verwendung einer Ernte (E2); „Saatgut“ bietet „Saatgut gewinnen“ an. */
export const harvestUses = ['fresh', 'stored', 'processed', 'given', 'seed'] as const;
export type HarvestUse = (typeof harvestUses)[number];

export const eventIcons: Partial<Record<EventKind, string>> = {
  'sow-indoor': 'pre-grow',
  'sow-direct': 'direct-sow',
  'prick-out': 'prick-out',
  'plant-out': 'plant-out',
  water: 'water',
  fertilize: 'fertilize',
  prune: 'prune',
  harvest: 'harvest',
  'seed-collect': 'seed-collect',
};

/**
 * Ereignis an einer Gruppe. `count`: Aussaat = gesät, Keimung = gekeimt, Pikieren/Auspflanzen =
 * Pflanzen (Angabe), Verlust = verloren, Aufteilen = abgegeben. Bearbeitbar sind nur Datum und
 * Notiz; Mengen ändert man durch Löschen und neu Erfassen (Buchungen werden zurückgebucht).
 */
export const cultivationEventSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  groupId: idSchema,
  kind: z.enum(eventKinds),
  occurredOn: gardenDateSchema,
  count: z.number().int().min(0).max(1_000_000).nullable(),
  approximate: z.boolean(),
  /** Ernte: Menge und Einheit. */
  amount: z.number().positive().max(1e7).nullable(),
  unit: z.enum(harvestUnits).nullable(),
  /** Pikieren/Auspflanzen: Zielfläche. */
  areaId: idSchema.nullable(),
  /** Aussaat: Charge, aus der gebucht wurde; Saatgut gewonnen: angelegte Charge. */
  lotId: idSchema.nullable(),
  /** Aufteilen: neue Gruppe. */
  targetGroupId: idSchema.nullable(),
  /**
   * Einzelpflanzen, für die das Ereignis gilt (0.4 Schritt 3, E2); fehlt/null = ganze Gruppe.
   * Optional ohne Standardwert (Nutzlast-Schema 5, SEEDLY-SYNC).
   */
  plantIds: z.array(idSchema).min(1).max(100).nullable().optional(),
  /** Ernte: Qualität und Verwendung (0.5 Schritt 2, E2); optional ohne Standardwert. */
  quality: z.enum(harvestQualities).nullable().optional(),
  use: z.enum(harvestUses).nullable().optional(),
  note: optionalText(2000),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type CultivationEvent = z.infer<typeof cultivationEventSchema>;

/** Höchstens so viele Einzelpflanzen je Gruppe (E2). */
export const maxPlantsPerGroup = 100;

/** Ereignisse, die man für einzelne Pflanzen erfassen kann (Aussaat und Keimung nur je Gruppe). */
export const plantEventKinds = [
  'prick-out',
  'plant-out',
  'water',
  'fertilize',
  'prune',
  'loss',
  'harvest',
  'close',
  'note',
] as const satisfies readonly SimpleEventKind[];
export type PlantEventKind = (typeof plantEventKinds)[number];

export function isPlantEventKind(kind: EventKind): kind is PlantEventKind {
  return (plantEventKinds as readonly EventKind[]).includes(kind);
}

/**
 * Einzelpflanze (0.4 Schritt 3, E2): gehört zu einer Anbaugruppe, nummeriert, optional mit Namen
 * und eigener Fläche. Der Status (lebt, verloren, abgeschlossen) wird wie bei der Gruppe nicht
 * gespeichert, sondern aus Ereignissen mit Pflanzenbezug berechnet. Aufteilen verschiebt die
 * Pflanze in die neue Gruppe (`groupId`); Nummer und ID bleiben.
 */
export const individualPlantSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  groupId: idSchema,
  number: z.number().int().min(1).max(1_000_000),
  name: optionalText(200),
  /** Eigene Fläche; null = Fläche der Gruppe. */
  areaId: idSchema.nullable(),
  note: optionalText(2000),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type IndividualPlant = z.infer<typeof individualPlantSchema>;

/** Gilt das Ereignis für die ganze Gruppe (nicht nur für einzelne Pflanzen)? */
export function isGroupEvent(event: Pick<CultivationEvent, 'plantIds'>): boolean {
  return !event.plantIds || event.plantIds.length === 0;
}
