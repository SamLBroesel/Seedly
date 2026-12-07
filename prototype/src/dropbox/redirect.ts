// Dropbox leitet nach der Anmeldung auf <Basis-URL>?code=…&state=… zurück.
// Die Parameter werden vor dem Rendern übernommen und aus der Adresse entfernt.

export interface DropboxRedirect {
  code: string | null;
  state: string | null;
  error: string | null;
  errorDescription: string | null;
}

const redirectStorageKey = 'seedly.dropbox.redirect';
export const dropboxReturnHash = '#/dropbox-test';

export function parseDropboxRedirect(search: string): DropboxRedirect | null {
  const params = new URLSearchParams(search);
  if (!params.has('code') && !params.has('error')) return null;
  return {
    code: params.get('code'),
    state: params.get('state'),
    error: params.get('error'),
    errorDescription: params.get('error_description'),
  };
}

/** Beim App-Start aufrufen: sichert die Rückgabe in sessionStorage und bereinigt die URL. */
export function captureDropboxRedirect(): void {
  const redirect = parseDropboxRedirect(window.location.search);
  if (!redirect) return;
  sessionStorage.setItem(redirectStorageKey, JSON.stringify(redirect));
  window.history.replaceState(null, '', `${window.location.pathname}${dropboxReturnHash}`);
}

/** Liefert eine gesicherte Rückgabe genau einmal. */
export function takeDropboxRedirect(): DropboxRedirect | null {
  const stored = sessionStorage.getItem(redirectStorageKey);
  if (!stored) return null;
  sessionStorage.removeItem(redirectStorageKey);
  try {
    return JSON.parse(stored) as DropboxRedirect;
  } catch {
    return null;
  }
}
