// Direkte Aufrufe der Drive REST API v3 per fetch (kein gapi.client).
// Antworten werden nicht vollständig protokolliert; Tokens erscheinen nie in Fehlern.

const apiBase = 'https://www.googleapis.com/drive/v3';
const uploadBase = 'https://www.googleapis.com/upload/drive/v3';
export const folderMimeType = 'application/vnd.google-apps.folder';

export type DriveErrorKind =
  | 'auth' // 401: Token ungültig/abgelaufen
  | 'forbidden' // 403 ohne Rate-Limit: fehlende Rechte/Scope
  | 'not-found' // 404: existiert nicht ODER App hat keinen Zugriff (drive.file)
  | 'conflict' // 409: z. B. vorab vergebene ID bereits verwendet
  | 'rate-limit' // 429 oder 403 rateLimitExceeded
  | 'server' // 5xx
  | 'network' // keine Antwort
  | 'other';

export class DriveError extends Error {
  constructor(
    readonly kind: DriveErrorKind,
    readonly status: number,
    readonly reason: string,
    message: string,
  ) {
    super(message);
    this.name = 'DriveError';
  }

  get retryable(): boolean {
    return this.kind === 'rate-limit' || this.kind === 'server' || this.kind === 'network';
  }
}

export function classifyDriveError(status: number, reason: string): DriveErrorKind {
  if (status === 0) return 'network';
  if (status === 401) return 'auth';
  if (status === 429) return 'rate-limit';
  if (status === 403 && /rateLimitExceeded|userRateLimitExceeded/.test(reason)) return 'rate-limit';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 409) return 'conflict';
  if (status >= 500) return 'server';
  return 'other';
}

/** Abfrage für direkte Kinder eines Ordners; Anführungszeichen und Backslashes werden maskiert. */
export function childrenQuery(folderId: string): string {
  const escaped = folderId.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `'${escaped}' in parents and trashed = false`;
}

/** multipart/related-Body für Metadaten + JSON-Inhalt in einem Upload-Aufruf. */
export function buildMultipartBody(
  metadata: Record<string, unknown>,
  content: string,
  boundary: string,
): string {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    content,
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

export interface DriveUser {
  displayName: string;
  emailAddress: string;
  permissionId: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  createdTime?: string;
  ownedByMe?: boolean;
  lastModifyingUser?: { permissionId?: string };
  capabilities?: {
    canEdit?: boolean;
    canAddChildren?: boolean;
    canListChildren?: boolean;
  };
}

export class DriveClient {
  constructor(
    private readonly getAccessToken: () => string | null,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {}

  getUser(): Promise<DriveUser> {
    return this.json<{ user: DriveUser }>(
      `${apiBase}/about?fields=user(displayName,emailAddress,permissionId)`,
    ).then((response) => response.user);
  }

  createFolder(name: string): Promise<DriveFile> {
    return this.json<DriveFile>(`${apiBase}/files?fields=${fileFields}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: folderMimeType }),
    });
  }

  getFile(fileId: string): Promise<DriveFile> {
    return this.json<DriveFile>(
      `${apiBase}/files/${encodeURIComponent(fileId)}?fields=${fileFields}`,
    );
  }

  async listChildren(folderId: string): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: childrenQuery(folderId),
        fields: `nextPageToken,files(${fileFields})`,
        pageSize: '100',
        orderBy: 'createdTime',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const page = await this.json<{ files: DriveFile[]; nextPageToken?: string }>(
        `${apiBase}/files?${params.toString()}`,
      );
      files.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  readText(fileId: string): Promise<string> {
    return this.request(`${apiBase}/files/${encodeURIComponent(fileId)}?alt=media`).then(
      (response) => response.text(),
    );
  }

  /** Vorab vergebene IDs ermöglichen idempotente Uploads (Wiederholung mit gleicher ID). */
  generateId(): Promise<string> {
    return this.json<{ ids: string[] }>(
      `${apiBase}/files/generateIds?count=1&space=drive&type=files`,
    ).then((response) => {
      const id = response.ids[0];
      if (!id) throw new DriveError('other', 200, 'noIds', 'generateIds lieferte keine ID');
      return id;
    });
  }

  createJsonFile(params: {
    id: string;
    name: string;
    parentId: string;
    content: string;
  }): Promise<DriveFile> {
    const boundary = `seedly-${crypto.randomUUID()}`;
    const body = buildMultipartBody(
      {
        id: params.id,
        name: params.name,
        mimeType: 'application/json',
        parents: [params.parentId],
      },
      params.content,
      boundary,
    );
    return this.json<DriveFile>(`${uploadBase}/files?uploadType=multipart&fields=${fileFields}`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
  }

  private async json<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await this.request(url, init);
    return (await response.json()) as T;
  }

  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    const token = this.getAccessToken();
    if (!token) throw new DriveError('auth', 401, 'notSignedIn', 'Nicht angemeldet');
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    let response: Response;
    try {
      response = await this.fetchImpl(url, { ...init, headers });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new DriveError('network', 0, 'network', `Netzwerkfehler: ${message}`);
    }
    if (response.ok) return response;
    const { reason, message } = await readErrorBody(response);
    throw new DriveError(
      classifyDriveError(response.status, reason),
      response.status,
      reason,
      message,
    );
  }
}

const fileFields =
  'id,name,mimeType,createdTime,ownedByMe,lastModifyingUser(permissionId),capabilities(canEdit,canAddChildren,canListChildren)';

async function readErrorBody(response: Response): Promise<{ reason: string; message: string }> {
  try {
    const body = (await response.json()) as {
      error?: { message?: string; errors?: { reason?: string }[] };
    };
    return {
      reason: body.error?.errors?.[0]?.reason ?? '',
      message: body.error?.message ?? response.statusText,
    };
  } catch {
    return { reason: '', message: response.statusText };
  }
}
