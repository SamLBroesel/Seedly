// Direkte Aufrufe der Dropbox API v2 per fetch. Bei HTTP 401 wird das Token einmal erneuert.

const rpcBase = 'https://api.dropboxapi.com/2';
const contentBase = 'https://content.dropboxapi.com/2';

export type DropboxErrorKind =
  | 'auth'
  | 'conflict' // 409 …/conflict/…: Pfad existiert bereits oder Revision veraltet
  | 'not-found' // 409 …/not_found/…
  | 'endpoint' // 409 sonstige fachliche Fehler
  | 'bad-request'
  | 'rate-limit'
  | 'server'
  | 'network'
  | 'other';

export class DropboxError extends Error {
  constructor(
    readonly kind: DropboxErrorKind,
    readonly status: number,
    readonly summary: string,
    readonly retryAfterSeconds: number | null = null,
    /** Strukturierter Fehler aus der Antwort (z. B. `correct_offset` bei Upload-Sitzungen). */
    readonly details: unknown = null,
  ) {
    super(summary);
    this.name = 'DropboxError';
  }
}

export function classifyDropboxError(status: number, summary: string): DropboxErrorKind {
  if (status === 0) return 'network';
  if (status === 401) return 'auth';
  if (status === 409) {
    if (/conflict/.test(summary)) return 'conflict';
    if (/not_found/.test(summary)) return 'not-found';
    return 'endpoint';
  }
  if (status === 400) return 'bad-request';
  if (status === 429) return 'rate-limit';
  if (status >= 500) return 'server';
  return 'other';
}

/** Dropbox-API-Arg steht im HTTP-Header: Nicht-ASCII-Zeichen müssen als \uXXXX maskiert werden. */
export function headerSafeJson(value: unknown): string {
  return JSON.stringify(value).replace(
    /[\u007f-\uffff]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

export interface DropboxMetadata {
  '.tag': 'file' | 'folder' | 'deleted';
  name: string;
  path_display?: string;
  id?: string;
  rev?: string;
  size?: number;
  server_modified?: string;
  content_hash?: string;
}

export interface DropboxAccount {
  account_id: string;
  email: string;
  name: { display_name: string };
}

export type WriteMode =
  { '.tag': 'add' } | { '.tag': 'overwrite' } | { '.tag': 'update'; update: string };

export interface TokenProvider {
  getAccessToken(): Promise<string>;
  refresh(reason: string): Promise<string>;
}

export class DropboxClient {
  constructor(
    private readonly tokens: TokenProvider,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    private readonly onTokenRetry: (summary: string) => void = () => undefined,
  ) {}

  getCurrentAccount(): Promise<DropboxAccount> {
    return this.rpc<DropboxAccount>('users/get_current_account', null);
  }

  createFolder(path: string): Promise<DropboxMetadata> {
    return this.rpc<{ metadata: DropboxMetadata }>('files/create_folder_v2', {
      path,
      autorename: false,
    }).then((result) => result.metadata);
  }

  getMetadata(path: string): Promise<DropboxMetadata> {
    return this.rpc<DropboxMetadata>('files/get_metadata', { path });
  }

  /** Listet einen Ordner vollständig und liefert den Cursor für spätere Änderungsabfragen. */
  async listFolder(
    path: string,
    recursive = false,
  ): Promise<{ entries: DropboxMetadata[]; cursor: string }> {
    let page = await this.rpc<ListPage>('files/list_folder', { path, recursive });
    const entries = [...page.entries];
    while (page.has_more) {
      page = await this.rpc<ListPage>('files/list_folder/continue', { cursor: page.cursor });
      entries.push(...page.entries);
    }
    return { entries, cursor: page.cursor };
  }

  /** Nur Änderungen seit dem Cursor (neue, geänderte, gelöschte Einträge). */
  async listChanges(cursor: string): Promise<{ entries: DropboxMetadata[]; cursor: string }> {
    const entries: DropboxMetadata[] = [];
    let page: ListPage;
    let next = cursor;
    do {
      page = await this.rpc<ListPage>('files/list_folder/continue', { cursor: next });
      entries.push(...page.entries);
      next = page.cursor;
    } while (page.has_more);
    return { entries, cursor: next };
  }

  upload(path: string, content: string, mode: WriteMode): Promise<DropboxMetadata> {
    return this.call(`${contentBase}/files/upload`, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': headerSafeJson({
          path,
          mode,
          autorename: false,
          mute: true,
          strict_conflict: true,
        }),
      },
      body: new TextEncoder().encode(content),
    }).then((response) => response.json() as Promise<DropboxMetadata>);
  }

  /** Inhalt und Metadaten (Revision); Metadaten aus dem Antwort-Header, falls lesbar. */
  async download(path: string): Promise<{ content: string; metadata: DropboxMetadata | null }> {
    const response = await this.call(`${contentBase}/files/download`, {
      headers: { 'Dropbox-API-Arg': headerSafeJson({ path }) },
    });
    const header = response.headers.get('Dropbox-API-Result');
    let metadata: DropboxMetadata | null = null;
    if (header) {
      try {
        metadata = JSON.parse(header) as DropboxMetadata;
      } catch {
        metadata = null;
      }
    }
    return { content: await response.text(), metadata };
  }

  /** Wiederaufnehmbarer Upload (P12): Sitzung öffnen, Teile anhängen, abschließen. */
  uploadSessionStart(): Promise<{ session_id: string }> {
    return this.call(`${contentBase}/files/upload_session/start`, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': headerSafeJson({ close: false }),
      },
      body: new Uint8Array(0),
    }).then((response) => response.json() as Promise<{ session_id: string }>);
  }

  async uploadSessionAppend(sessionId: string, offset: number, chunk: ArrayBuffer): Promise<void> {
    await this.call(`${contentBase}/files/upload_session/append_v2`, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': headerSafeJson({
          cursor: { session_id: sessionId, offset },
          close: false,
        }),
      },
      body: chunk,
    });
  }

  uploadSessionFinish(sessionId: string, offset: number, path: string): Promise<DropboxMetadata> {
    return this.call(`${contentBase}/files/upload_session/finish`, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': headerSafeJson({
          cursor: { session_id: sessionId, offset },
          commit: {
            path,
            mode: { '.tag': 'add' },
            autorename: false,
            mute: true,
            strict_conflict: true,
          },
        }),
      },
      body: new Uint8Array(0),
    }).then((response) => response.json() as Promise<DropboxMetadata>);
  }

  downloadBinary(path: string): Promise<ArrayBuffer> {
    return this.call(`${contentBase}/files/download`, {
      headers: { 'Dropbox-API-Arg': headerSafeJson({ path }) },
    }).then((response) => response.arrayBuffer());
  }

  downloadText(path: string): Promise<string> {
    return this.call(`${contentBase}/files/download`, {
      headers: { 'Dropbox-API-Arg': headerSafeJson({ path }) },
    }).then((response) => response.text());
  }

  private rpc<T>(endpoint: string, args: unknown): Promise<T> {
    return this.call(`${rpcBase}/${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    }).then((response) => response.json() as Promise<T>);
  }

  private async call(url: string, init: { headers: Record<string, string>; body?: BodyInit }) {
    const first = await this.send(url, init, await this.tokens.getAccessToken());
    if (first.status !== 401) return this.ensureOk(first);
    const { summary } = await readError(first);
    this.onTokenRetry(summary);
    const retried = await this.send(url, init, await this.tokens.refresh(`HTTP 401: ${summary}`));
    return this.ensureOk(retried);
  }

  private async send(
    url: string,
    init: { headers: Record<string, string>; body?: BodyInit },
    token: string,
  ) {
    try {
      return await this.fetchImpl(url, {
        method: 'POST',
        headers: { ...init.headers, Authorization: `Bearer ${token}` },
        ...(init.body === undefined ? {} : { body: init.body }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new DropboxError('network', 0, `Netzwerkfehler: ${message}`);
    }
  }

  private async ensureOk(response: Response): Promise<Response> {
    if (response.ok) return response;
    const { summary, details } = await readError(response);
    const retryAfter = response.headers.get('Retry-After');
    throw new DropboxError(
      classifyDropboxError(response.status, summary),
      response.status,
      summary,
      retryAfter === null ? null : Number(retryAfter),
      details,
    );
  }
}

interface ListPage {
  entries: DropboxMetadata[];
  cursor: string;
  has_more: boolean;
}

async function readError(response: Response): Promise<{ summary: string; details: unknown }> {
  const text = await response.text().catch(() => '');
  try {
    const body = JSON.parse(text) as { error_summary?: string; error?: unknown };
    return {
      summary: body.error_summary ?? (text || response.statusText),
      details: body.error ?? null,
    };
  } catch {
    return { summary: text || response.statusText, details: null };
  }
}

/** Sucht `correct_offset` im strukturierten Fehler (append: direkt, finish: unter lookup_failed). */
export function correctOffsetOf(details: unknown): number | null {
  if (!details || typeof details !== 'object') return null;
  for (const [key, value] of Object.entries(details)) {
    if (key === 'correct_offset' && typeof value === 'number') return value;
    const nested = correctOffsetOf(value);
    if (nested !== null) return nested;
  }
  return null;
}
