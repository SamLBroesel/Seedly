import {
  plantFieldNames,
  plantFieldShapes,
  type PlantFieldName,
  type PlantFieldValues,
} from './model';
import type { PlantFieldChanges } from './actions';

// Formular der Pflanzenbibliothek ohne React: Werte ⇄ Eingaben, Prüfung je Feld und die
// Ableitung der eigenen Angaben (gleich dem geerbten bzw. Bibliothekswert = nicht überschreiben).

export type FieldKind =
  'text' | 'textarea' | 'list' | 'select' | 'months' | 'multi' | 'number' | 'range' | 'spacing';

export const fieldKinds: Record<PlantFieldName, FieldKind> = {
  name: 'text',
  synonyms: 'list',
  botanicalName: 'text',
  family: 'text',
  categories: 'multi',
  lifespan: 'select',
  sowIndoors: 'months',
  sowOutdoors: 'months',
  plantOut: 'months',
  harvest: 'months',
  germinationTempC: 'range',
  germinationDays: 'range',
  prickOutDays: 'number',
  plantOutDays: 'number',
  harvestDays: 'number',
  sowingDepthCm: 'number',
  spacingCm: 'spacing',
  light: 'multi',
  hardiness: 'select',
  seedViabilityYears: 'number',
  note: 'textarea',
};

export type DraftValue =
  string | number[] | string[] | { min: string; max: string } | { row: string; plant: string };

export type Draft = Record<PlantFieldName, DraftValue>;

const numberText = (value: number | null | undefined) =>
  value === null || value === undefined ? '' : String(value);

export function toDraft(values: PlantFieldValues): Draft {
  const draft = {} as Draft;
  for (const field of plantFieldNames) {
    const value = values[field];
    switch (fieldKinds[field]) {
      case 'text':
      case 'textarea':
      case 'select':
        draft[field] = typeof value === 'string' ? value : '';
        break;
      case 'list':
        draft[field] = Array.isArray(value) ? (value as string[]).join(', ') : '';
        break;
      case 'months':
        draft[field] = Array.isArray(value) ? [...(value as number[])] : [];
        break;
      case 'multi':
        draft[field] = Array.isArray(value) ? [...(value as string[])] : [];
        break;
      case 'number':
        draft[field] = numberText(value as number | null);
        break;
      case 'range': {
        const range = value as { min: number; max: number } | null;
        draft[field] = { min: numberText(range?.min), max: numberText(range?.max) };
        break;
      }
      case 'spacing': {
        const spacing = value as { row: number | null; plant: number | null } | null;
        draft[field] = { row: numberText(spacing?.row), plant: numberText(spacing?.plant) };
        break;
      }
    }
  }
  return draft;
}

export type FieldError = 'invalid' | 'incomplete' | 'required';

/** Kommazahl erlaubt („0,5“). NaN bei ungültiger Eingabe, null bei leerer. */
function parseNumber(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  return /^-?\d+(\.\d+)?$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

export function fromDraft(draft: Draft): {
  values: PlantFieldValues;
  errors: Partial<Record<PlantFieldName, FieldError>>;
} {
  const values = {} as Record<PlantFieldName, unknown>;
  const errors: Partial<Record<PlantFieldName, FieldError>> = {};
  for (const field of plantFieldNames) {
    const input = draft[field];
    let value: unknown = null;
    switch (fieldKinds[field]) {
      case 'text':
      case 'textarea':
      case 'select':
        value = (input as string).trim() === '' ? null : (input as string).trim();
        break;
      case 'list': {
        const items = (input as string)
          .split(/[,;\n]/)
          .map((item) => item.trim())
          .filter(Boolean);
        value = items.length > 0 ? items : null;
        break;
      }
      case 'months':
      case 'multi':
        value = (input as unknown[]).length > 0 ? input : null;
        break;
      case 'number':
        value = parseNumber(input as string);
        break;
      case 'range': {
        const { min, max } = input as { min: string; max: string };
        const from = parseNumber(min);
        const to = parseNumber(max);
        if (from === null && to === null) value = null;
        else if (from === null || to === null) errors[field] = 'incomplete';
        else value = { min: from, max: to };
        break;
      }
      case 'spacing': {
        const { row, plant } = input as { row: string; plant: string };
        const rowValue = parseNumber(row);
        const plantValue = parseNumber(plant);
        value =
          rowValue === null && plantValue === null ? null : { row: rowValue, plant: plantValue };
        break;
      }
    }
    if (errors[field]) continue;
    if (value !== null) {
      const result = plantFieldShapes[field].safeParse(value);
      if (!result.success) {
        errors[field] = 'invalid';
        continue;
      }
      value = result.data;
    }
    values[field] = value;
  }
  return { values: values as PlantFieldValues, errors };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Eigene Angaben aus dem Formular: Ein Feld, das dem Bibliotheks- bzw. geerbten Wert gleicht,
 * wird nicht überschrieben (null), damit spätere Bibliotheks-Updates ankommen. Geliefert werden
 * nur Felder, deren eigene Angabe sich gegenüber `current` ändert.
 */
export function ownChanges(
  edited: PlantFieldValues,
  base: PlantFieldValues | null,
  current: Partial<PlantFieldValues>,
  keep: readonly PlantFieldName[] = [],
): PlantFieldChanges {
  const changes: Record<string, unknown> = {};
  for (const field of plantFieldNames) {
    const inherits = base !== null && !keep.includes(field);
    const target = inherits && same(edited[field], base[field]) ? null : edited[field];
    if (!same(target, current[field])) changes[field] = target;
  }
  return changes as PlantFieldChanges;
}
