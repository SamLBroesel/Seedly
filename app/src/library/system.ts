import { z } from 'zod';
import type { Locale } from '../i18n';
import {
  plantFieldShapes,
  systemCategories,
  systemKeySchema,
  laterPlantFields,
  type PlantFieldName,
  type PlantFieldValues,
} from './model';

// Systembibliothek (B1): kuratierte Startliste, mit der App ausgeliefert und versioniert. Sie wird
// nie verändert; eigene Angaben liegen als Überschreibung im Arbeitsbereich. Einträge werden über
// ihren `key` referenziert, der nach der Veröffentlichung nie geändert wird (ein entfernter Eintrag
// bleibt über eigene Bezüge sichtbar, siehe resolve.ts).

const localized = <T extends z.ZodType>(schema: T) => z.object({ de: schema, en: schema });

/** Sprachunabhängige Felder (Namen, Synonyme und Notiz sind je Sprache). */
type NeutralField = Exclude<PlantFieldName, 'name' | 'synonyms' | 'note'>;
const neutralShapes = Object.fromEntries(
  Object.entries(plantFieldShapes)
    .filter(([name]) => !['name', 'synonyms', 'note'].includes(name))
    .map(([name, shape]) => [
      name,
      // Später hinzugekommene Felder dürfen in einer Startliste fehlen (Standard null; hier
      // unbedenklich, die Startliste wird nie als Teiländerung abgeglichen).
      (laterPlantFields as readonly string[]).includes(name)
        ? (shape as z.ZodType).nullable().default(null)
        : shape.nullable(),
    ]),
) as { [K in NeutralField]: z.ZodNullable<(typeof plantFieldShapes)[K]> };

export const systemPlantSchema = z.object({
  key: systemKeySchema,
  names: localized(plantFieldShapes.name),
  synonyms: localized(plantFieldShapes.synonyms),
  note: localized(plantFieldShapes.note).nullable(),
  ...neutralShapes,
  categories: z.array(z.enum(systemCategories)).min(1),
});
export type SystemPlant = z.infer<typeof systemPlantSchema>;

export const systemLibrarySchema = z.object({
  /** Erhöht sich mit jeder inhaltlichen Änderung der Startliste. */
  version: z.string().min(1),
  source: localized(z.string().min(1)),
  plants: z.array(systemPlantSchema),
});
export type SystemLibrary = z.infer<typeof systemLibrarySchema>;

/** Feldwerte eines Systemeintrags in einer Sprache. */
export function systemFields(plant: SystemPlant, locale: Locale): PlantFieldValues {
  const { key: _key, names, synonyms, note, ...neutral } = plant;
  void _key;
  return {
    ...neutral,
    name: names[locale],
    synonyms: synonyms[locale],
    note: note ? note[locale] : null,
  };
}

/** Suchbegriffe eines Systemeintrags in allen Sprachen (Suche findet auch englische Namen). */
export function systemSearchTerms(plant: SystemPlant): string[] {
  return [
    plant.names.de,
    plant.names.en,
    ...plant.synonyms.de,
    ...plant.synonyms.en,
    plant.botanicalName ?? '',
  ].filter((term) => term !== '');
}

let loaded: Promise<SystemLibrary> | null = null;

/**
 * Lädt die Startliste (eigener Baustein, vom Service Worker vorgehalten, also offline verfügbar)
 * und prüft sie einmal mit dem Schema.
 */
export function loadSystemLibrary(): Promise<SystemLibrary> {
  loaded ??= import('./data').then(({ systemLibraryData }) =>
    systemLibrarySchema.parse(systemLibraryData),
  );
  return loaded;
}
