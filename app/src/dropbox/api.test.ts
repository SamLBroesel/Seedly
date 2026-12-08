import { describe, expect, it, vi } from 'vitest';
import { classifyDropboxError, DropboxClient, headerSafeJson, type TokenProvider } from './api';

function tokens(): TokenProvider & { refresh: ReturnType<typeof vi.fn> } {
  return {
    getAccessToken: vi.fn(async () => 'alt'),
    refresh: vi.fn(async () => 'neu'),
  };
}

describe('classifyDropboxError', () => {
  it.each([
    [401, 'expired_access_token/', 'auth'],
    [409, 'path/conflict/file/..', 'conflict'],
    [409, 'path/not_found/..', 'not-found'],
    [409, 'path/malformed_path/', 'endpoint'],
    [400, 'Error in call', 'bad-request'],
    [429, 'too_many_requests/', 'rate-limit'],
    [503, '', 'server'],
    [0, '', 'network'],
  ] as const)('%i %s → %s', (status, summary, kind) => {
    expect(classifyDropboxError(status, summary)).toBe(kind);
  });
});

describe('headerSafeJson', () => {
  it('maskiert Umlaute für den HTTP-Header', () => {
    expect(headerSafeJson({ path: '/Gärten' })).toBe('{"path":"/G\\u00e4rten"}');
  });
});

describe('DropboxClient', () => {
  it('erneuert das Token nach HTTP 401 einmal und wiederholt den Aufruf', async () => {
    const provider = tokens();
    const onRetry = vi.fn();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ error_summary: 'expired_access_token/' }, { status: 401 }),
      )
      .mockResolvedValueOnce(Response.json({ account_id: 'dbid:1' }));
    const client = new DropboxClient(provider, fetchMock, onRetry);

    await expect(client.getCurrentAccount()).resolves.toMatchObject({ account_id: 'dbid:1' });
    expect(provider.refresh).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledWith('expired_access_token/');
    const retryInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect((retryInit.headers as Record<string, string>).Authorization).toBe('Bearer neu');
  });

  it('wiederholt höchstens einmal', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ error_summary: 'invalid_access_token/' }, { status: 401 }),
    );
    const client = new DropboxClient(tokens(), fetchMock);
    await expect(client.getCurrentAccount()).rejects.toMatchObject({ kind: 'auth' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('meldet Konflikte beim Upload mit error_summary', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ error_summary: 'path/conflict/file/...' }, { status: 409 }),
    );
    const client = new DropboxClient(tokens(), fetchMock);
    await expect(client.upload('/a.json', '{}', { '.tag': 'add' })).rejects.toMatchObject({
      kind: 'conflict',
      status: 409,
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string> },
    ];
    expect(JSON.parse(init.headers['Dropbox-API-Arg'] ?? '')).toMatchObject({
      path: '/a.json',
      mode: { '.tag': 'add' },
      autorename: false,
    });
  });

  it('liest Retry-After bei Rate-Limit', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response('{"error_summary":"too_many_requests/"}', {
          status: 429,
          headers: { 'Retry-After': '7' },
        }),
    );
    const client = new DropboxClient(tokens(), fetchMock);
    await expect(client.getMetadata('/x')).rejects.toMatchObject({
      kind: 'rate-limit',
      retryAfterSeconds: 7,
    });
  });

  it('folgt has_more beim Auflisten und liefert den letzten Cursor', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ entries: [{ name: 'a' }], cursor: 'c1', has_more: true }),
      )
      .mockResolvedValueOnce(
        Response.json({ entries: [{ name: 'b' }], cursor: 'c2', has_more: false }),
      );
    const client = new DropboxClient(tokens(), fetchMock);
    const result = await client.listFolder('/ordner');
    expect(result.entries.map((entry) => entry.name)).toEqual(['a', 'b']);
    expect(result.cursor).toBe('c2');
  });
});
