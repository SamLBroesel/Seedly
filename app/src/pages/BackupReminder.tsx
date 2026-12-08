import { useState } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { fill } from '../i18n';
import { hrefFor } from '../router';
import { useDeviceSettings } from '../settings';
import { useT } from '../ui';
import { readLastBackupExport, shouldRemindBackup } from './backupSchedule';

/** Hinweis auf der Übersicht, solange Daten nur auf diesem Gerät liegen (0.1 Schritt 6). */
export function BackupReminder() {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const [lastExport] = useState(() => readLastBackupExport());
  const [now] = useState(() => Date.now());
  const localOnly = useRepositoryQuery(async (repository) => {
    const linked = new Set(await repository.db.syncState.toCollection().primaryKeys());
    return (await repository.db.workspaces.toCollection().primaryKeys()).filter(
      (id) => !linked.has(id),
    ).length;
  }, 'backup-reminder');
  if (localOnly.status !== 'ready') return null;
  if (!shouldRemindBackup({ now, lastExport, localOnlyWorkspaces: localOnly.value })) return null;
  const date =
    lastExport === null
      ? null
      : new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
          dateStyle: 'medium',
        }).format(lastExport);
  return (
    <div className="notice--block preview" data-testid="backup-reminder">
      <p>
        {date === null
          ? t('backupFile.reminder.never')
          : fill(t('backupFile.reminder.old'), { date })}
      </p>
      <p>
        <a href={hrefFor('settings')}>{t('backupFile.reminder.link')}</a>
      </p>
    </div>
  );
}
