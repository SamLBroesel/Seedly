import { describe, expect, it, vi } from 'vitest';
import { DropboxSession, type DropboxAuthEvent } from './auth';

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

const redirectUri = 'https://example.test/Seedly/';

function setup(fetchImpl: typeof fetch, persistent = new MemoryStorage()) {
  const session = new DropboxSession(
    'app-key',
    redirectUri,
    fetchImpl,
    persistent,
    new MemoryStorage(),
  );
  const events: DropboxAuthEvent[] = [];
  session.onAuthEvent((event) => events.push(event));
  return { session, events, persistent };
}

async function stateFrom(session: DropboxSession) {
  const url = new URL(await session.createAuthorizeUrl());
  return url.searchParams;
}

describe('DropboxSession', () => {
  it('baut die Anmelde-URL mit PKCE, Offline-Zugriff und ohne Secret', async () => {
    const { session } = setup(vi.fn());
    const params = await stateFrom(session);
    expect(params.get('client_id')).toBe('app-key');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('token_access_type')).toBe('offline');
    expect(params.get('redirect_uri')).toBe(redirectUri);
    expect([...params.keys()]).not.toContain('client_secret');
  });

  it('tauscht den Code und speichert nur das Refresh-Token dauerhaft', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        access_token: 'sl.A',
        expires_in: 14400,
        refresh_token: 'R',
        account_id: 'dbid:1',
      }),
    );
    const { session, events, persistent } = setup(fetchMock);
    const state = (await stateFrom(session)).get('state');
    await session.completeLogin({ code: 'C', state, error: null, errorDescription: null });

    const body = new URLSearchParams(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    );
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code_verifier')).toMatch(/^[A-Za-z0-9_-]{43,}$/);
    expect(body.has('client_secret')).toBe(false);
    expect(persistent.getItem('seedly.app.dropbox.auth')).toBe(
      '{"refreshToken":"R","accountId":"dbid:1"}',
    );
    expect(persistent.getItem('seedly.app.dropbox.auth')).not.toContain('sl.A');
    expect(session.getState()).toMatchObject({ status: 'connected', accountId: 'dbid:1' });
    expect(events[0]).toMatchObject({ type: 'connected' });
    await expect(session.getAccessToken()).resolves.toBe('sl.A');
  });

  it('lehnt einen Rücksprung mit falschem State ab', async () => {
    const fetchMock = vi.fn();
    const { session, events } = setup(fetchMock);
    await stateFrom(session);
    await session.completeLogin({ code: 'C', state: 'fremd', error: null, errorDescription: null });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(events[0]).toMatchObject({ type: 'error', code: 'state_mismatch' });
  });

  it('meldet einen Abbruch durch den Nutzer', async () => {
    const { session, events } = setup(vi.fn());
    await stateFrom(session);
    await session.completeLogin({
      code: null,
      state: 's',
      error: 'access_denied',
      errorDescription: 'denied',
    });
    expect(events[0]).toMatchObject({ type: 'error', code: 'access_denied' });
    expect(session.getState().status).toBe('disconnected');
  });

  it('erneuert nach Neustart das Access-Token mit dem gespeicherten Refresh-Token', async () => {
    const persistent = new MemoryStorage();
    persistent.setItem('seedly.app.dropbox.auth', '{"refreshToken":"R","accountId":"dbid:1"}');
    const fetchMock = vi.fn(async () => Response.json({ access_token: 'sl.B', expires_in: 14400 }));
    const { session, events } = setup(fetchMock, persistent);

    const [first, second] = await Promise.all([session.getAccessToken(), session.getAccessToken()]);
    expect(first).toBe('sl.B');
    expect(second).toBe('sl.B');
    expect(fetchMock).toHaveBeenCalledTimes(1); // parallele Aufrufe teilen sich die Erneuerung
    expect(events[0]).toMatchObject({ type: 'refreshed' });
  });

  it('trennt bei ungültigem Refresh-Token (Zugriff in Dropbox entfernt)', async () => {
    const persistent = new MemoryStorage();
    persistent.setItem('seedly.app.dropbox.auth', '{"refreshToken":"R","accountId":"dbid:1"}');
    const fetchMock = vi.fn(async () =>
      Response.json(
        { error: 'invalid_grant', error_description: 'refresh token is invalid' },
        { status: 400 },
      ),
    );
    const { session, events } = setup(fetchMock, persistent);
    await expect(session.getAccessToken()).rejects.toMatchObject({ code: 'invalid_grant' });
    expect(session.getState().status).toBe('disconnected');
    expect(persistent.getItem('seedly.app.dropbox.auth')).toBeNull();
    expect(events[0]).toMatchObject({ type: 'error', code: 'invalid_grant' });
  });
});
