import { describe, expect, it } from 'vitest';
import { readLastBackupExport, recordBackupExport, shouldRemindBackup } from './backupSchedule';

const day = 24 * 60 * 60 * 1000;

describe('Hinweis auf regelmäßige Sicherung', () => {
  it('nur bei lokalen Arbeitsbereichen und ohne frische Sicherung', () => {
    const now = 100 * day;
    expect(shouldRemindBackup({ now, lastExport: null, localOnlyWorkspaces: 1 })).toBe(true);
    expect(shouldRemindBackup({ now, lastExport: now - 6 * day, localOnlyWorkspaces: 1 })).toBe(
      false,
    );
    expect(shouldRemindBackup({ now, lastExport: now - 7 * day, localOnlyWorkspaces: 2 })).toBe(
      true,
    );
    expect(shouldRemindBackup({ now, lastExport: null, localOnlyWorkspaces: 0 })).toBe(false);
  });

  it('merkt sich den Zeitpunkt der letzten Sicherung', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
    expect(readLastBackupExport(storage)).toBeNull();
    recordBackupExport(12345, storage);
    expect(readLastBackupExport(storage)).toBe(12345);
  });
});
