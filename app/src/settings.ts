import { useSyncExternalStore } from 'react';
import { detectLocale, isLocale, type Locale } from './i18n';
import { storageKeys } from './storageKeys';
import { isThemePreference, type ThemePreference } from './theme';

// Geräteeinstellungen (Sprache, Darstellung): gelten für dieses Gerät, nicht je Arbeitsbereich,
// und werden nicht synchronisiert. Ein gemeinsamer Zustand, damit Kopfzeile und
// Einstellungsseite immer dasselbe zeigen.

export interface DeviceSettings {
  locale: Locale;
  theme: ThemePreference;
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface SettingsStore {
  get(): DeviceSettings;
  set(patch: Partial<DeviceSettings>): void;
  subscribe(listener: () => void): () => void;
}

export function createSettingsStore(
  storage: KeyValueStorage | null,
  preferredLanguages: readonly string[],
): SettingsStore {
  const read = (key: string): string | null => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null; // Speicher blockiert: Standardwerte
    }
  };
  const storedLocale = read(storageKeys.locale);
  const storedTheme = read(storageKeys.theme);
  let state: DeviceSettings = {
    locale: isLocale(storedLocale) ? storedLocale : detectLocale(preferredLanguages),
    theme: isThemePreference(storedTheme) ? storedTheme : 'system',
  };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      try {
        storage?.setItem(storageKeys.locale, state.locale);
        storage?.setItem(storageKeys.theme, state.theme);
      } catch {
        // Nicht speicherbar (z. B. privater Modus): gilt bis zum Neuladen.
      }
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

let shared: SettingsStore | null = null;

export function getSettingsStore(): SettingsStore {
  if (!shared) {
    let storage: KeyValueStorage | null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    shared = createSettingsStore(storage, navigator.languages);
  }
  return shared;
}

export function useDeviceSettings(): [DeviceSettings, (patch: Partial<DeviceSettings>) => void] {
  const store = getSettingsStore();
  const settings = useSyncExternalStore(store.subscribe, store.get);
  return [settings, store.set];
}
