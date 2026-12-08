// Simulierte Dropbox-HTTP-API für Tests (nur die vom DropboxProvider genutzten Endpunkte).
// Verhalten nach Dropbox-Doku und Spike-Ergebnissen: Pfade ohne Groß-/Kleinschreibung,
// `add` → 409 path/conflict, `update` mit veralteter Revision → 409, Ordner implizit,
// Upload-Sitzungen mit `incorrect_offset` (bestätigter Versatz im Fehler).

interface FakeFile {
  pathDisplay: string;
  data: Uint8Array;
  rev: string;
}

export class FakeDropboxServer {
  private readonly files = new Map<string, FakeFile>();
  private readonly sessions = new Map<string, number[]>();
  private revCounter = 0;
  private sessionCounter = 0;
  /** Einträge je Seite beim Auflisten (klein, um Pagination zu prüfen). */
  pageSize = 2;
  /** Nächste Antworten mit diesem HTTP-Status (z. B. 429, 500, 507). */
  readonly failures: { status: number; summary: string; retryAfter?: number }[] = [];

  readonly fetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const endpoint = url.replace(/^https:\/\/(api|content)\.dropboxapi\.com\/2\//, '');
    const headers = new Headers(init?.headers);
    const failure = this.failures.shift();
    if (failure) {
      return json(
        { error_summary: failure.summary },
        failure.status,
        failure.retryAfter === undefined ? {} : { 'Retry-After': String(failure.retryAfter) },
      );
    }
    const arg = JSON.parse(headers.get('Dropbox-API-Arg') ?? '{}') as Record<string, unknown>;
    const body = await bodyBytes(init?.body);
    const rpc = () => JSON.parse(new TextDecoder().decode(body)) as Record<string, unknown>;
    switch (endpoint) {
      case 'files/upload':
        return this.upload(arg as unknown as UploadArg, body);
      case 'files/download':
        return this.download((arg as { path: string }).path);
      case 'files/list_folder':
        return this.listFolder(rpc() as unknown as ListArg);
      case 'files/list_folder/continue':
        return this.listContinue((rpc() as { cursor: string }).cursor);
      case 'files/get_metadata': {
        const file = this.files.get((rpc() as { path: string }).path.toLowerCase());
        return file ? json(this.metadata(file)) : notFound();
      }
      case 'files/upload_session/start': {
        this.sessionCounter += 1;
        const id = `sitzung-${this.sessionCounter}`;
        this.sessions.set(id, [...body]);
        return json({ session_id: id });
      }
      case 'files/upload_session/append_v2': {
        const cursor = (arg as unknown as SessionArg).cursor;
        const bytes = this.sessions.get(cursor.session_id);
        if (!bytes)
          return json({ error_summary: 'not_found/..', error: { '.tag': 'not_found' } }, 409);
        if (bytes.length !== cursor.offset) return incorrectOffset(bytes.length, false);
        for (const byte of body) bytes.push(byte);
        return json(null);
      }
      case 'files/upload_session/finish': {
        const { cursor, commit } = arg as unknown as SessionArg & { commit: UploadArg };
        const bytes = this.sessions.get(cursor.session_id);
        if (!bytes) {
          return json(
            {
              error_summary: 'lookup_failed/not_found/..',
              error: { '.tag': 'lookup_failed', lookup_failed: { '.tag': 'not_found' } },
            },
            409,
          );
        }
        if (bytes.length !== cursor.offset) return incorrectOffset(bytes.length, true);
        this.sessions.delete(cursor.session_id);
        for (const byte of body) bytes.push(byte);
        return this.upload(commit, Uint8Array.from(bytes));
      }
      default:
        return json({ error_summary: `unbekannter Endpunkt ${endpoint}` }, 400);
    }
  };

  get openSessions(): number {
    return this.sessions.size;
  }

  /** Alle Upload-Sitzungen verfallen lassen (Dropbox: nach etwa einer Woche). */
  expireSessions(): void {
    this.sessions.clear();
  }

  /** Gespeicherter Inhalt (Pfad ohne Groß-/Kleinschreibung), z. B. zum Verfälschen in Tests. */
  fileData(path: string): Uint8Array | undefined {
    return this.files.get(path.toLowerCase())?.data;
  }

  private upload(arg: UploadArg, data: Uint8Array): Response {
    const key = arg.path.toLowerCase();
    const existing = this.files.get(key);
    const mode = arg.mode['.tag'];
    if (mode === 'add' && existing) return conflict();
    if (mode === 'update' && existing?.rev !== (arg.mode as { update: string }).update) {
      return conflict();
    }
    this.revCounter += 1;
    const file = { pathDisplay: arg.path, data, rev: `0${this.revCounter.toString(16)}a` };
    this.files.set(key, file);
    return json(this.metadata(file));
  }

  private download(path: string): Response {
    const file = this.files.get(path.toLowerCase());
    if (!file) return notFound();
    return new Response(file.data.slice(), {
      status: 200,
      headers: { 'Dropbox-API-Result': JSON.stringify(this.metadata(file)) },
    });
  }

  private listFolder(arg: ListArg): Response {
    const prefix = `${arg.path.toLowerCase()}/`;
    const entries: object[] = [];
    const folders = new Map<string, string>();
    for (const [key, file] of this.files) {
      if (!key.startsWith(prefix)) continue;
      const rest = file.pathDisplay.slice(prefix.length).split('/');
      // Implizite Ordner wie bei Dropbox mitliefern.
      for (let depth = 1; depth < rest.length; depth += 1) {
        if (!arg.recursive && depth > 1) break;
        const folderDisplay = `${file.pathDisplay.slice(0, prefix.length)}${rest.slice(0, depth).join('/')}`;
        folders.set(folderDisplay.toLowerCase(), folderDisplay);
      }
      if (arg.recursive || rest.length === 1) entries.push(this.metadata(file));
    }
    if (entries.length === 0 && folders.size === 0) return notFound();
    const all = [
      ...[...folders.values()].map((path) => ({
        '.tag': 'folder',
        name: path.split('/').at(-1),
        path_display: path,
      })),
      ...entries,
    ];
    return this.page(all, 0);
  }

  private listContinue(cursor: string): Response {
    const { entries, offset } = JSON.parse(atob(cursor)) as { entries: object[]; offset: number };
    return this.page(entries, offset);
  }

  private page(entries: object[], offset: number): Response {
    const next = offset + this.pageSize;
    return json({
      entries: entries.slice(offset, next),
      cursor: btoa(JSON.stringify({ entries, offset: next })),
      has_more: next < entries.length,
    });
  }

  private metadata(file: FakeFile) {
    return {
      '.tag': 'file',
      name: file.pathDisplay.split('/').at(-1),
      path_display: file.pathDisplay,
      rev: file.rev,
      size: file.data.length,
    };
  }
}

interface UploadArg {
  path: string;
  mode: { '.tag': 'add' | 'overwrite' | 'update'; update?: string };
}

interface SessionArg {
  cursor: { session_id: string; offset: number };
}

interface ListArg {
  path: string;
  recursive: boolean;
}

async function bodyBytes(body: BodyInit | null | undefined): Promise<Uint8Array> {
  if (body === null || body === undefined) return new Uint8Array(0);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

function json(value: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function conflict(): Response {
  return json({ error_summary: 'path/conflict/file/..' }, 409);
}

function notFound(): Response {
  return json({ error_summary: 'path/not_found/..' }, 409);
}

function incorrectOffset(correct: number, lookup: boolean): Response {
  const inner = { '.tag': 'incorrect_offset', correct_offset: correct };
  return json(
    {
      error_summary: `${lookup ? 'lookup_failed/' : ''}incorrect_offset/..`,
      error: lookup ? { '.tag': 'lookup_failed', lookup_failed: inner } : inner,
    },
    409,
  );
}
