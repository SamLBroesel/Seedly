export interface StorageInfo {
  persisted: boolean | null; // null: API nicht verfügbar
  usageBytes: number | null;
  quotaBytes: number | null;
}

export async function readStorageInfo(): Promise<StorageInfo> {
  const manager = navigator.storage as StorageManager | undefined;
  const [persisted, estimate] = await Promise.all([
    manager?.persisted ? manager.persisted() : Promise.resolve(null),
    manager?.estimate ? manager.estimate() : Promise.resolve(null),
  ]);
  return {
    persisted,
    usageBytes: estimate?.usage ?? null,
    quotaBytes: estimate?.quota ?? null,
  };
}

/** Bittet den Browser, die Daten nicht automatisch zu löschen (Chrome entscheidet ohne Rückfrage). */
export async function requestPersistentStorage(): Promise<boolean | null> {
  const manager = navigator.storage as StorageManager | undefined;
  if (!manager?.persist) return null;
  return manager.persist();
}

export function formatBytes(bytes: number | null, locale: string): string {
  if (bytes === null) return '–';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 ? 0 : 1;
  return `${value.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits })} ${units[unit]}`;
}
