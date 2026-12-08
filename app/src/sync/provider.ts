// Provider-neutrale Schnittstelle (A10, aus Phase 0). Implementierungen: FakeProvider (Tests),
// DropboxProvider; später Google Drive gegen dieselben Vertragstests. Pfade sind relativ zum
// Seedly-Wurzelordner des Providers. Binärinhalte (Anhänge) kommen mit 0.2 dazu (D7).

export type ProviderErrorKind =
  | 'rate-limit'
  | 'server'
  | 'network'
  | 'quota'
  | 'auth'
  | 'conflict'
  | 'not-found'
  /** Nicht wiederholbar, z. B. ungültige Anfrage. */
  | 'other';

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly retryAfterSeconds: number | null;
  constructor(kind: ProviderErrorKind, message: string, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface StoredFile {
  content: string;
  rev: string;
}

export interface SyncProvider {
  /** Legt eine Datei nur an, wenn es den Pfad noch nicht gibt (unveränderliche Pakete). */
  createIfAbsent(path: string, content: string): Promise<'created' | 'exists'>;
  read(path: string): Promise<StoredFile | null>;
  /** Alle Dateipfade unterhalb des Präfixes (rekursiv); Pagination erledigt der Provider. */
  list(prefix: string): Promise<string[]>;
  /** Namen der direkten Einträge (Ordner oder Dateien) unterhalb des Präfixes; [] wenn nicht vorhanden. */
  listChildren(prefix: string): Promise<string[]>;
  /** Bedingtes Schreiben: expectedRev null = darf noch nicht existieren; sonst Revision muss passen. */
  write(path: string, content: string, expectedRev: string | null): Promise<{ rev: string }>;
}

/** Wiederholbare Fehler: Rate-Limit, Serverfehler, Netzabbruch. Quota/Auth erfordern Nutzeraktion. */
export function isRetryable(error: unknown): error is ProviderError {
  return (
    error instanceof ProviderError &&
    (error.kind === 'rate-limit' || error.kind === 'server' || error.kind === 'network')
  );
}
