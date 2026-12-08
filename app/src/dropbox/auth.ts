import { sessionKeys, storageKeys } from '../storageKeys';
import { createCodeChallenge, createCodeVerifier, createState } from './pkce';
import { dropboxReturnHash, rememberDropboxReturn, type DropboxRedirect } from './redirect';

const authorizeUrl = 'https://www.dropbox.com/oauth2/authorize';
const tokenUrl = 'https://api.dropboxapi.com/oauth2/token';
const revokeUrl = 'https://api.dropboxapi.com/2/auth/token/revoke';
const storedAuthKey = storageKeys.dropboxAuth;
const pendingLoginKey = sessionKeys.dropboxPending;
const refreshMarginMs = 60_000;
const simulatedExpiredToken = 'simuliert-abgelaufenes-token';

export type DropboxAuthState =
  | { status: 'disconnected' }
  | { status: 'connecting' }
  | { status: 'connected'; accountId: string; accessExpiresAt: number | null };

export type DropboxAuthEvent =
  | { type: 'connected'; accountId: string; expiresInSeconds: number; scopes: string }
  | { type: 'refreshed'; expiresInSeconds: number; reason: string }
  | { type: 'error'; code: string; description: string }
  | { type: 'expiry-simulated' }
  | { type: 'disconnected'; revoked: boolean };

interface StoredAuth {
  refreshToken: string;
  accountId: string;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  account_id?: string;
  scope?: string;
}

export class DropboxAuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DropboxAuthError';
  }
}

/**
 * Dropbox-Anmeldung mit PKCE: kein Client-Secret, langlebiges Refresh-Token.
 * Das Refresh-Token liegt im localStorage (Browser ist kein sicherer Geheimnisspeicher, siehe
 * SEEDLY-SECURITY); das kurzlebige Access-Token nur im Arbeitsspeicher.
 */
export class DropboxSession {
  private state: DropboxAuthState;
  private accessToken: string | null = null;
  private refreshInFlight: Promise<string> | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly eventListeners = new Set<(event: DropboxAuthEvent) => void>();

  constructor(
    private readonly appKey: string,
    private readonly redirectUri: string,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    private readonly persistent: Storage = localStorage,
    private readonly session: Storage = sessionStorage,
  ) {
    const stored = this.readStoredAuth();
    this.state = stored
      ? { status: 'connected', accountId: stored.accountId, accessExpiresAt: null }
      : { status: 'disconnected' };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): DropboxAuthState => this.state;

  onAuthEvent = (listener: (event: DropboxAuthEvent) => void) => {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  };

  /** Erzeugt die Anmelde-URL und merkt Verifier/State für den Rücksprung. */
  async createAuthorizeUrl(): Promise<string> {
    const verifier = createCodeVerifier();
    const state = createState();
    this.session.setItem(pendingLoginKey, JSON.stringify({ verifier, state }));
    const params = new URLSearchParams({
      client_id: this.appKey,
      response_type: 'code',
      code_challenge: await createCodeChallenge(verifier),
      code_challenge_method: 'S256',
      token_access_type: 'offline',
      redirect_uri: this.redirectUri,
      state,
    });
    return `${authorizeUrl}?${params.toString()}`;
  }

  /** Startet die Anmeldung; nach dem Rücksprung öffnet die App `returnHash`. */
  async startLogin(returnHash: string = dropboxReturnHash): Promise<void> {
    this.setState({ status: 'connecting' });
    rememberDropboxReturn(returnHash, this.session);
    window.location.assign(await this.createAuthorizeUrl());
  }

  /** Verarbeitet den Rücksprung von Dropbox (Code gegen Tokens tauschen). */
  async completeLogin(redirect: DropboxRedirect): Promise<void> {
    const pending = this.takePendingLogin();
    if (redirect.error) {
      this.emitError(redirect.error, redirect.errorDescription ?? '');
      return;
    }
    if (!pending || !redirect.code || redirect.state !== pending.state) {
      this.emitError('state_mismatch', 'Rücksprung passt nicht zur gestarteten Anmeldung');
      return;
    }
    try {
      const token = await this.tokenRequest({
        grant_type: 'authorization_code',
        code: redirect.code,
        code_verifier: pending.verifier,
        redirect_uri: this.redirectUri,
      });
      if (!token.refresh_token || !token.account_id) {
        throw new DropboxAuthError('no_refresh_token', 'Antwort ohne Refresh-Token');
      }
      this.persistent.setItem(
        storedAuthKey,
        JSON.stringify({ refreshToken: token.refresh_token, accountId: token.account_id }),
      );
      this.acceptAccessToken(token, token.account_id);
      this.emit({
        type: 'connected',
        accountId: token.account_id,
        expiresInSeconds: token.expires_in,
        scopes: token.scope ?? '',
      });
    } catch (error) {
      this.handleAuthFailure(error);
    }
  }

  /** Gültiges Access-Token; erneuert es bei Bedarf automatisch mit dem Refresh-Token. */
  async getAccessToken(): Promise<string> {
    if (this.state.status !== 'connected') {
      throw new DropboxAuthError('not_connected', 'Nicht mit Dropbox verbunden');
    }
    const expiresAt = this.state.accessExpiresAt;
    if (this.accessToken && expiresAt !== null && expiresAt - Date.now() > refreshMarginMs) {
      return this.accessToken;
    }
    return this.refresh('Access-Token fehlt oder läuft ab');
  }

  /** Erneuert das Access-Token; parallele Aufrufe teilen sich eine Anfrage. */
  refresh(reason: string): Promise<string> {
    this.refreshInFlight ??= this.performRefresh(reason).finally(() => {
      this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  /** P05-Gegenstück: ungültiges Access-Token setzen; der nächste Aufruf liefert 401. */
  simulateExpiry(): void {
    if (this.state.status !== 'connected') return;
    this.accessToken = simulatedExpiredToken;
    this.setState({ ...this.state, accessExpiresAt: Date.now() + 3_600_000 });
    this.emit({ type: 'expiry-simulated' });
  }

  async disconnect(): Promise<void> {
    let revoked = false;
    try {
      const token =
        this.accessToken && this.accessToken !== simulatedExpiredToken
          ? this.accessToken
          : await this.refresh('Widerruf').catch(() => null);
      if (token) {
        const response = await this.fetchImpl(revokeUrl, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        revoked = response.ok;
      }
    } finally {
      this.clear();
      this.emit({ type: 'disconnected', revoked });
    }
  }

  private async performRefresh(reason: string): Promise<string> {
    const stored = this.readStoredAuth();
    if (!stored) throw new DropboxAuthError('not_connected', 'Kein Refresh-Token gespeichert');
    try {
      const token = await this.tokenRequest({
        grant_type: 'refresh_token',
        refresh_token: stored.refreshToken,
      });
      this.acceptAccessToken(token, stored.accountId);
      this.emit({ type: 'refreshed', expiresInSeconds: token.expires_in, reason });
      return token.access_token;
    } catch (error) {
      this.handleAuthFailure(error);
      throw error;
    }
  }

  private async tokenRequest(fields: Record<string, string>): Promise<TokenResponse> {
    let response: Response;
    try {
      response = await this.fetchImpl(tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ ...fields, client_id: this.appKey }).toString(),
      });
    } catch (error) {
      throw new DropboxAuthError('network', error instanceof Error ? error.message : String(error));
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        error_description?: string;
      };
      throw new DropboxAuthError(
        body.error ?? `http_${response.status}`,
        body.error_description ?? response.statusText,
      );
    }
    return (await response.json()) as TokenResponse;
  }

  private acceptAccessToken(token: TokenResponse, accountId: string): void {
    this.accessToken = token.access_token;
    this.setState({
      status: 'connected',
      accountId,
      accessExpiresAt: Date.now() + token.expires_in * 1000,
    });
  }

  /** Ungültiges Refresh-Token (z. B. App-Zugriff in Dropbox entfernt) beendet die Verbindung. */
  private handleAuthFailure(error: unknown): void {
    if (error instanceof DropboxAuthError) {
      this.emitError(error.code, error.message);
      if (error.code === 'invalid_grant') this.clear();
      else if (this.state.status === 'connecting') this.setState({ status: 'disconnected' });
    } else {
      this.emitError('unknown', String(error));
    }
  }

  private emitError(code: string, description: string): void {
    if (this.state.status === 'connecting') this.setState({ status: 'disconnected' });
    this.emit({ type: 'error', code, description });
  }

  private clear(): void {
    this.accessToken = null;
    this.persistent.removeItem(storedAuthKey);
    this.setState({ status: 'disconnected' });
  }

  private readStoredAuth(): StoredAuth | null {
    try {
      const parsed = JSON.parse(this.persistent.getItem(storedAuthKey) ?? 'null') as unknown;
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof (parsed as StoredAuth).refreshToken === 'string' &&
        typeof (parsed as StoredAuth).accountId === 'string'
      ) {
        return parsed as StoredAuth;
      }
    } catch {
      // ungültiger Eintrag: wie nicht verbunden behandeln
    }
    return null;
  }

  private takePendingLogin(): { verifier: string; state: string } | null {
    const stored = this.session.getItem(pendingLoginKey);
    this.session.removeItem(pendingLoginKey);
    try {
      return stored ? (JSON.parse(stored) as { verifier: string; state: string }) : null;
    } catch {
      return null;
    }
  }

  private emit(event: DropboxAuthEvent): void {
    this.eventListeners.forEach((listener) => listener(event));
  }

  private setState(next: DropboxAuthState): void {
    this.state = next;
    this.listeners.forEach((listener) => listener());
  }
}
