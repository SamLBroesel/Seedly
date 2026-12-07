import type { Locale } from '../i18n';

const de = {
  heading: 'Dropbox-Test',
  intro:
    'Prüft Anmeldung mit PKCE (ohne Client-Secret, mit dauerhaftem Refresh-Token) und Dateizugriff im App-Ordner. Nur Testdaten verwenden.',
  procedureHeading: 'Ablauf',
  procedure1:
    'Mit Dropbox verbinden, Zugriff erlauben. Danach Seite neu laden: Die Verbindung muss erhalten bleiben.',
  procedure2:
    'Ordner prüfen bzw. anlegen → Testdatei schreiben → Konflikt-Test → Aktualisierung mit Revision.',
  procedure3:
    'Inhalt auflisten (merkt Cursor) → Alle lesen. Zweites Gerät mit demselben Konto verbinden und dort „Testdatei schreiben“; hier danach „Änderungen seit Cursor“.',
  procedure4:
    'Token-Ablauf simulieren → beliebige Prüfung: Das Token muss automatisch erneuert werden. Danach Trennen testen und Protokoll kopieren.',
  configMissing: 'Konfiguration fehlt im Build:',
  authHeading: '1. Verbindung',
  status: 'Status',
  'auth.disconnected': 'nicht verbunden',
  'auth.connecting': 'Verbindung wird hergestellt …',
  'auth.connected': 'verbunden',
  account: 'Konto',
  tokenRemaining: 'Access-Token gültig noch ca.',
  tokenUnknown: 'Access-Token wird beim nächsten Aufruf erneuert',
  minutes: 'min',
  connect: 'Mit Dropbox verbinden',
  simulateExpiry: 'Token-Ablauf simulieren',
  refreshNow: 'Token jetzt erneuern',
  disconnect: 'Trennen und Zugriff widerrufen',
  folderHeading: '2. Testordner (fest für alle Geräte)',
  currentFolder: 'Aktueller Ordner',
  createFolder: 'Ordner prüfen bzw. anlegen',
  checksHeading: '3. Prüfungen',
  writeFile: 'Testdatei schreiben',
  conflictTest: 'Konflikt-Test (gleicher Pfad zweimal)',
  revisionTest: 'Aktualisierung mit Revision',
  listFolder: 'Inhalt auflisten (Cursor merken)',
  readAll: 'Alle gelisteten Dateien lesen',
  changes: 'Änderungen seit Cursor',
  logHeading: 'Protokoll',
  copyLog: 'Protokoll kopieren',
  copied: 'Kopiert',
  clearLog: 'Protokoll leeren',
  emptyLog: 'Noch keine Einträge.',
} as const;

export type DropboxMessageKey = keyof typeof de;

const en: Record<DropboxMessageKey, string> = {
  heading: 'Dropbox test',
  intro:
    'Checks sign-in with PKCE (no client secret, long-lived refresh token) and file access in the app folder. Use test data only.',
  procedureHeading: 'Procedure',
  procedure1:
    'Connect to Dropbox and allow access. Then reload the page: the connection must persist.',
  procedure2: 'Check or create folder → write test file → conflict test → update with revision.',
  procedure3:
    'List contents (stores cursor) → read all. Connect a second device with the same account and “Write test file” there; then use “Changes since cursor” here.',
  procedure4:
    'Simulate token expiry → run any check: the token must be renewed automatically. Then test disconnecting and copy the log.',
  configMissing: 'Configuration missing in build:',
  authHeading: '1. Connection',
  status: 'Status',
  'auth.disconnected': 'not connected',
  'auth.connecting': 'connecting …',
  'auth.connected': 'connected',
  account: 'Account',
  tokenRemaining: 'Access token valid for approx.',
  tokenUnknown: 'Access token will be renewed on next call',
  minutes: 'min',
  connect: 'Connect to Dropbox',
  simulateExpiry: 'Simulate token expiry',
  refreshNow: 'Renew token now',
  disconnect: 'Disconnect and revoke access',
  folderHeading: '2. Test folder (shared by all devices)',
  currentFolder: 'Current folder',
  createFolder: 'Check or create folder',
  checksHeading: '3. Checks',
  writeFile: 'Write test file',
  conflictTest: 'Conflict test (same path twice)',
  revisionTest: 'Update with revision',
  listFolder: 'List contents (store cursor)',
  readAll: 'Read all listed files',
  changes: 'Changes since cursor',
  logHeading: 'Log',
  copyLog: 'Copy log',
  copied: 'Copied',
  clearLog: 'Clear log',
  emptyLog: 'No entries yet.',
};

const messages: Record<Locale, Record<DropboxMessageKey, string>> = { de, en };

export function dropboxText(locale: Locale, key: DropboxMessageKey): string {
  return messages[locale][key];
}
