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
  it('Standard: Sprache aus dem Browser', () => {
    expect(createSettingsStore(memory(), ['en-US']).get()).toEqual({ locale: 'en' });
  });

  it('gespeicherte Werte gelten, ungültige fallen auf den Standard zurück', () => {
    expect(createSettingsStore(memory({ [storageKeys.locale]: 'en' }), ['de']).get()).toEqual({
      locale: 'en',
    });
    expect(createSettingsStore(memory({ [storageKeys.locale]: 'xx' }), ['de']).get()).toEqual({
      locale: 'de',
    });
  });

  it('Änderung wird gespeichert und gemeldet', () => {
    const storage = memory();
    const store = createSettingsStore(storage, ['de']);
    let calls = 0;
    store.subscribe(() => (calls += 1));
    store.set({ locale: 'en' });
    expect(store.get().locale).toBe('en');
    expect(storage.data.get(storageKeys.locale)).toBe('en');
    expect(calls).toBe(1);
    expect(createSettingsStore(storage, ['de']).get()).toEqual({ locale: 'en' });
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
