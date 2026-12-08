import {
  ProviderError,
  type ProviderErrorKind,
  type StoredFile,
  type SyncProvider,
} from './provider';

// Fehlersimulation (Phase 0, P15). Bleibt im veröffentlichten Produkt, nur über die Diagnose
// erreichbar (Entscheidung Auftraggeber 2026-12-08); wirkt nur auf dieses Fenster und täuscht nie
// einen Erfolg vor – simuliert werden ausschließlich Fehler.

export type ProviderMethod =
  | 'createIfAbsent'
  | 'read'
  | 'list'
  | 'listChildren'
  | 'write'
  | 'startUpload'
  | 'appendUpload'
  | 'finishUpload'
  | 'readBinary';

/** `skip`: so viele passende Aufrufe zuerst durchlassen (z. B. Abbruch nach dem 2. Teil). */
export type Fault = { skip?: number; method?: ProviderMethod; path?: string } & (
  | { kind: Exclude<ProviderErrorKind, 'rate-limit'> }
  | { kind: 'rate-limit'; retryAfterSeconds?: number }
  /** Führt den Aufruf aus, meldet dem Aufrufer aber einen Netzabbruch (Abbruch vor Quittung). */
  | { kind: 'lost-response' }
);

/** Eingereihte Fehler; jeder passt genau auf den nächsten passenden Aufruf. */
export class FaultQueue {
  private readonly faults: Fault[] = [];

  inject(...faults: Fault[]): void {
    this.faults.push(...faults.map((fault) => ({ ...fault })));
  }

  get size(): number {
    return this.faults.length;
  }

  clear(): void {
    this.faults.length = 0;
  }

  /** Wirft den passenden Fehler; liefert true, wenn die Antwort verloren gehen soll. */
  check(method: ProviderMethod, path: string): boolean {
    const index = this.faults.findIndex(
      (fault) =>
        (fault.method === undefined || fault.method === method) &&
        (fault.path === undefined || path.includes(fault.path)),
    );
    if (index < 0) return false;
    const pending = this.faults[index];
    if (pending?.skip) {
      pending.skip -= 1;
      return false;
    }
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

export function lostResponse(): ProviderError {
  return new ProviderError('network', 'Verbindung nach dem Schreiben abgebrochen (simuliert)');
}

/** Schaltet simulierte Fehler vor einen echten Provider. */
export class FaultyProvider implements SyncProvider {
  readonly faults = new FaultQueue();
  private readonly inner: SyncProvider;

  constructor(inner: SyncProvider) {
    this.inner = inner;
  }

  async createIfAbsent(path: string, content: string) {
    const lost = this.faults.check('createIfAbsent', path);
    const result = await this.inner.createIfAbsent(path, content);
    if (lost) throw lostResponse();
    return result;
  }

  async read(path: string): Promise<StoredFile | null> {
    const lost = this.faults.check('read', path);
    const result = await this.inner.read(path);
    if (lost) throw lostResponse();
    return result;
  }

  async list(prefix: string) {
    const lost = this.faults.check('list', prefix);
    const result = await this.inner.list(prefix);
    if (lost) throw lostResponse();
    return result;
  }

  async listChildren(prefix: string) {
    const lost = this.faults.check('listChildren', prefix);
    const result = await this.inner.listChildren(prefix);
    if (lost) throw lostResponse();
    return result;
  }

  async write(path: string, content: string, expectedRev: string | null) {
    const lost = this.faults.check('write', path);
    const result = await this.inner.write(path, content, expectedRev);
    if (lost) throw lostResponse();
    return result;
  }

  async startUpload() {
    const lost = this.faults.check('startUpload', '');
    const result = await this.inner.startUpload();
    if (lost) throw lostResponse();
    return result;
  }

  async appendUpload(sessionId: string, offset: number, chunk: ArrayBuffer) {
    const lost = this.faults.check('appendUpload', sessionId);
    await this.inner.appendUpload(sessionId, offset, chunk);
    if (lost) throw lostResponse();
  }

  async finishUpload(sessionId: string, offset: number, path: string) {
    const lost = this.faults.check('finishUpload', path);
    const result = await this.inner.finishUpload(sessionId, offset, path);
    if (lost) throw lostResponse();
    return result;
  }

  async readBinary(path: string) {
    const lost = this.faults.check('readBinary', path);
    const result = await this.inner.readBinary(path);
    if (lost) throw lostResponse();
    return result;
  }
}
