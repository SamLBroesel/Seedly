import type { Locale } from '../i18n';

const de = {
  heading: 'Bestand',
  intro:
    'Lokale Datenbank (IndexedDB) mit Outbox. Alle Änderungen funktionieren offline und bleiben nach einem Neustart erhalten. Optional Abgleich über Dropbox.',
  defaultWorkspace: 'Mein Garten',
  workspace: 'Arbeitsbereich',
  loading: 'Wird geladen …',
  saving: 'Wird gespeichert …',
  savingSlow:
    'Speichern dauert länger: Die lokale Datenbank ist gerade belegt (Abgleich oder ein anderes Seedly-Fenster). Die Eingabe geht nicht verloren.',
  newLotHeading: 'Neue Charge',
  name: 'Name',
  unit: 'Einheit',
  initialQuantity: 'Anfangsbestand (optional)',
  create: 'Anlegen',
  lotsHeading: 'Chargen',
  noLots: 'Noch keine Chargen angelegt.',
  stock: 'Bestand',
  negativeStock: 'Bestand negativ – bitte prüfen',
  incompatible: 'Bewegungen mit abweichender Einheit nicht gezählt:',
  'unit.piece': 'Stück',
  'unit.gram': 'g',
  'unit.packet': 'Tüten',
  'unitName.piece': 'Stück',
  'unitName.gram': 'Gramm',
  'unitName.packet': 'Tüten',
  movementHeading: 'Bewegung buchen',
  quantity: 'Menge',
  quantityHint: 'Ohne Vorzeichen – die Art bestimmt Zugang oder Entnahme',
  reason: 'Grund',
  kind: 'Art',
  'kind.inbound': 'Zugang',
  'kind.outbound': 'Entnahme',
  'kind.correction-in': 'Korrektur: mehr',
  'kind.correction-out': 'Korrektur: weniger',
  'db.opening': 'Lokale Datenbank wird geöffnet …',
  'db.outdated':
    'Seedly wurde in einem anderen Fenster aktualisiert. Bitte dieses Fenster neu laden.',
  'db.reload': 'Neu laden',
  'db.migrated':
    'Die lokalen Daten wurden von Schema v{from} auf v{to} aktualisiert. Vorher wurde eine Sicherung angelegt (siehe unten).',
  'db.failed.migration':
    'Die Aktualisierung der lokalen Daten ist fehlgeschlagen. Es ging nichts verloren: Die bisherigen Daten sind unverändert gespeichert.',
  'db.failed.backup':
    'Vor der Aktualisierung konnte keine Sicherung angelegt werden. Deshalb wurde nichts verändert.',
  'db.failed.newer-version':
    'Die gespeicherten Daten stammen aus einer neueren Seedly-Version. Bitte die App aktualisieren.',
  'db.failed.open': 'Die lokale Datenbank konnte nicht geöffnet werden.',
  'db.keptVersion': 'Erhalten: Daten in Schema-Version v{version}.',
  'db.detail': 'Technische Angabe',
  backupsHeading: 'Lokale Sicherungen',
  backupsIntro:
    'Vor jeder Schema-Aktualisierung und vor dem Löschen eines Arbeitsbereichs sichert Seedly den vollständigen lokalen Stand in diesem Browser.',
  noBackups: 'Keine Sicherungen vorhanden.',
  backupEntry: '{date}: v{from} → v{to}, {rows} Datensätze',
  backupEntryDelete: '{date}: vor dem Löschen eines Arbeitsbereichs, {rows} Datensätze',
  backupEntryImport: '{date}: vor dem Wiederherstellen einer Sicherung, {rows} Datensätze',
  exportHeading: 'Sicherung und Wiederherstellung',
  exportIntro:
    'Sichert alle Arbeitsbereiche dieses Geräts mit Fotos in eine Datei (.seedly). Beim Wiederherstellen werden alle lokalen Daten ersetzt.',
  exportButton: 'Sicherung herunterladen',
  exporting: 'Sicherung wird erstellt …',
  exported: 'Sicherung erstellt: {name} ({size})',
  importLabel: 'Sicherung einlesen',
  importChecking: 'Datei wird geprüft …',
  previewHeading: 'Inhalt der Sicherung',
  previewMeta: 'Erstellt {date} mit Seedly {app} (Datenbank v{db})',
  previewWorkspace:
    '{name}: {lots} Chargen, {movements} Buchungen, {notes} Notizen, {tasks} Aufgaben, {photos} Fotos',
  previewPhotos: 'Fotos insgesamt: {size}',
  previewMissing: '{count} Foto(s) ohne Inhalt – werden nach dem Verbinden aus der Cloud geladen.',
  previewWarning:
    'Ersetzt alle lokalen Daten dieses Geräts. Vorher wird eine lokale Sicherung angelegt. Das Gerät erhält eine neue Kennung; der Abgleich holt neuere Änderungen nach und sendet noch nicht übertragene.',
  restore: 'Wiederherstellen',
  cancel: 'Abbrechen',
  restoring: 'Wird wiederhergestellt …',
  restored: 'Sicherung wiederhergestellt. Dieses Gerät hat eine neue Kennung.',
  importFailed: 'Die Datei kann nicht wiederhergestellt werden:',
  download: 'Herunterladen (JSON)',
  'reason.initial': 'Anfangsbestand',
  'reason.inbound': 'Zugang',
  'reason.outbound': 'Entnahme',
  'reason.correction': 'Korrektur',
  'reason.task': 'Aufgabe',
  book: 'Buchen',
  historyHeading: 'Verlauf',
  noMovements: 'Keine Bewegungen.',
  renameHeading: 'Umbenennen',
  newName: 'Neuer Name',
  rename: 'Umbenennen',
  delete: 'Charge löschen',
  confirmDelete: 'Charge „{name}“ wirklich löschen?',
  notesHeading: 'Notizen',
  noteText: 'Notiz',
  addNote: 'Notiz speichern',
  deleteNote: 'Notiz löschen',
  noNotes: 'Keine Notizen.',
  photosHeading: 'Fotos',
  takePhoto: 'Foto aufnehmen',
  choosePhoto: 'Bild auswählen',
  cameraNotOpened:
    'Die Kamera hat sich nicht geöffnet. Meist fehlt Chrome die Kamera-Berechtigung: Android-Einstellungen › Apps › Chrome › Berechtigungen › Kamera › „Nur während der Nutzung zulassen“. Alternativ „Bild auswählen“ – dort lässt sich oft auch die Kamera wählen.',
  noPhotos: 'Keine Fotos.',
  photoHash: 'SHA-256',
  deletePhoto: 'Foto löschen',
  openPhoto: 'Foto öffnen',
  'photo.cloud': 'In der Cloud gespeichert',
  'photo.pending': 'Wartet auf Upload (beim nächsten Abgleich)',
  'photo.uploading': 'Upload unterbrochen oder läuft: {percent} %',
  'photo.missing': 'Noch nicht in der Cloud – das aufnehmende Gerät muss es erst hochladen.',
  'photo.loading': 'Wird beim nächsten Abgleich geladen …',
  tasksHeading: 'Aufgaben',
  taskTitle: 'Aufgabe',
  taskQuantity: 'Entnahme bei Abschluss',
  addTask: 'Aufgabe anlegen',
  completeTask: 'Erledigen',
  taskDone: 'erledigt',
  taskOpen: 'offen',
  noTasks: 'Keine Aufgaben.',
  outboxHeading: 'Outbox (noch nicht synchronisiert)',
  device: 'Gerätekennung',
  pending: 'Ausstehende Operationen',
  recentOps: 'Letzte Operationen',
  noDevice: 'noch keine',
  saved: 'Gespeichert.',
  quarantined: 'Nicht lesbare Sync-Dateien (Quarantäne)',
  conflictsHeading: 'Konflikte',
  conflictsIntro:
    'Gleichzeitige Änderungen auf verschiedenen Geräten. Es ging nichts verloren; bitte prüfen und quittieren.',
  'entity.workspace': 'Arbeitsbereich',
  'entity.lot': 'Charge',
  'entity.movement': 'Bewegung',
  'entity.note': 'Notiz',
  'entity.task': 'Aufgabe',
  'entity.attachment': 'Foto',
  'field.name': 'Name',
  'field.unit': 'Einheit',
  'field.text': 'Text',
  'field.title': 'Titel',
  'field.quantity': 'Menge',
  'field.status': 'Status',
  'conflict.field': '„{field}“ gleichzeitig geändert: hier „{local}“, anderes Gerät „{remote}“.',
  'conflict.edited-after-delete':
    'Auf einem anderen Gerät bearbeitet ({field}: „{remote}“), hier aber gelöscht.',
  'conflict.deleted-while-edited':
    'Auf einem anderen Gerät gelöscht, hier aber bearbeitet ({field}: „{local}“).',
  'conflict.duplicate-completion':
    'Aufgabe auf zwei Geräten abgeschlossen; nur eine Entnahme ({local}) wird gebucht.',
  'conflict.movement-on-deleted-lot': 'Buchung ({remote}) auf einer gelöschten Charge.',
  'outcome.remote': 'Es gilt der Wert des anderen Geräts.',
  'outcome.local': 'Es gilt der Wert dieses Geräts.',
  'outcome.deleted': 'Die Löschung bleibt bestehen.',
  'outcome.kept': 'Die Buchung bleibt erhalten.',
  acknowledge: 'Zur Kenntnis genommen',
  'error.not-found': 'Nicht gefunden.',
  'error.deleted': 'Bereits gelöscht.',
  'error.unit-mismatch': 'Die Einheit passt nicht zur Charge.',
  'error.invalid-quantity':
    'Ungültige Menge: nicht 0, bei Stück und Tüten ganzzahlig, bei Aufgaben positiv.',
  'error.workspace-linked': 'Der Arbeitsbereich ist mit der Cloud verbunden.',
  'error.attachment-size': 'Das Foto ist auch verkleinert noch größer als 5 MB.',
  'error.attachment-format':
    'Das Bildformat kann hier nicht gelesen werden (z. B. HEIC). Bitte als JPEG aufnehmen.',
  'error.invalid': 'Eingabe ungültig (z. B. leerer Name).',
  'error.storage': 'Speichern fehlgeschlagen:',
} as const;

export type InventoryMessageKey = keyof typeof de;

const en: Record<InventoryMessageKey, string> = {
  heading: 'Inventory',
  intro:
    'Local database (IndexedDB) with outbox. All changes work offline and survive a restart. Optional sync via Dropbox.',
  defaultWorkspace: 'My garden',
  workspace: 'Workspace',
  loading: 'Loading …',
  saving: 'Saving …',
  savingSlow:
    'Saving takes longer: the local database is busy (sync or another Seedly window). Your input is not lost.',
  newLotHeading: 'New lot',
  name: 'Name',
  unit: 'Unit',
  initialQuantity: 'Initial stock (optional)',
  create: 'Create',
  lotsHeading: 'Lots',
  noLots: 'No lots yet.',
  stock: 'Stock',
  negativeStock: 'Stock is negative – please check',
  incompatible: 'Movements with a different unit not counted:',
  'unit.piece': 'pcs',
  'unit.gram': 'g',
  'unit.packet': 'packets',
  'unitName.piece': 'Pieces',
  'unitName.gram': 'Grams',
  'unitName.packet': 'Packets',
  movementHeading: 'Book movement',
  quantity: 'Quantity',
  quantityHint: 'Without sign – the type decides addition or withdrawal',
  reason: 'Reason',
  kind: 'Type',
  'kind.inbound': 'Addition',
  'kind.outbound': 'Withdrawal',
  'kind.correction-in': 'Correction: more',
  'kind.correction-out': 'Correction: less',
  'db.opening': 'Opening local database …',
  'db.outdated': 'Seedly was updated in another window. Please reload this window.',
  'db.reload': 'Reload',
  'db.migrated':
    'Local data was updated from schema v{from} to v{to}. A backup was created first (see below).',
  'db.failed.migration':
    'Updating the local data failed. Nothing was lost: the previous data is stored unchanged.',
  'db.failed.backup': 'No backup could be created before the update, so nothing was changed.',
  'db.failed.newer-version':
    'The stored data comes from a newer Seedly version. Please update the app.',
  'db.failed.open': 'The local database could not be opened.',
  'db.keptVersion': 'Preserved: data in schema version v{version}.',
  'db.detail': 'Technical detail',
  backupsHeading: 'Local backups',
  backupsIntro:
    'Before every schema update and before deleting a workspace, Seedly saves the complete local state in this browser.',
  noBackups: 'No backups available.',
  backupEntry: '{date}: v{from} → v{to}, {rows} records',
  backupEntryDelete: '{date}: before deleting a workspace, {rows} records',
  backupEntryImport: '{date}: before restoring a backup, {rows} records',
  exportHeading: 'Backup and restore',
  exportIntro:
    'Saves all workspaces of this device including photos to one file (.seedly). Restoring replaces all local data.',
  exportButton: 'Download backup',
  exporting: 'Creating backup …',
  exported: 'Backup created: {name} ({size})',
  importLabel: 'Read backup',
  importChecking: 'Checking file …',
  previewHeading: 'Backup contents',
  previewMeta: 'Created {date} with Seedly {app} (database v{db})',
  previewWorkspace:
    '{name}: {lots} lots, {movements} movements, {notes} notes, {tasks} tasks, {photos} photos',
  previewPhotos: 'Photos in total: {size}',
  previewMissing: '{count} photo(s) without content – loaded from the cloud after connecting.',
  previewWarning:
    'Replaces all local data on this device. A local backup is created first. The device gets a new identity; sync fetches newer changes and sends those not yet transferred.',
  restore: 'Restore',
  cancel: 'Cancel',
  restoring: 'Restoring …',
  restored: 'Backup restored. This device has a new identity.',
  importFailed: 'The file cannot be restored:',
  download: 'Download (JSON)',
  'reason.initial': 'Initial stock',
  'reason.inbound': 'Addition',
  'reason.outbound': 'Withdrawal',
  'reason.correction': 'Correction',
  'reason.task': 'Task',
  book: 'Book',
  historyHeading: 'History',
  noMovements: 'No movements.',
  renameHeading: 'Rename',
  newName: 'New name',
  rename: 'Rename',
  delete: 'Delete lot',
  confirmDelete: 'Really delete lot “{name}”?',
  notesHeading: 'Notes',
  noteText: 'Note',
  addNote: 'Save note',
  deleteNote: 'Delete note',
  noNotes: 'No notes.',
  photosHeading: 'Photos',
  takePhoto: 'Take photo',
  choosePhoto: 'Choose image',
  cameraNotOpened:
    'The camera did not open. Usually Chrome lacks camera permission: Android settings › Apps › Chrome › Permissions › Camera › “Allow only while using the app”. Alternatively use “Choose image” – it often offers the camera too.',
  noPhotos: 'No photos.',
  photoHash: 'SHA-256',
  deletePhoto: 'Delete photo',
  openPhoto: 'Open photo',
  'photo.cloud': 'Stored in the cloud',
  'photo.pending': 'Waiting for upload (next sync)',
  'photo.uploading': 'Upload interrupted or running: {percent} %',
  'photo.missing': 'Not in the cloud yet – the capturing device must upload it first.',
  'photo.loading': 'Will be loaded on the next sync …',
  tasksHeading: 'Tasks',
  taskTitle: 'Task',
  taskQuantity: 'Withdrawal on completion',
  addTask: 'Create task',
  completeTask: 'Complete',
  taskDone: 'done',
  taskOpen: 'open',
  noTasks: 'No tasks.',
  outboxHeading: 'Outbox (not yet synchronised)',
  device: 'Device ID',
  pending: 'Pending operations',
  recentOps: 'Recent operations',
  noDevice: 'none yet',
  saved: 'Saved.',
  quarantined: 'Unreadable sync files (quarantine)',
  conflictsHeading: 'Conflicts',
  conflictsIntro:
    'Simultaneous changes on different devices. Nothing was lost; please review and acknowledge.',
  'entity.workspace': 'Workspace',
  'entity.lot': 'Lot',
  'entity.movement': 'Movement',
  'entity.note': 'Note',
  'entity.task': 'Task',
  'entity.attachment': 'Photo',
  'field.name': 'Name',
  'field.unit': 'Unit',
  'field.text': 'Text',
  'field.title': 'Title',
  'field.quantity': 'Quantity',
  'field.status': 'Status',
  'conflict.field': '“{field}” changed simultaneously: here “{local}”, other device “{remote}”.',
  'conflict.edited-after-delete':
    'Edited on another device ({field}: “{remote}”) but deleted here.',
  'conflict.deleted-while-edited':
    'Deleted on another device but edited here ({field}: “{local}”).',
  'conflict.duplicate-completion':
    'Task completed on two devices; only one withdrawal ({local}) is booked.',
  'conflict.movement-on-deleted-lot': 'Booking ({remote}) on a deleted lot.',
  'outcome.remote': 'The other device’s value applies.',
  'outcome.local': 'This device’s value applies.',
  'outcome.deleted': 'The deletion stands.',
  'outcome.kept': 'The booking is kept.',
  acknowledge: 'Acknowledge',
  'error.not-found': 'Not found.',
  'error.deleted': 'Already deleted.',
  'error.unit-mismatch': 'The unit does not match the lot.',
  'error.invalid-quantity':
    'Invalid quantity: not 0, whole numbers for pieces and packets, positive for tasks.',
  'error.workspace-linked': 'The workspace is linked to the cloud.',
  'error.attachment-size': 'The photo is still larger than 5 MB after resizing.',
  'error.attachment-format':
    'This image format cannot be read here (e.g. HEIC). Please take it as JPEG.',
  'error.invalid': 'Invalid input (e.g. empty name).',
  'error.storage': 'Saving failed:',
};

const messages: Record<Locale, Record<InventoryMessageKey, string>> = { de, en };

export function inventoryText(locale: Locale, key: InventoryMessageKey): string {
  return messages[locale][key];
}

/** Ersetzt Platzhalter {name} im Text. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/** Dateigröße lesbar (KB/MB). */
export function formatBytes(bytes: number, locale: Locale): string {
  const format = new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    maximumFractionDigits: 1,
  });
  return bytes >= 1024 * 1024
    ? `${format.format(bytes / 1024 / 1024)} MB`
    : `${format.format(bytes / 1024)} KB`;
}

/** Liest eine Mengeneingabe; akzeptiert Dezimalkomma. */
export function parseQuantity(value: string): number {
  const normalized = value.trim().replace(/\s/g, '').replace(',', '.');
  if (normalized === '' || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

export function formatQuantity(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    maximumFractionDigits: 3,
    signDisplay: 'auto',
  }).format(value);
}
