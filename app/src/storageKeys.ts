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
  /** Zeitpunkt der letzten .seedly-Sicherung auf diesem Gerät (Hinweis auf regelmäßige Sicherung). */
  lastBackupExport: `${storageKeyPrefix}backup.lastExport`,
} as const;

/** sessionStorage: nur für die Dauer eines Ablaufs (Anmeldung, Wiederherstellen). */
export const sessionKeys = {
  dropboxPending: `${storageKeyPrefix}dropbox.pending`,
  dropboxRedirect: `${storageKeyPrefix}dropbox.redirect`,
  dropboxReturn: `${storageKeyPrefix}dropbox.return`,
  /** Nach dem Wiederherstellen und Neuladen einmal Erfolg anzeigen. */
  backupRestored: `${storageKeyPrefix}backup.restored`,
} as const;
