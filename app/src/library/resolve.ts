import type { Locale } from '../i18n';
import {
  emptyPlantFields,
  plantFieldNames,
  systemRefPrefix,
  type Plant,
  type PlantFieldName,
  type PlantFieldValues,
  type PlantOverride,
} from './model';
import { systemFields, systemSearchTerms, type SystemLibrary, type SystemPlant } from './system';

// Zusammensetzen der Bibliothek (B6): Systemwert ← eigene Überschreibung; Sorte erbt jedes leere
// Feld von ihrer Art. Rein funktional, damit Regeln ohne Datenbank testbar sind.

/** Herkunft eines angezeigten Werts. */
export type FieldOrigin = 'system' | 'override' | 'own' | 'inherited';

export interface ResolvedPlant {
  /** `system:<key>` oder ID einer eigenen Pflanze; stabil für Verweise (Bestand ab Schritt 2). */
  ref: string;
  kind: 'species' | 'variety';
  source: 'system' | 'own';
  /** Art einer Sorte. */
  parentRef: string | null;
  values: PlantFieldValues;
  origins: Partial<Record<PlantFieldName, FieldOrigin>>;
  /** Eigene Pflanze gelöscht (bleibt für Verweise auflösbar). */
  deleted: boolean;
  /** Systemeintrag nicht mehr in der mitgelieferten Bibliothek, oder Art einer Sorte fehlt. */
  missing: boolean;
  /** Normalisierte Suchbegriffe (Namen in allen Sprachen, Synonyme, botanischer Name, Art). */
  search: string[];
}

/** Nicht vererbte Felder: Der Name einer Sorte ist ihr eigener. */
const notInherited: readonly PlantFieldName[] = ['name', 'synonyms'];

export function systemRef(key: string): string {
  return `${systemRefPrefix}${key}`;
}

export function systemKeyOf(ref: string): string | null {
  return ref.startsWith(systemRefPrefix) ? ref.slice(systemRefPrefix.length) : null;
}

/** Klein, ohne Akzente, ß → ss: „Möhre“ findet „mohre“, „Strauß“ findet „strauss“. */
export function normalizeSearch(text: string): string {
  return text
    .toLocaleLowerCase('de')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ß/g, 'ss')
    .trim();
}

export function matchesSearch(plant: ResolvedPlant, query: string): boolean {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  return words.every((word) => plant.search.some((term) => term.includes(word)));
}

export interface LibraryInput {
  system: SystemLibrary;
  overrides: readonly PlantOverride[];
  plants: readonly Plant[];
  locale: Locale;
}

export interface ResolvedLibrary {
  /** Alle auflösbaren Einträge nach Verweis, auch gelöschte eigene (für Verweise). */
  byRef: Map<string, ResolvedPlant>;
  /** Sichtbare Einträge (ohne gelöschte), nach Name sortiert. */
  list: ResolvedPlant[];
  varietiesOf(ref: string): ResolvedPlant[];
}

export function resolveLibrary(input: LibraryInput): ResolvedLibrary {
  const { system, overrides, plants, locale } = input;
  const byRef = new Map<string, ResolvedPlant>();
  const overrideByKey = new Map(overrides.map((override) => [override.systemKey, override]));

  for (const plant of system.plants) {
    byRef.set(systemRef(plant.key), fromSystem(plant, overrideByKey.get(plant.key), locale));
  }
  // Überschreibungen zu Einträgen, die eine neuere Bibliothek nicht mehr enthält: sichtbar halten.
  for (const override of overrides) {
    const ref = systemRef(override.systemKey);
    if (!byRef.has(ref)) byRef.set(ref, orphanOverride(override));
  }

  const own = new Map(plants.map((plant) => [plant.id, plant]));
  const resolving = new Set<string>();
  const resolveOwn = (plant: Plant): ResolvedPlant => {
    const known = byRef.get(plant.id);
    if (known) return known;
    resolving.add(plant.id);
    let parent: ResolvedPlant | null = null;
    if (plant.kind === 'variety' && plant.parent && !resolving.has(plant.parent)) {
      const parentPlant = own.get(plant.parent);
      parent = byRef.get(plant.parent) ?? (parentPlant ? resolveOwn(parentPlant) : null);
    }
    const resolved = fromOwn(plant, parent);
    resolving.delete(plant.id);
    byRef.set(plant.id, resolved);
    return resolved;
  };
  for (const plant of plants) resolveOwn(plant);

  const collator = new Intl.Collator(locale === 'de' ? 'de' : 'en', { sensitivity: 'base' });
  const list = [...byRef.values()]
    .filter((plant) => !plant.deleted)
    .sort(
      (a, b) =>
        collator.compare(a.values.name ?? '', b.values.name ?? '') || a.ref.localeCompare(b.ref),
    );
  return {
    byRef,
    list,
    varietiesOf: (ref) => list.filter((plant) => plant.parentRef === ref),
  };
}

function fromSystem(
  plant: SystemPlant,
  override: PlantOverride | undefined,
  locale: Locale,
): ResolvedPlant {
  const base = systemFields(plant, locale);
  const values = emptyPlantFields();
  const origins: ResolvedPlant['origins'] = {};
  for (const field of plantFieldNames) {
    const own = override?.[field];
    if (own !== undefined && own !== null) {
      set(values, field, own);
      origins[field] = 'override';
    } else if (base[field] !== null) {
      set(values, field, base[field]);
      origins[field] = 'system';
    }
  }
  return {
    ref: systemRef(plant.key),
    kind: 'species',
    source: 'system',
    parentRef: null,
    values,
    origins,
    deleted: false,
    missing: false,
    search: [...systemSearchTerms(plant), ...termsOf(values)].map(normalizeSearch),
  };
}

function orphanOverride(override: PlantOverride): ResolvedPlant {
  const values = emptyPlantFields();
  const origins: ResolvedPlant['origins'] = {};
  for (const field of plantFieldNames) {
    const own = override[field];
    if (own !== undefined && own !== null) {
      set(values, field, own);
      origins[field] = 'override';
    }
  }
  values.name ??= override.systemKey;
  return {
    ref: systemRef(override.systemKey),
    kind: 'species',
    source: 'system',
    parentRef: null,
    values,
    origins,
    deleted: false,
    missing: true,
    search: termsOf(values).map(normalizeSearch),
  };
}

function fromOwn(plant: Plant, parent: ResolvedPlant | null): ResolvedPlant {
  const values = emptyPlantFields();
  const origins: ResolvedPlant['origins'] = {};
  for (const field of plantFieldNames) {
    const own = plant[field];
    if (own !== null && own !== undefined) {
      set(values, field, own);
      origins[field] = 'own';
    } else if (parent && !notInherited.includes(field) && parent.values[field] !== null) {
      set(values, field, parent.values[field]);
      origins[field] = 'inherited';
    }
  }
  return {
    ref: plant.id,
    kind: plant.kind,
    source: 'own',
    parentRef: plant.kind === 'variety' ? plant.parent : null,
    values,
    origins,
    deleted: plant.deletedAt !== null,
    missing: plant.kind === 'variety' && plant.parent !== null && parent === null,
    search: [...termsOf(values), ...(parent ? parent.search : [])].map(normalizeSearch),
  };
}

function termsOf(values: PlantFieldValues): string[] {
  return [values.name, ...(values.synonyms ?? []), values.botanicalName].filter(
    (term): term is string => typeof term === 'string' && term !== '',
  );
}

function set<K extends PlantFieldName>(
  values: PlantFieldValues,
  field: K,
  value: PlantFieldValues[K],
) {
  values[field] = value;
}
