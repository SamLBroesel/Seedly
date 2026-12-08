// Alle localStorage-Schlüssel des Produkts an einer Stelle (D3: Präfix `seedly.app.`).
// Der Prototyp lief auf demselben Origin mit `seedly.*`; getrennte Namen verhindern, dass
// Prototyp-Reste das Produkt beeinflussen.
export const storageKeyPrefix = 'seedly.app.';

export const storageKeys = {
  locale: `${storageKeyPrefix}locale`,
  theme: `${storageKeyPrefix}theme`,
  deviceLog: `${storageKeyPrefix}devicelog`,
  activeWorkspace: `${storageKeyPrefix}workspace.active`,
  /** Refresh-Token und Konto (Dropbox); das Access-Token liegt nur im Arbeitsspeicher. */
  dropboxAuth: `${storageKeyPrefix}dropbox.auth`,
} as const;

/** sessionStorage: nur für die Dauer der Anmeldung (PKCE-Verifier, Rücksprung). */
export const sessionKeys = {
  dropboxPending: `${storageKeyPrefix}dropbox.pending`,
  dropboxRedirect: `${storageKeyPrefix}dropbox.redirect`,
  dropboxReturn: `${storageKeyPrefix}dropbox.return`,
} as const;
