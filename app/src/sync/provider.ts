// Provider-neutrale Schnittstelle (A10, aus Phase 0). Implementierungen: FakeProvider (Tests),
// DropboxProvider; später Google Drive gegen dieselben Vertragstests. Pfade sind relativ zum
// Seedly-Wurzelordner des Providers. Binärinhalte (Fotos, 0.2, D7) über wiederaufnehmbare
// Upload-Sitzungen (aus Phase 0, P12).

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

/** Wiederaufnahme: Der Provider kennt einen anderen bestätigten Versatz als der Aufrufer. */
export class UploadOffsetError extends ProviderError {
  readonly correctOffset: number;
  constructor(correctOffset: number) {
    super('conflict', `Upload-Versatz abweichend, richtig: ${correctOffset}`);
    this.name = 'UploadOffsetError';
    this.correctOffset = correctOffset;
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

  // ---------- Binärinhalte (Fotos, P12) ----------
  /** Neue Upload-Sitzung; die Kennung wird lokal gespeichert, um nach Abbruch fortzusetzen. */
  startUpload(): Promise<string>;
  /**
   * Hängt einen Teil an. Passt `offset` nicht (z. B. Antwort ging verloren), wirft der Provider
   * `UploadOffsetError` mit dem bestätigten Versatz; abgelaufene Sitzung: `not-found`.
   */
  appendUpload(sessionId: string, offset: number, chunk: ArrayBuffer): Promise<void>;
  /** Schließt ab und legt die Datei an; existiert sie schon (gleicher Hash = gleicher Inhalt): `exists`. */
  finishUpload(sessionId: string, offset: number, path: string): Promise<'created' | 'exists'>;
  /** Binärinhalt lesen; null, wenn (noch) nicht vorhanden. */
  readBinary(path: string): Promise<ArrayBuffer | null>;
}

/** Wiederholbare Fehler: Rate-Limit, Serverfehler, Netzabbruch. Quota/Auth erfordern Nutzeraktion. */
export function isRetryable(error: unknown): error is ProviderError {
  return (
    error instanceof ProviderError &&
    (error.kind === 'rate-limit' || error.kind === 'server' || error.kind === 'network')
  );
}
