import { storageKeys } from '../storageKeys';

// Hinweis auf regelmäßige Sicherung (0.1 Schritt 6). Vorschlag, vom Auftraggeber zu bestätigen:
// erscheint, solange mindestens ein Arbeitsbereich nur auf diesem Gerät liegt und die letzte
// .seedly-Sicherung dieses Geräts fehlt oder älter als 7 Tage ist.

export const backupReminderDays = 7;
const dayMs = 24 * 60 * 60 * 1000;

export function shouldRemindBackup(input: {
  now: number;
  lastExport: number | null;
  localOnlyWorkspaces: number;
}): boolean {
  if (input.localOnlyWorkspaces === 0) return false;
  if (input.lastExport === null) return true;
  return input.now - input.lastExport >= backupReminderDays * dayMs;
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function readLastBackupExport(
  storage: KeyValueStorage = window.localStorage,
): number | null {
  try {
    const value = Number(storage.getItem(storageKeys.lastBackupExport));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function recordBackupExport(
  at: number,
  storage: KeyValueStorage = window.localStorage,
): void {
  try {
    storage.setItem(storageKeys.lastBackupExport, String(at));
  } catch {
    // Ohne localStorage erscheint der Hinweis weiter; die Sicherung selbst ist davon unberührt.
  }
}
