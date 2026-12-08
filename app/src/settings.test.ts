import { describe, expect, it } from 'vitest';
import { createSettingsStore } from './settings';
import { storageKeys } from './storageKeys';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('Geräteeinstellungen', () => {
  it('Standard: Sprache aus dem Browser, Darstellung wie System', () => {
    expect(createSettingsStore(memory(), ['en-US']).get()).toEqual({
      locale: 'en',
      theme: 'system',
    });
  });

  it('gespeicherte Werte gelten, ungültige fallen auf den Standard zurück', () => {
    const storage = memory({ [storageKeys.locale]: 'en', [storageKeys.theme]: 'neon' });
    expect(createSettingsStore(storage, ['de']).get()).toEqual({ locale: 'en', theme: 'system' });
  });

  it('Änderung wird gespeichert und gemeldet', () => {
    const storage = memory();
    const store = createSettingsStore(storage, ['de']);
    let calls = 0;
    store.subscribe(() => (calls += 1));
    store.set({ theme: 'dark' });
    expect(store.get().theme).toBe('dark');
    expect(storage.data.get(storageKeys.theme)).toBe('dark');
    expect(calls).toBe(1);
    expect(createSettingsStore(storage, ['en']).get()).toEqual({ locale: 'de', theme: 'dark' });
  });

  it('ignoriert Prototyp-Schlüssel und blockierten Speicher', () => {
    expect(createSettingsStore(memory({ 'seedly.locale': 'en' }), ['de']).get().locale).toBe('de');
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
    };
    const store = createSettingsStore(blocked, ['de']);
    expect(() => store.set({ locale: 'en' })).not.toThrow();
    expect(store.get().locale).toBe('en');
  });
});
