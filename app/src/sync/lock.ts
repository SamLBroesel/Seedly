// A9: Genau ein Tab synchronisiert. Browser: Web Locks API; Tests und Altbrowser: Sperre im Speicher.
// Andere Tabs sehen Änderungen über Dexie-liveQuery (tabübergreifend), keine weitere Nachricht nötig.

export const busy = Symbol('busy');

export interface SyncLock {
  /** Führt `task` aus, wenn die Sperre frei ist; sonst sofort `busy`. */
  run<T>(name: string, task: () => Promise<T>): Promise<T | typeof busy>;
}

export function memoryLock(): SyncLock {
  const held = new Set<string>();
  return {
    async run(name, task) {
      if (held.has(name)) return busy;
      held.add(name);
      try {
        return await task();
      } finally {
        held.delete(name);
      }
    },
  };
}

export function browserLock(): SyncLock {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) return memoryLock();
  return {
    run(name, task) {
      return locks.request(name, { ifAvailable: true }, (lock) => (lock ? task() : busy));
    },
  };
}
