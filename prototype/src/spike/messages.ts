import type { Locale } from '../i18n';

const de = {
  heading: 'Drive-Test (P05/P06)',
  intro:
    'Prüft Anmeldung und Zugriff mit dem Scope drive.file. Nur Testdaten verwenden. Das Protokoll unten enthält keine Tokens und nur gekürzte E-Mail-Adressen.',
  procedureHeading: 'Ablauf',
  procedure1: 'Konto A: Anmelden → Testordner anlegen → Testdatei schreiben.',
  procedure2:
    'Konto A: Den Ordner in Google Drive (drive.google.com) für Konto B freigeben – zuerst als Bearbeiter.',
  procedure3:
    'Konto B (anderes Gerät oder anderes Chrome-Profil): Anmelden → „Ordner im Picker wählen“ (ggf. über die Suche „Seedly-Test“) → Rechte prüfen → Inhalt auflisten → Dateien lesen → Testdatei schreiben.',
  procedure4:
    'Konto A: Neue Testdatei schreiben. Konto B: erneut auflisten und lesen (Dateien, die NACH der Auswahl entstanden sind). Datei-ID von A bei B unter „Datei per ID lesen“ prüfen.',
  procedure5:
    'Varianten: Konto B wählt Dateien statt Ordner („Dateien im Picker wählen“); Freigabe als Betrachter; Freigabe entziehen. Danach Protokoll kopieren und senden.',
  configMissing: 'Konfiguration fehlt im Build:',
  authHeading: '1. Anmeldung (P05)',
  authStatus: 'Status',
  'auth.signed-out': 'nicht angemeldet',
  'auth.pending': 'Anmeldung läuft …',
  'auth.signed-in': 'angemeldet',
  'auth.reauth-required': 'erneute Anmeldung erforderlich',
  account: 'Konto',
  tokenRemaining: 'Token gültig noch ca.',
  minutes: 'min',
  scopeMissing: 'Der Scope drive.file wurde nicht erteilt – bitte bei der Anmeldung zulassen.',
  signIn: 'Anmelden',
  switchAccount: 'Konto wählen',
  reauthorize: 'Erneut autorisieren',
  simulateExpiry: 'Token-Ablauf simulieren',
  revoke: 'Abmelden und Zugriff widerrufen',
  folderHeading: '2. Testordner (Konto A)',
  currentFolder: 'Aktueller Ordner',
  noFolder: 'keiner gewählt',
  createFolder: 'Testordner anlegen',
  pickerHeading: '3. Freigegebenen Ordner wählen (Konto B)',
  pickFolder: 'Ordner im Picker wählen',
  pickFiles: 'Dateien im Picker wählen',
  checksHeading: '4. Prüfungen',
  checkFolder: 'Ordner-Rechte prüfen',
  listFolder: 'Inhalt auflisten',
  readAll: 'Alle gelisteten Dateien lesen',
  writeFile: 'Testdatei schreiben',
  idempotency: 'Idempotenz-Test (gleiche ID zweimal)',
  fileIdLabel: 'Datei-ID',
  readById: 'Datei per ID lesen',
  logHeading: 'Protokoll',
  copyLog: 'Protokoll kopieren',
  copied: 'Kopiert',
  clearLog: 'Protokoll leeren',
  emptyLog: 'Noch keine Einträge.',
  pickerTitleFolder: 'Seedly-Testordner wählen',
  pickerTitleFiles: 'Seedly-Testdateien wählen',
} as const;

export type SpikeMessageKey = keyof typeof de;

const en: Record<SpikeMessageKey, string> = {
  heading: 'Drive test (P05/P06)',
  intro:
    'Checks sign-in and access with the drive.file scope. Use test data only. The log below contains no tokens and only shortened email addresses.',
  procedureHeading: 'Procedure',
  procedure1: 'Account A: sign in → create test folder → write test file.',
  procedure2:
    'Account A: share the folder with account B in Google Drive (drive.google.com) – as editor first.',
  procedure3:
    'Account B (other device or other Chrome profile): sign in → “Pick folder” (search for “Seedly-Test” if needed) → check permissions → list contents → read files → write test file.',
  procedure4:
    'Account A: write another test file. Account B: list and read again (files created AFTER picking). Check A’s file ID on B with “Read file by ID”.',
  procedure5:
    'Variants: account B picks files instead of the folder (“Pick files”); share as viewer; revoke sharing. Then copy and send the log.',
  configMissing: 'Configuration missing in build:',
  authHeading: '1. Sign-in (P05)',
  authStatus: 'Status',
  'auth.signed-out': 'signed out',
  'auth.pending': 'signing in …',
  'auth.signed-in': 'signed in',
  'auth.reauth-required': 'sign-in required again',
  account: 'Account',
  tokenRemaining: 'Token valid for approx.',
  minutes: 'min',
  scopeMissing: 'The drive.file scope was not granted – please allow it when signing in.',
  signIn: 'Sign in',
  switchAccount: 'Choose account',
  reauthorize: 'Re-authorize',
  simulateExpiry: 'Simulate token expiry',
  revoke: 'Sign out and revoke access',
  folderHeading: '2. Test folder (account A)',
  currentFolder: 'Current folder',
  noFolder: 'none selected',
  createFolder: 'Create test folder',
  pickerHeading: '3. Pick shared folder (account B)',
  pickFolder: 'Pick folder',
  pickFiles: 'Pick files',
  checksHeading: '4. Checks',
  checkFolder: 'Check folder permissions',
  listFolder: 'List contents',
  readAll: 'Read all listed files',
  writeFile: 'Write test file',
  idempotency: 'Idempotency test (same ID twice)',
  fileIdLabel: 'File ID',
  readById: 'Read file by ID',
  logHeading: 'Log',
  copyLog: 'Copy log',
  copied: 'Copied',
  clearLog: 'Clear log',
  emptyLog: 'No entries yet.',
  pickerTitleFolder: 'Choose Seedly test folder',
  pickerTitleFiles: 'Choose Seedly test files',
};

const messages: Record<Locale, Record<SpikeMessageKey, string>> = { de, en };

export function spikeText(locale: Locale, key: SpikeMessageKey): string {
  return messages[locale][key];
}
