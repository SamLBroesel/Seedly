import type { Locale } from '../i18n';

const de = {
  heading: 'Bestand',
  intro:
    'Lokale Datenbank (IndexedDB) mit Outbox. Alle Änderungen funktionieren offline und bleiben nach einem Neustart erhalten. Noch keine Synchronisierung.',
  defaultWorkspace: 'Mein Garten',
  workspace: 'Arbeitsbereich',
  loading: 'Wird geladen …',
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
  quantityHint: 'Zugang positiv, Entnahme negativ',
  reason: 'Grund',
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
  'error.not-found': 'Nicht gefunden.',
  'error.deleted': 'Bereits gelöscht.',
  'error.unit-mismatch': 'Die Einheit passt nicht zur Charge.',
  'error.invalid-quantity':
    'Ungültige Menge: nicht 0, bei Stück und Tüten ganzzahlig, bei Aufgaben positiv.',
  'error.invalid': 'Eingabe ungültig (z. B. leerer Name).',
  'error.storage': 'Speichern fehlgeschlagen:',
} as const;

export type InventoryMessageKey = keyof typeof de;

const en: Record<InventoryMessageKey, string> = {
  heading: 'Inventory',
  intro:
    'Local database (IndexedDB) with outbox. All changes work offline and survive a restart. No synchronisation yet.',
  defaultWorkspace: 'My garden',
  workspace: 'Workspace',
  loading: 'Loading …',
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
  quantityHint: 'Positive for additions, negative for withdrawals',
  reason: 'Reason',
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
  'error.not-found': 'Not found.',
  'error.deleted': 'Already deleted.',
  'error.unit-mismatch': 'The unit does not match the lot.',
  'error.invalid-quantity':
    'Invalid quantity: not 0, whole numbers for pieces and packets, positive for tasks.',
  'error.invalid': 'Invalid input (e.g. empty name).',
  'error.storage': 'Saving failed:',
};

const messages: Record<Locale, Record<InventoryMessageKey, string>> = { de, en };

export function inventoryText(locale: Locale, key: InventoryMessageKey): string {
  return messages[locale][key];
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
