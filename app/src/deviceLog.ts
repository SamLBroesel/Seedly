import { storageKeys } from './storageKeys';

// Geräteprotokoll (aus Phase 0, Schritt 10; Nachweis für P16): hält fest, wann die App startet, in den Hintergrund geht,
// abgleicht und Tokens erneuert. Belegt damit Grenzen wie „kein Abgleich bei geschlossener App“
// oder „Anmeldung bleibt nach Stunden gültig“, ohne dass der Tester Uhrzeiten mitschreiben muss.
// Nur im localStorage dieses Geräts, nie synchronisiert oder exportiert. Keine Konto-Kennungen,
// keine Tokens, keine Fachdaten.

export const deviceLogKey = storageKeys.deviceLog;
/** Ältere Einträge fallen heraus; reicht für mehrere Tage normaler Nutzung. */
export const deviceLogLimit = 300;

export type DeviceLogKind =
  | 'start'
  | 'hidden'
  | 'visible'
  | 'online'
  | 'offline'
  | 'sync'
  | 'sync-error'
  | 'auth'
  | 'storage'
  | 'backup'
  | 'rules';

export interface DeviceLogEntry {
  at: number;
  kind: DeviceLogKind;
  detail: string;
}

export interface DeviceLog {
  add(kind: DeviceLogKind, detail?: string): void;
  list(): DeviceLogEntry[];
  clear(): void;
  subscribe(listener: () => void): () => void;
}

export function createDeviceLog(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  now: () => number = Date.now,
): DeviceLog {
  const listeners = new Set<() => void>();
  let cache: DeviceLogEntry[] | null = null;
  const read = (): DeviceLogEntry[] => {
    if (cache) return cache;
    try {
      const parsed: unknown = JSON.parse(storage.getItem(deviceLogKey) ?? '[]');
      cache = Array.isArray(parsed) ? parsed.filter(isEntry) : [];
    } catch {
      cache = [];
    }
    return cache;
  };
  const notify = () => {
    for (const listener of listeners) listener();
  };
  return {
    add(kind, detail = '') {
      const next = [...read(), { at: now(), kind, detail: detail.slice(0, 300) }].slice(
        -deviceLogLimit,
      );
      cache = next;
      try {
        storage.setItem(deviceLogKey, JSON.stringify(next));
      } catch {
        // Speicher voll: Protokoll ist Hilfsmittel, die App läuft weiter.
      }
      notify();
    },
    list: read,
    clear() {
      cache = [];
      storage.removeItem(deviceLogKey);
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function isEntry(value: unknown): value is DeviceLogEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.at === 'number' &&
    typeof entry.kind === 'string' &&
    typeof entry.detail === 'string'
  );
}

/** Dauer lesbar, z. B. „4 h 12 min“; für Lücken zwischen Hintergrund und Rückkehr. */
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

/**
 * Textbericht für das Testprotokoll. Zu jedem Eintrag der Abstand zum vorigen, damit Pausen
 * (App geschlossen, im Hintergrund) direkt ablesbar sind.
 */
export function formatDeviceReport(
  facts: [string, string][],
  entries: readonly DeviceLogEntry[],
): string {
  const lines = facts.map(([label, value]) => `${label}: ${value}`);
  lines.push('', `Protokoll (${entries.length} Einträge, Ortszeit):`);
  let previous: number | null = null;
  for (const entry of entries) {
    const gap = previous === null ? '' : ` (+${formatDuration(entry.at - previous)})`;
    const detail = entry.detail ? ` ${entry.detail}` : '';
    lines.push(`${formatStamp(entry.at)}${gap} ${entry.kind}${detail}`);
    previous = entry.at;
  }
  return lines.join('\n');
}

function formatStamp(at: number): string {
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

let shared: DeviceLog | null = null;

/** Protokoll dieser App-Instanz; ohne localStorage (z. B. gesperrt) ein reines Speicherprotokoll. */
export function getDeviceLog(): DeviceLog {
  if (shared) return shared;
  let storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  try {
    storage = window.localStorage;
  } catch {
    const memory = new Map<string, string>();
    storage = {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, value),
      removeItem: (key) => void memory.delete(key),
    };
  }
  shared = createDeviceLog(storage);
  return shared;
}

/** Beim App-Start: Start, Sichtbarkeit und Netzwechsel festhalten. */
export function startDeviceLog(): void {
  const log = getDeviceLog();
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  log.add(
    'start',
    `${standalone ? 'installiert' : 'browser'}, ${navigator.onLine ? 'online' : 'offline'}, ${document.visibilityState}`,
  );
  document.addEventListener('visibilitychange', () => {
    log.add(document.visibilityState === 'hidden' ? 'hidden' : 'visible');
  });
  window.addEventListener('online', () => log.add('online'));
  window.addEventListener('offline', () => log.add('offline'));
  const manager = navigator.storage as StorageManager | undefined;
  if (manager?.persisted && manager.estimate) {
    void Promise.all([manager.persisted(), manager.estimate()])
      .then(([persisted, estimate]) => {
        const mb = (bytes: number | undefined) =>
          bytes === undefined ? '?' : (bytes / 1024 / 1024).toFixed(1);
        log.add(
          'storage',
          `dauerhaft=${persisted ? 'ja' : 'nein'}, belegt=${mb(estimate.usage)} MB, verfügbar=${mb(estimate.quota)} MB`,
        );
      })
      .catch(() => undefined);
  }
}
