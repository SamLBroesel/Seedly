import {
  ProviderError,
  type ProviderErrorKind,
  type StoredFile,
  type SyncProvider,
} from './provider';
import { shuffled } from './random';

export type FakeMethod = 'createIfAbsent' | 'read' | 'list' | 'write';

export type Fault =
  | { kind: Exclude<ProviderErrorKind, 'rate-limit'>; method?: FakeMethod; path?: string }
  | { kind: 'rate-limit'; retryAfterSeconds?: number; method?: FakeMethod; path?: string }
  /** Schreibt erfolgreich, meldet dem Aufrufer aber einen Netzabbruch (Abbruch vor Quittung). */
  | { kind: 'lost-response'; method?: FakeMethod; path?: string };

/**
 * Simulierter Cloud-Speicher (A10) mit einstellbaren Fehlern. Mehrere virtuelle Geräte teilen
 * sich eine Instanz. Verhalten wie Dropbox: Anlegen mit Konflikterkennung, Revisionen.
 */
export class FakeProvider implements SyncProvider {
  private readonly files = new Map<string, StoredFile>();
  private readonly faults: Fault[] = [];
  private revCounter = 0;
  /** Protokoll aller Aufrufe (Methode und Pfad) für Prüfungen in Tests. */
  readonly calls: { method: FakeMethod; path: string }[] = [];
  /** Optional: Listenreihenfolge zufällig (Seed), um Reihenfolge-Unabhängigkeit zu prüfen. */
  listOrder: (() => number) | null = null;
  quotaBytes = Number.POSITIVE_INFINITY;

  /** Fehler einreihen; jeder passt genau auf den nächsten passenden Aufruf. */
  inject(...faults: Fault[]): void {
    this.faults.push(...faults);
  }

  pendingFaults(): number {
    return this.faults.length;
  }

  async createIfAbsent(path: string, content: string): Promise<'created' | 'exists'> {
    const lost = this.before('createIfAbsent', path);
    if (this.files.has(path)) {
      if (lost) throw lostResponse();
      return 'exists';
    }
    this.store(path, content);
    if (lost) throw lostResponse();
    return 'created';
  }

  async read(path: string): Promise<StoredFile | null> {
    this.before('read', path);
    const file = this.files.get(path);
    return file ? { ...file } : null;
  }

  async list(prefix: string): Promise<string[]> {
    this.before('list', prefix);
    const paths = [...this.files.keys()].filter((path) => path.startsWith(prefix)).sort();
    return this.listOrder ? shuffled(paths, this.listOrder) : paths;
  }

  async write(path: string, content: string, expectedRev: string | null): Promise<{ rev: string }> {
    const lost = this.before('write', path);
    const existing = this.files.get(path);
    if ((existing?.rev ?? null) !== expectedRev) {
      throw new ProviderError('conflict', `Revision passt nicht: ${path}`);
    }
    const rev = this.store(path, content);
    if (lost) throw lostResponse();
    return { rev };
  }

  // ---------- Testhilfen ----------

  /** Direkter Zugriff ohne Fehler und ohne Protokoll (z. B. kaputte Datei ablegen). */
  put(path: string, content: string): void {
    this.store(path, content);
  }

  get(path: string): string | undefined {
    return this.files.get(path)?.content;
  }

  paths(): string[] {
    return [...this.files.keys()].sort();
  }

  private store(path: string, content: string): string {
    const used = [...this.files.entries()]
      .filter(([key]) => key !== path)
      .reduce((sum, [, file]) => sum + file.content.length, 0);
    if (used + content.length > this.quotaBytes) {
      throw new ProviderError('quota', 'Speicherplatz erschöpft (simuliert)');
    }
    this.revCounter += 1;
    const rev = `rev-${this.revCounter}`;
    this.files.set(path, { content, rev });
    return rev;
  }

  /** Liefert true, wenn die Antwort nach erfolgreicher Ausführung verloren gehen soll. */
  private before(method: FakeMethod, path: string): boolean {
    this.calls.push({ method, path });
    const index = this.faults.findIndex(
      (fault) =>
        (fault.method === undefined || fault.method === method) &&
        (fault.path === undefined || path.includes(fault.path)),
    );
    if (index < 0) return false;
    const [fault] = this.faults.splice(index, 1);
    if (!fault) return false;
    if (fault.kind === 'lost-response') return true;
    const retryAfter = fault.kind === 'rate-limit' ? (fault.retryAfterSeconds ?? null) : null;
    throw new ProviderError(
      fault.kind,
      `Simulierter Fehler ${fault.kind} bei ${method}`,
      retryAfter,
    );
  }
}

function lostResponse(): ProviderError {
  return new ProviderError('network', 'Verbindung nach dem Schreiben abgebrochen (simuliert)');
}
