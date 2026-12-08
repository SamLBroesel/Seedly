import { FaultQueue, lostResponse, type Fault, type ProviderMethod } from './faults';
import { ProviderError, UploadOffsetError, type StoredFile, type SyncProvider } from './provider';
import { shuffled } from './random';

/**
 * Simulierter Cloud-Speicher (A10, nur Tests) mit einstellbaren Fehlern. Mehrere virtuelle Geräte
 * teilen sich eine Instanz. Verhalten wie Dropbox: Anlegen mit Konflikterkennung, Revisionen.
 */
export class FakeProvider implements SyncProvider {
  private readonly files = new Map<string, StoredFile>();
  private readonly binaries = new Map<string, Uint8Array>();
  private readonly sessions = new Map<string, number[]>();
  private sessionCounter = 0;
  private readonly faults = new FaultQueue();
  private revCounter = 0;
  /** Protokoll aller Aufrufe (Methode und Pfad) für Prüfungen in Tests. */
  readonly calls: { method: ProviderMethod; path: string }[] = [];
  /** Optional: Listenreihenfolge zufällig (Seed), um Reihenfolge-Unabhängigkeit zu prüfen. */
  listOrder: (() => number) | null = null;
  quotaBytes = Number.POSITIVE_INFINITY;

  /** Fehler einreihen; jeder passt genau auf den nächsten passenden Aufruf. */
  inject(...faults: Fault[]): void {
    this.faults.inject(...faults);
  }

  pendingFaults(): number {
    return this.faults.size;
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

  async listChildren(prefix: string): Promise<string[]> {
    this.before('listChildren', prefix);
    const names = new Set<string>();
    for (const path of [...this.files.keys(), ...this.binaries.keys()]) {
      if (path.startsWith(prefix)) {
        const name = path.slice(prefix.length).split('/')[0];
        if (name) names.add(name);
      }
    }
    return [...names].sort();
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

  async startUpload(): Promise<string> {
    const lost = this.before('startUpload', '');
    this.sessionCounter += 1;
    const id = `session-${this.sessionCounter}`;
    this.sessions.set(id, []);
    if (lost) throw lostResponse();
    return id;
  }

  async appendUpload(sessionId: string, offset: number, chunk: ArrayBuffer): Promise<void> {
    const lost = this.before('appendUpload', sessionId);
    const bytes = this.sessions.get(sessionId);
    if (!bytes) throw new ProviderError('not-found', `Sitzung ${sessionId} unbekannt`);
    if (offset !== bytes.length) throw new UploadOffsetError(bytes.length);
    for (const byte of new Uint8Array(chunk)) bytes.push(byte);
    if (lost) throw lostResponse();
  }

  async finishUpload(
    sessionId: string,
    offset: number,
    path: string,
  ): Promise<'created' | 'exists'> {
    const lost = this.before('finishUpload', path);
    const bytes = this.sessions.get(sessionId);
    if (!bytes) throw new ProviderError('not-found', `Sitzung ${sessionId} unbekannt`);
    if (offset !== bytes.length) throw new UploadOffsetError(bytes.length);
    this.sessions.delete(sessionId);
    const result = this.binaries.has(path) ? 'exists' : 'created';
    if (result === 'created') {
      if (this.usedBytes(path) + bytes.length > this.quotaBytes) {
        throw new ProviderError('quota', 'Speicherplatz erschöpft (simuliert)');
      }
      this.binaries.set(path, Uint8Array.from(bytes));
    }
    if (lost) throw lostResponse();
    return result;
  }

  async readBinary(path: string): Promise<ArrayBuffer | null> {
    this.before('readBinary', path);
    const bytes = this.binaries.get(path);
    return bytes ? bytes.slice().buffer : null;
  }

  // ---------- Testhilfen ----------

  /** Direkter Zugriff ohne Fehler und ohne Protokoll (z. B. kaputte Datei ablegen). */
  put(path: string, content: string): void {
    this.store(path, content);
  }

  get(path: string): string | undefined {
    return this.files.get(path)?.content;
  }

  getBinary(path: string): Uint8Array | undefined {
    return this.binaries.get(path);
  }

  /** Inhalt verfälschen (Hash-Prüfung beim Herunterladen testen). */
  putBinary(path: string, bytes: Uint8Array): void {
    this.binaries.set(path, bytes);
  }

  /** Alle Upload-Sitzungen verfallen lassen (z. B. nach Tagen ohne Netz). */
  expireSessions(): void {
    this.sessions.clear();
  }

  get openSessions(): number {
    return this.sessions.size;
  }

  /** Ordner in der Cloud löschen (Nutzer räumt Dropbox auf). */
  removePrefix(prefix: string): void {
    for (const path of [...this.files.keys()]) if (path.startsWith(prefix)) this.files.delete(path);
    for (const path of [...this.binaries.keys()]) {
      if (path.startsWith(prefix)) this.binaries.delete(path);
    }
  }

  paths(): string[] {
    return [...this.files.keys(), ...this.binaries.keys()].sort();
  }

  private store(path: string, content: string): string {
    if (this.usedBytes(path) + content.length > this.quotaBytes) {
      throw new ProviderError('quota', 'Speicherplatz erschöpft (simuliert)');
    }
    this.revCounter += 1;
    const rev = `rev-${this.revCounter}`;
    this.files.set(path, { content, rev });
    return rev;
  }

  private usedBytes(except: string): number {
    let used = 0;
    for (const [key, file] of this.files) if (key !== except) used += file.content.length;
    for (const [key, bytes] of this.binaries) if (key !== except) used += bytes.length;
    return used;
  }

  /** Protokolliert und prüft eingereihte Fehler; true = Antwort geht nach Ausführung verloren. */
  private before(method: ProviderMethod, path: string): boolean {
    this.calls.push({ method, path });
    return this.faults.check(method, path);
  }
}
