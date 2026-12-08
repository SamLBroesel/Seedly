import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { findLeftovers, hasLeftovers, prototypeKeys, removeLeftovers } from './prototypeLeftovers';

function memoryStorage(initial: Record<string, string>): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
  };
}

async function createDatabase(factory: IDBFactory, name: string) {
  await new Promise<void>((resolve, reject) => {
    const request = factory.open(name);
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => reject(request.error ?? new Error('open'));
  });
}

describe('Prototyp-Reste', () => {
  it('erkennt nur Prototyp-Schlüssel, nicht die des Produkts oder fremde', () => {
    expect(
      prototypeKeys(['seedly.locale', 'seedly.dropbox.auth', 'seedly.app.locale', 'andere']),
    ).toEqual(['seedly.locale', 'seedly.dropbox.auth']);
  });

  it('findet und entfernt Datenbanken und Schlüssel, Produktdaten bleiben', async () => {
    const factory = new IDBFactory();
    await createDatabase(factory, 'seedly-prototype');
    await createDatabase(factory, 'seedly');
    const storage = memoryStorage({ 'seedly.theme': 'dark', 'seedly.app.theme': 'light' });

    const found = await findLeftovers(factory, storage);
    expect(found).toEqual({ databases: ['seedly-prototype'], keys: ['seedly.theme'] });
    expect(hasLeftovers(found)).toBe(true);

    await removeLeftovers(found, factory, storage);
    const after = await findLeftovers(factory, storage);
    expect(hasLeftovers(after)).toBe(false);
    expect((await factory.databases()).map((info) => info.name)).toEqual(['seedly']);
    expect(storage.getItem('seedly.app.theme')).toBe('light');
  });
});
