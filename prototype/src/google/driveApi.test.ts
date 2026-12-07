import { describe, expect, it, vi } from 'vitest';
import {
  buildMultipartBody,
  childrenQuery,
  classifyDriveError,
  DriveClient,
  DriveError,
} from './driveApi';

describe('classifyDriveError', () => {
  it.each([
    [0, '', 'network'],
    [401, 'authError', 'auth'],
    [403, 'insufficientPermissions', 'forbidden'],
    [403, 'userRateLimitExceeded', 'rate-limit'],
    [429, '', 'rate-limit'],
    [404, 'notFound', 'not-found'],
    [409, 'duplicate', 'conflict'],
    [503, '', 'server'],
    [400, 'badRequest', 'other'],
  ] as const)('%i/%s → %s', (status, reason, kind) => {
    expect(classifyDriveError(status, reason)).toBe(kind);
  });
});

describe('childrenQuery', () => {
  it('maskiert Anführungszeichen und Backslashes', () => {
    expect(childrenQuery("a'b\\c")).toBe("'a\\'b\\\\c' in parents and trashed = false");
  });
});

describe('buildMultipartBody', () => {
  it('enthält Metadaten, Inhalt und Abschlussgrenze', () => {
    const body = buildMultipartBody({ name: 'x.json' }, '{"a":1}', 'B');
    expect(body).toBe(
      '--B\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"x.json"}\r\n' +
        '--B\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"a":1}\r\n--B--\r\n',
    );
  });
});

describe('DriveClient', () => {
  it('sendet das Token nur im Authorization-Header', async () => {
    const fetchMock = vi.fn(async () => Response.json({ user: { permissionId: 'p1' } }));
    const client = new DriveClient(() => 'token-123', fetchMock);
    await client.getUser();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('token-123');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer token-123');
  });

  it('wirft ohne Anmeldung einen auth-Fehler, ohne Netzaufruf', async () => {
    const fetchMock = vi.fn();
    const client = new DriveClient(() => null, fetchMock);
    await expect(client.getUser()).rejects.toMatchObject({ kind: 'auth' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('übersetzt Drive-Fehlerantworten', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(
        { error: { message: 'File not found: x', errors: [{ reason: 'notFound' }] } },
        { status: 404 },
      ),
    );
    const client = new DriveClient(() => 't', fetchMock);
    const error = await client.getFile('x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DriveError);
    expect(error).toMatchObject({ kind: 'not-found', status: 404, reason: 'notFound' });
  });

  it('meldet Netzwerkfehler als wiederholbar', async () => {
    const client = new DriveClient(
      () => 't',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const error = (await client.getUser().catch((e: unknown) => e)) as DriveError;
    expect(error.kind).toBe('network');
    expect(error.retryable).toBe(true);
  });

  it('folgt der Paginierung beim Auflisten', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ files: [{ id: '1' }], nextPageToken: 'n' }))
      .mockResolvedValueOnce(Response.json({ files: [{ id: '2' }] }));
    const client = new DriveClient(() => 't', fetchMock);
    const files = await client.listChildren('folder');
    expect(files.map((file) => file.id)).toEqual(['1', '2']);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('pageToken=n');
  });
});
