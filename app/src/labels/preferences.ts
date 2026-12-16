import { useSyncExternalStore } from 'react';
import { storageKeys } from '../storageKeys';
import { labelFields, templateIds, type LabelField, type TemplateId } from './model';

// Zuletzt gewählte Vorlage und Angaben (0.4 Schritt 4): Geräteeinstellung, nicht abgeglichen.
// Eine eigene Entität „Etikettenvorlage“ kommt erst mit dem Etiketteneditor (0.9).

export interface LabelPreferences {
  template: TemplateId;
  fields: LabelField[];
}

export const defaultLabelPreferences: LabelPreferences = {
  template: 'sheet-3x8',
  fields: ['name', 'variety', 'date', 'place', 'qr'],
};

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Liest gespeicherte Einstellungen; Unbekanntes (z. B. aus einer neueren Version) entfällt. */
export function parseLabelPreferences(text: string | null): LabelPreferences {
  if (!text) return defaultLabelPreferences;
  try {
    const value = JSON.parse(text) as Partial<Record<keyof LabelPreferences, unknown>>;
    const template = templateIds.find((id) => id === value.template);
    const fields = Array.isArray(value.fields)
      ? labelFields.filter((field) => (value.fields as unknown[]).includes(field))
      : null;
    return {
      template: template ?? defaultLabelPreferences.template,
      fields: fields ?? defaultLabelPreferences.fields,
    };
  } catch {
    return defaultLabelPreferences;
  }
}

function storage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

let current: LabelPreferences | null = null;
const listeners = new Set<() => void>();

const store = {
  get(): LabelPreferences {
    if (!current) {
      let text: string | null = null;
      try {
        text = storage()?.getItem(storageKeys.labels) ?? null;
      } catch {
        // Speicher blockiert: Standardwerte
      }
      current = parseLabelPreferences(text);
    }
    return current;
  },
  set(next: LabelPreferences) {
    current = next;
    try {
      storage()?.setItem(storageKeys.labels, JSON.stringify(next));
    } catch {
      // nicht speicherbar: gilt bis zum Neuladen
    }
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useLabelPreferences(): [LabelPreferences, (next: LabelPreferences) => void] {
  return [useSyncExternalStore(store.subscribe, store.get), store.set];
}
