import { driveFileScope } from './config';
import { loadScript } from './loadScript';

export type AuthState =
  | { status: 'signed-out' }
  | { status: 'pending' }
  | { status: 'signed-in'; expiresAt: number; scopeGranted: boolean }
  | { status: 'reauth-required'; reason: string };

export type AuthEvent =
  | { type: 'granted'; scopeGranted: boolean; expiresInSeconds: number }
  | { type: 'error'; code: string; description: string }
  | { type: 'revoked' }
  | { type: 'expiry-simulated' };

const gisScriptUrl = 'https://accounts.google.com/gsi/client';
const simulatedExpiredToken = 'simuliert-abgelaufenes-token';

/**
 * Hält das kurzlebige Access-Token nur im Arbeitsspeicher (kein localStorage, kein Log).
 * GIS-Token-Modell: kein Refresh-Token; Erneuerung erfordert eine Nutzeraktion.
 */
export class GoogleAuthSession {
  private state: AuthState = { status: 'signed-out' };
  private accessToken: string | null = null;
  private tokenClient: google.accounts.oauth2.TokenClient | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly eventListeners = new Set<(event: AuthEvent) => void>();

  constructor(private readonly clientId: string) {}

  /** Ereignisse für das Testprotokoll; gibt eine Abmeldefunktion zurück. */
  onAuthEvent = (listener: (event: AuthEvent) => void) => {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  };

  private emit(event: AuthEvent): void {
    this.eventListeners.forEach((listener) => listener(event));
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): AuthState => this.state;

  /** Token für API-Aufrufe; null, wenn keine gültige Anmeldung vorliegt. */
  getAccessToken(): string | null {
    if (this.state.status !== 'signed-in') return null;
    return this.accessToken;
  }

  /** Muss direkt aus einem Klick aufgerufen werden (Popup). prompt '' = erneut ohne Rückfrage, falls möglich. */
  async requestAccess(prompt: '' | 'consent' | 'select_account'): Promise<void> {
    this.setState({ status: 'pending' });
    try {
      const client = await this.getTokenClient();
      client.requestAccessToken({ prompt });
    } catch (error) {
      this.fail('script-load', error instanceof Error ? error.message : String(error));
    }
  }

  /** Markiert die Anmeldung als ungültig, z. B. nach HTTP 401 der Drive API. */
  markExpired(reason: string): void {
    this.accessToken = null;
    this.setState({ status: 'reauth-required', reason });
  }

  /** P05: Ersetzt das Token durch ein ungültiges, damit der nächste Drive-Aufruf 401 liefert. */
  simulateExpiry(): void {
    if (this.state.status !== 'signed-in') return;
    this.accessToken = simulatedExpiredToken;
    this.emit({ type: 'expiry-simulated' });
  }

  revoke(): void {
    const token = this.accessToken;
    this.accessToken = null;
    this.setState({ status: 'signed-out' });
    if (token && token !== simulatedExpiredToken && window.google?.accounts) {
      google.accounts.oauth2.revoke(token, () => this.emit({ type: 'revoked' }));
    } else {
      this.emit({ type: 'revoked' });
    }
  }

  private async getTokenClient(): Promise<google.accounts.oauth2.TokenClient> {
    if (this.tokenClient) return this.tokenClient;
    await loadScript(gisScriptUrl);
    this.tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: this.clientId,
      scope: driveFileScope,
      callback: (response) => this.handleTokenResponse(response),
      error_callback: (error) => this.fail(error.type, error.message ?? ''),
    });
    return this.tokenClient;
  }

  private handleTokenResponse(response: google.accounts.oauth2.TokenResponse): void {
    if (response.error) {
      this.fail(response.error, response.error_description ?? '');
      return;
    }
    const expiresInSeconds = Number(response.expires_in);
    const scopeGranted = google.accounts.oauth2.hasGrantedAllScopes(response, driveFileScope);
    this.accessToken = response.access_token;
    this.setState({
      status: 'signed-in',
      expiresAt: Date.now() + expiresInSeconds * 1000,
      scopeGranted,
    });
    this.emit({ type: 'granted', scopeGranted, expiresInSeconds });
  }

  private fail(code: string, description: string): void {
    this.accessToken = null;
    this.setState({ status: 'signed-out' });
    this.emit({ type: 'error', code, description });
  }

  private setState(next: AuthState): void {
    this.state = next;
    this.listeners.forEach((listener) => listener());
  }
}

declare global {
  interface Window {
    google?: typeof google;
    gapi?: typeof gapi;
  }
}
