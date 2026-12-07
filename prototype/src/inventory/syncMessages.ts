import type { Locale } from '../i18n';

const de = {
  heading: 'Cloud-Abgleich',
  intro:
    'Optional: Abgleich über die eigene Dropbox (App-Ordner). Ohne Verbindung arbeitet Seedly nur lokal und sendet nichts.',
  notConfigured: 'Dropbox ist in diesem Build nicht eingerichtet (VITE_DROPBOX_APP_KEY fehlt).',
  'phase.disconnected': 'Nicht verbunden',
  'phase.unlinked': 'Verbunden, noch kein Arbeitsbereich verknüpft',
  'phase.linking': 'Arbeitsbereich wird verknüpft …',
  'phase.choose': 'Bitte Arbeitsbereich wählen',
  'phase.idle': 'Verbunden',
  'phase.syncing': 'Abgleich läuft …',
  'progress.list': 'Dateiliste wird geladen …',
  'progress.upload': 'Hochladen: Paket {done} von {total}',
  'progress.download': 'Herunterladen: Paket {done} von {total}',
  'progress.apply': 'Übernehmen: {done} von {total} Änderungen',
  'progress.wait': 'Warte {seconds} s vor erneutem Versuch ({reason})',
  'progress.snapshot': 'Snapshot wird geprüft …',
  'progress.attachment-upload': 'Foto {index} von {count} hochladen: {percent} %',
  'progress.attachment-download': 'Foto {index} von {count} herunterladen',
  transfer: 'Fotos',
  transferResult: '↑ {up} hochgeladen, ↓ {down} geladen, {waiting} warten auf das andere Gerät',
  transferRejected: '{count} Foto(s) mit falschem Hash abgewiesen',
  'fault.upload-abort': 'Foto-Upload nach 2 Teilen abbrechen',
  duration: 'Dauer letzter Abgleich',
  seconds: '{seconds} s',
  otherWindow:
    'Ein anderes Seedly-Fenster auf diesem Gerät gleicht gerade ab (z. B. installierte App und Browser). Abgeglichen wird nur im sichtbaren Fenster.',
  status: 'Status',
  connecting: 'Anmeldung läuft …',
  offline: 'Offline – Änderungen werden gesammelt und später übertragen.',
  linked: 'Verknüpfter Arbeitsbereich',
  'outcome.created': 'Dieses Gerät hat den Arbeitsbereich in der Cloud angelegt.',
  'outcome.joined':
    'Dieses Gerät ist dem vorhandenen Arbeitsbereich beigetreten. Ein bisheriger lokaler Arbeitsbereich bleibt getrennt erhalten.',
  'outcome.resumed': 'Bestehende Verknüpfung fortgesetzt.',
  lastSync: 'Letzter Abgleich',
  never: 'noch nie',
  lastResult: '↑ {up} hochgeladen, ↓ {down} geladen, {applied} angewendet, {deferred} wartend',
  quarantined: '{count} ungültige Datei(en) in Quarantäne',
  lastError: 'Letzter Fehler',
  'error.remote-missing':
    'Der Seedly-Ordner dieses Arbeitsbereichs fehlt in der Dropbox (gelöscht?). Der Abgleich ist angehalten; lokale Daten und Outbox bleiben erhalten.',
  'error.cancelled': 'Anmeldung abgebrochen. Seedly arbeitet weiter lokal.',
  'error.auth':
    'Die Dropbox-Anmeldung ist ungültig (Zugriff entzogen oder abgelaufen). Bitte neu verbinden; lokale Daten bleiben erhalten.',
  'error.quota':
    'Die Dropbox ist voll. Änderungen bleiben in der Outbox und werden übertragen, sobald wieder Platz ist.',
  snapshot: 'Snapshot',
  'snapshot.written': 'geschrieben',
  'snapshot.pending-outbox': 'nicht geschrieben – Outbox nicht leer',
  'snapshot.unsettled': 'nicht geschrieben – Operationen fehlen noch',
  'snapshot.busy': 'nicht geschrieben – anderer Tab gleicht ab',
  'snapshot.conflict': 'nicht geschrieben – anderes Gerät war schneller',
  'snapshot.error': 'fehlgeschlagen',
  connect: 'Mit Dropbox verbinden',
  syncNow: 'Jetzt abgleichen',
  writeSnapshot: 'Snapshot schreiben',
  disconnect: 'Trennen',
  chooseIntro:
    'In der Dropbox gibt es mehrere Arbeitsbereiche. Welchem soll dieses Gerät beitreten? Lokale Daten werden nicht zusammengeführt.',
  unnamed: 'ohne Namen ({id})',
  join: 'Beitreten',
  workspacesHeading: 'Arbeitsbereiche auf diesem Gerät',
  active: 'Aktiv',
  switchTo: 'Wechseln',
  'tag.linked': 'mit Cloud verknüpft',
  'tag.local': 'nur lokal',
  delete: 'Löschen',
  deleteConfirm:
    'Den nur lokalen Arbeitsbereich „{name}“ mit allen Daten löschen? Vorher wird eine Sicherung angelegt.',
  deleted: 'Arbeitsbereich gelöscht. Sicherung angelegt.',
  faultsHeading: 'Fehler simulieren (Test P15)',
  faultsIntro:
    'Der nächste passende Cloud-Aufruf schlägt simuliert fehl; es entsteht keine echte Störung. Bei „Antwort verloren“ wird die Datei tatsächlich geschrieben, nur die Bestätigung geht verloren.',
  'fault.rate-limit': '429 Zu viele Anfragen',
  'fault.server': '500 Serverfehler',
  'fault.network': 'Netzabbruch',
  'fault.lost-response': 'Antwort nach Upload verloren',
  'fault.quota': 'Speicher voll',
  faultsQueued: '{count} simulierte(r) Fehler eingereiht',
} as const;

export type SyncMessageKey = keyof typeof de;

const en: Record<SyncMessageKey, string> = {
  heading: 'Cloud sync',
  intro:
    'Optional: sync via your own Dropbox (app folder). Without a connection Seedly works locally only and sends nothing.',
  notConfigured: 'Dropbox is not configured in this build (VITE_DROPBOX_APP_KEY missing).',
  'phase.disconnected': 'Not connected',
  'phase.unlinked': 'Connected, no workspace linked yet',
  'phase.linking': 'Linking workspace …',
  'phase.choose': 'Please choose a workspace',
  'phase.idle': 'Connected',
  'phase.syncing': 'Syncing …',
  'progress.list': 'Loading file list …',
  'progress.upload': 'Uploading: pack {done} of {total}',
  'progress.download': 'Downloading: pack {done} of {total}',
  'progress.apply': 'Applying: {done} of {total} changes',
  'progress.wait': 'Waiting {seconds} s before retrying ({reason})',
  'progress.snapshot': 'Checking snapshot …',
  'progress.attachment-upload': 'Uploading photo {index} of {count}: {percent} %',
  'progress.attachment-download': 'Downloading photo {index} of {count}',
  transfer: 'Photos',
  transferResult: '↑ {up} uploaded, ↓ {down} downloaded, {waiting} waiting for the other device',
  transferRejected: '{count} photo(s) rejected (wrong hash)',
  'fault.upload-abort': 'Abort photo upload after 2 parts',
  duration: 'Duration of last sync',
  seconds: '{seconds} s',
  otherWindow:
    'Another Seedly window on this device is syncing (e.g. installed app and browser). Only the visible window syncs.',
  status: 'Status',
  connecting: 'Signing in …',
  offline: 'Offline – changes are collected and sent later.',
  linked: 'Linked workspace',
  'outcome.created': 'This device created the workspace in the cloud.',
  'outcome.joined':
    'This device joined the existing workspace. A previous local workspace is kept separately.',
  'outcome.resumed': 'Existing link resumed.',
  lastSync: 'Last sync',
  never: 'never',
  lastResult: '↑ {up} uploaded, ↓ {down} downloaded, {applied} applied, {deferred} waiting',
  quarantined: '{count} invalid file(s) quarantined',
  lastError: 'Last error',
  'error.remote-missing':
    'The Seedly folder of this workspace is missing in Dropbox (deleted?). Sync is paused; local data and outbox are kept.',
  'error.cancelled': 'Sign-in cancelled. Seedly keeps working locally.',
  'error.auth':
    'The Dropbox sign-in is invalid (access revoked or expired). Please reconnect; local data is kept.',
  'error.quota':
    'Dropbox is full. Changes stay in the outbox and are sent once space is available.',
  snapshot: 'Snapshot',
  'snapshot.written': 'written',
  'snapshot.pending-outbox': 'not written – outbox not empty',
  'snapshot.unsettled': 'not written – operations still missing',
  'snapshot.busy': 'not written – another tab is syncing',
  'snapshot.conflict': 'not written – another device was faster',
  'snapshot.error': 'failed',
  connect: 'Connect Dropbox',
  syncNow: 'Sync now',
  writeSnapshot: 'Write snapshot',
  disconnect: 'Disconnect',
  chooseIntro:
    'Your Dropbox contains several workspaces. Which one should this device join? Local data is not merged.',
  unnamed: 'unnamed ({id})',
  join: 'Join',
  workspacesHeading: 'Workspaces on this device',
  active: 'Active',
  switchTo: 'Switch',
  'tag.linked': 'linked to cloud',
  'tag.local': 'local only',
  delete: 'Delete',
  deleteConfirm:
    'Delete the local-only workspace “{name}” with all its data? A backup is created first.',
  deleted: 'Workspace deleted. Backup created.',
  faultsHeading: 'Simulate errors (test P15)',
  faultsIntro:
    'The next matching cloud call fails in a simulated way; no real outage is caused. With “response lost” the file is actually written, only the confirmation is lost.',
  'fault.rate-limit': '429 Too many requests',
  'fault.server': '500 Server error',
  'fault.network': 'Network drop',
  'fault.lost-response': 'Response lost after upload',
  'fault.quota': 'Storage full',
  faultsQueued: '{count} simulated error(s) queued',
};

const messages: Record<Locale, Record<SyncMessageKey, string>> = { de, en };

export function syncText(locale: Locale, key: SyncMessageKey): string {
  return messages[locale][key];
}

export function isSyncMessageKey(key: string): key is SyncMessageKey {
  return Object.hasOwn(de, key);
}
