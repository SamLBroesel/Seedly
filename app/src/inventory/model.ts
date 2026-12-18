import { z } from 'zod';
import { idSchema, nameSchema, timestampSchema } from '../data/model';

// Bestand (0.2 Schritt 2, F02, B3): Lagerorte, Chargen, Bewegungen, Keimtests. Bestand wird nie
// gespeichert, sondern aus unveränderlichen Bewegungen berechnet (additiv, abgleichsicher).
// Keine Zod-Refinements auf Objektebene (der Abgleich leitet Teilschemas ab, siehe library).

export const materialTypes = [
  'seed',
  'bulb',
  'tuber',
  'rhizome',
  'cutting',
  'seedling',
  'plant',
  'other',
] as const;
export type MaterialType = (typeof materialTypes)[number];

/** Eine Einheit je Charge (B3); „unknown“ = Menge unbekannt, keine Rechnung. */
export const units = ['piece', 'gram', 'packet', 'portion', 'unknown'] as const;
export type Unit = (typeof units)[number];
/** Ganzzahlige Einheiten (Gramm darf Nachkommastellen haben). */
export const wholeUnits: readonly Unit[] = ['piece', 'packet', 'portion'];

/** Gartendatum ohne Uhrzeit und Zeitzone (DOMAIN: Datumswerte getrennt von Zeitpunkten). */
export const gardenDateSchema = z.iso.date();
const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable();
const year = z.number().int().min(1900).max(2200).nullable();
/** Verweis auf eine Pflanze der Bibliothek (`system:<key>` oder eigene ID). */
export const plantRefSchema = z.union([
  idSchema,
  z
    .string()
    .regex(/^system:[a-z0-9-]+$/)
    .max(87),
]);

export const storageLocationSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: nameSchema,
  parentId: idSchema.nullable(),
  note: optionalText(2000),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type StorageLocation = z.infer<typeof storageLocationSchema>;

export const lotSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  plantRef: plantRefSchema.nullable(),
  /** Eigene Bezeichnung (Pflicht, wenn keine Pflanze gewählt ist; prüft der Schreibpfad). */
  label: optionalText(200),
  materialType: z.enum(materialTypes),
  unit: z.enum(units),
  locationId: idSchema.nullable(),
  supplier: optionalText(200),
  productCode: optionalText(100),
  purchaseYear: year,
  harvestYear: year,
  bestBeforeYear: year,
  organic: z.boolean().nullable(),
  hybrid: z.boolean().nullable(),
  price: z.number().min(0).max(100000).nullable(),
  /**
   * Keimquote laut Hersteller in Prozent (0.5 Schritt 3, E9); optional ohne Standardwert
   * (Nutzlast-Schema 8, SEEDLY-SYNC).
   */
  manufacturerGermination: z.number().int().min(1).max(100).nullable().optional(),
  note: optionalText(2000),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type Lot = z.infer<typeof lotSchema>;

/** Bearbeitbare Felder einer Charge (Konfliktfelder im Abgleich). */
export const lotFieldNames = [
  'plantRef',
  'label',
  'materialType',
  'unit',
  'locationId',
  'supplier',
  'productCode',
  'purchaseYear',
  'harvestYear',
  'bestBeforeYear',
  'organic',
  'hybrid',
  'price',
  'manufacturerGermination',
  'note',
] as const satisfies readonly (keyof Lot)[];
export type LotFieldName = (typeof lotFieldNames)[number];
export type LotFields = Pick<Lot, LotFieldName>;

export const movementKinds = ['in', 'out', 'correction', 'relocate'] as const;
export type MovementKind = (typeof movementKinds)[number];

/**
 * Unveränderliche Bewegung. `amount`: Zugang/Entnahme positiv, Korrektur mit Vorzeichen
 * (Gegenbuchung), Umlagerung ohne Menge. `unit` hält die Einheit beim Buchen fest; Buchungen
 * in einer anderen Einheit als der Charge werden nicht mitgerechnet, sondern angezeigt.
 */
export const movementSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  lotId: idSchema,
  kind: z.enum(movementKinds),
  amount: z.number().min(-1e7).max(1e7).nullable(),
  unit: z.enum(units),
  approximate: z.boolean(),
  occurredOn: gardenDateSchema,
  fromLocationId: idSchema.nullable(),
  toLocationId: idSchema.nullable(),
  /** Korrekturbezug (DOMAIN): Gegenbuchung zu dieser Bewegung. */
  correctsId: idSchema.nullable(),
  /**
   * Ereignisbezug (0.3, DOMAIN): Buchung aus einer Aussaat. Operationen aus 0.2 kennen das Feld
   * nicht; beim Anwenden gilt null (Nutzlast-Schema 2).
   */
  eventId: idSchema.nullable().default(null),
  note: optionalText(500),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type Movement = z.infer<typeof movementSchema>;

export const germinationTestSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  lotId: idSchema,
  startedOn: gardenDateSchema,
  tested: z.number().int().min(1).max(100000),
  /** null, solange das Ergebnis aussteht. */
  germinated: z.number().int().min(0).max(100000).nullable(),
  days: z.number().int().min(0).max(365).nullable(),
  conditions: optionalText(500),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type GerminationTest = z.infer<typeof germinationTestSchema>;

/**
 * Mindestbestand (B8) für eine Charge oder für alle Chargen einer Pflanze in einer Einheit.
 * ID aus Arbeitsbereich, Ziel und Einheit abgeleitet, damit zwei Geräte dieselbe Regel
 * bearbeiten; `minimum: null` = keine Regel (kein Löschen, sonst nicht wieder setzbar).
 */
export const stockRuleSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  plantRef: plantRefSchema.nullable(),
  lotId: idSchema.nullable(),
  unit: z.enum(units),
  minimum: z.number().positive().max(1e7).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type StockRule = z.infer<typeof stockRuleSchema>;

/** Eintrag der Einkaufsliste (B8); erledigt = `doneAt` gesetzt. */
export const shoppingItemSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  title: nameSchema,
  plantRef: plantRefSchema.nullable(),
  quantity: optionalText(100),
  note: optionalText(500),
  doneAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type ShoppingItem = z.infer<typeof shoppingItemSchema>;
