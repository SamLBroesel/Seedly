import { storageKeyPrefix } from './storageKeys';

// Reste des Phase-0-Prototyps auf demselben Origin (D3): eigene Datenbanken und localStorage-
// Schlüssel `seedly.*`. Das Produkt nutzt sie nicht; der Nutzer kann sie bewusst entfernen.
// Prototyp-Daten waren reine Testdaten; es gibt keine Übernahme.

export const prototypeDatabases = ['seedly-prototype', 'seedly-prototype-backups'] as const;

export interface Leftovers {
  databases: string[];
  keys: string[];
}

export function prototypeKeys(keys: readonly string[]): string[] {
  return keys.filter((key) => key.startsWith('seedly.') && !key.startsWith(storageKeyPrefix));
}

export async function findLeftovers(
  factory: IDBFactory = indexedDB,
  storage: Storage = localStorage,
): Promise<Leftovers> {
  const existing = typeof factory.databases === 'function' ? await factory.databases() : [];
  const names = new Set(existing.map((info) => info.name));
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string => key !== null,
  );
  return {
    databases: prototypeDatabases.filter((name) => names.has(name)),
    keys: prototypeKeys(keys),
  };
}

export function hasLeftovers(leftovers: Leftovers): boolean {
  return leftovers.databases.length > 0 || leftovers.keys.length > 0;
}

/** Entfernt die Prototyp-Reste. Eine noch offene Prototyp-Seite würde das Löschen blockieren. */
export async function removeLeftovers(
  leftovers: Leftovers,
  factory: IDBFactory = indexedDB,
  storage: Storage = localStorage,
): Promise<void> {
  for (const key of leftovers.keys) storage.removeItem(key);
  for (const name of leftovers.databases) {
    await new Promise<void>((resolve, reject) => {
      const request = factory.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () =>
        reject(request.error ?? new Error(`Löschen von ${name} fehlgeschlagen`));
      request.onblocked = () => reject(new Error(`${name} ist in einem anderen Fenster geöffnet`));
    });
  }
}
