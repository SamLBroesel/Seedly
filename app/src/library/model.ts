import { z } from 'zod';
import { idSchema, nameSchema, timestampSchema } from '../data/model';

// Pflanzenbibliothek (0.2 Schritt 1, F01, B5/B6). Systemdaten liegen unverändert im Build
// (system.ts); im Arbeitsbereich gibt es eigene Arten/Sorten und Überschreibungen je Feld.
// Jedes Feld ist nullable: null heißt „nicht angegeben“ bzw. bei Überschreibung und Sorte „erben“.

export const lifespans = ['annual', 'biennial', 'perennial'] as const;
export const lightLevels = ['sun', 'partial', 'shade'] as const;
export const hardinessLevels = ['tender', 'half-hardy', 'hardy'] as const;

/** Mitgelieferte Kategorien; eigene Kategorien sind Entitäten (`plantCategory`). */
export const systemCategories = [
  'vegetable',
  'herb',
  'flower',
  'fruit',
  'legume',
  'salad',
  'root',
  'brassica',
  'allium',
  'cucurbit',
  'nightshade',
  'green-manure',
] as const;
export type SystemCategory = (typeof systemCategories)[number];

const text = z.string().trim().min(1).max(200);
const month = z.number().int().min(1).max(12);
const months = z
  .array(month)
  .max(12)
  .transform((list) => [...new Set(list)].sort((a, b) => a - b));
const range = (max: number) =>
  z
    .object({ min: z.number().min(0).max(max), max: z.number().min(0).max(max) })
    .refine((value) => value.min <= value.max, 'min ≤ max');

/** Fachliche Felder einer Pflanze (alle optional). Reihenfolge = Anzeige. */
export const plantFieldShapes = {
  name: text,
  synonyms: z.array(text).max(30),
  botanicalName: text,
  family: text,
  categories: z.array(z.string().min(1).max(60)).max(20),
  lifespan: z.enum(lifespans),
  sowIndoors: months,
  sowOutdoors: months,
  plantOut: months,
  harvest: months,
  germinationTempC: range(45),
  germinationDays: range(365),
  /** Ablaufwerte (0.4, E3): Pikieren nach der Keimung, Auspflanzen nach dem Pikieren, erste Ernte
   * nach dem Auspflanzen bzw. nach der Keimung bei Direktsaat – jeweils in Tagen. */
  prickOutDays: z.number().int().min(0).max(120),
  plantOutDays: z.number().int().min(0).max(365),
  harvestDays: z.number().int().min(0).max(730),
  sowingDepthCm: z.number().min(0).max(50),
  spacingCm: z.object({
    row: z.number().min(0).max(1000).nullable(),
    plant: z.number().min(0).max(1000).nullable(),
  }),
  light: z.array(z.enum(lightLevels)).max(3),
  hardiness: z.enum(hardinessLevels),
  seedViabilityYears: z.number().int().min(0).max(50),
  note: z.string().trim().min(1).max(2000),
} as const;

export type PlantFieldName = keyof typeof plantFieldShapes;
export const plantFieldNames = Object.keys(plantFieldShapes) as PlantFieldName[];
export type PlantFieldValues = {
  [K in PlantFieldName]: z.output<(typeof plantFieldShapes)[K]> | null;
};

/**
 * Felder, die nach 0.2 hinzukamen (Nutzlast-Schema 3). In gespeicherten eigenen Pflanzen dürfen
 * sie fehlen (= null). Bewusst ohne `.default(null)`: Der Abgleich leitet aus dem Schema ein
 * Teilschema für Änderungen ab, und Zod setzt Standardwerte auch dort ein – eine Änderung des
 * Namens würde sonst die Ablaufwerte des anderen Geräts mit null überschreiben.
 */
export const laterPlantFields = ['prickOutDays', 'plantOutDays', 'harvestDays'] as const;
type LaterPlantField = (typeof laterPlantFields)[number];
type EarlyPlantField = Exclude<PlantFieldName, LaterPlantField>;

const nullableFields = Object.fromEntries(
  plantFieldNames.map((name) => [
    name,
    (laterPlantFields as readonly string[]).includes(name)
      ? plantFieldShapes[name].nullable().optional()
      : plantFieldShapes[name].nullable(),
  ]),
) as { [K in EarlyPlantField]: z.ZodNullable<(typeof plantFieldShapes)[K]> } & {
  [K in LaterPlantField]: z.ZodOptional<z.ZodNullable<(typeof plantFieldShapes)[K]>>;
};

const optionalFields = Object.fromEntries(
  plantFieldNames.map((name) => [name, plantFieldShapes[name].nullable().optional()]),
) as { [K in PlantFieldName]: z.ZodOptional<z.ZodNullable<(typeof plantFieldShapes)[K]>> };

/** Verweis auf einen Eintrag der Systembibliothek. */
export const systemRefPrefix = 'system:';
export const systemKeySchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(80);
const parentSchema = z.union([
  idSchema,
  z
    .string()
    .regex(/^system:[a-z0-9-]+$/)
    .max(87),
]);

/**
 * Eigene Art oder Sorte im Arbeitsbereich. Eine Sorte erbt jedes leere Feld von ihrer Art
 * (Systemeintrag oder eigene Art). Name ist Pflicht und eine Art hat keinen `parent`; beides
 * prüft der Schreibpfad (actions.ts). Keine Zod-Refinements: Der Abgleich leitet aus dem Schema
 * ein Teilschema für Änderungen ab (`partial`), das mit Refinements nicht möglich ist.
 */
export const plantSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  kind: z.enum(['species', 'variety']),
  parent: parentSchema.nullable(),
  ...nullableFields,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type Plant = z.infer<typeof plantSchema>;

/**
 * Eigene Angaben zu einem Systemeintrag, Feld für Feld (fehlt oder null = Bibliothekswert). Eine
 * Überschreibung je Systemeintrag und Arbeitsbereich; die ID wird daraus abgeleitet, damit zwei
 * Geräte dieselbe Entität anlegen und der Abgleich Feld für Feld zusammenführt. Die Felder sind
 * deshalb optional: Eine Anlage enthält nur gesetzte Felder und überschreibt beim Zusammenführen
 * keine Angaben des anderen Geräts mit leeren Werten.
 */
export const plantOverrideSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  systemKey: systemKeySchema,
  ...optionalFields,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type PlantOverride = z.infer<typeof plantOverrideSchema>;

export const plantCategorySchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: nameSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type PlantCategory = z.infer<typeof plantCategorySchema>;

export function emptyPlantFields(): PlantFieldValues {
  return Object.fromEntries(plantFieldNames.map((name) => [name, null])) as PlantFieldValues;
}
