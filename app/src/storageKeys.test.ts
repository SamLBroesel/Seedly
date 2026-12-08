import { describe, expect, it } from 'vitest';
import { sessionKeys, storageKeyPrefix, storageKeys } from './storageKeys';

describe('storageKeys', () => {
  it('alle Schlüssel tragen das Produkt-Präfix und sind eindeutig', () => {
    const values = [...Object.values(storageKeys), ...Object.values(sessionKeys)];
    for (const key of values) expect(key.startsWith(storageKeyPrefix)).toBe(true);
    expect(new Set(values).size).toBe(values.length);
  });
});
