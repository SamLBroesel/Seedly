import { useRef, useState, type ChangeEvent } from 'react';
import { createSnapshot } from '../data/backup';
import {
  BackupFormatError,
  exportBackup,
  readBackup,
  restoreBackup,
  type BackupErrorCode,
  type ParsedBackup,
} from '../data/backupFile';
import { currentDatabaseVersion, defaultDatabaseName } from '../data/db';
import { getRepository } from '../data/instance';
import { getDeviceLog } from '../deviceLog';
import { fill, type MessageKey } from '../i18n';
import { useDeviceSettings } from '../settings';
import { formatBytes } from '../storage';
import { sessionKeys } from '../storageKeys';
import { syncServicesStore } from '../sync/instance';
import { useT } from '../ui';
import { recordBackupExport } from './backupSchedule';

type Status =
  | { kind: 'idle' }
  | { kind: 'busy'; text: MessageKey }
  | { kind: 'exported'; name: string; size: number }
  | { kind: 'preview'; parsed: ParsedBackup }
  | { kind: 'error'; text: string };

const errorKey: Record<BackupErrorCode, MessageKey> = {
  'not-seedly': 'backupFile.error.not-seedly',
  prototype: 'backupFile.error.prototype',
  'unsupported-version': 'backupFile.error.unsupported-version',
  truncated: 'backupFile.error.truncated',
  manifest: 'backupFile.error.damaged',
  checksum: 'backupFile.error.damaged',
  schema: 'backupFile.error.damaged',
  'newer-version': 'backupFile.error.newer-version',
  'too-large': 'backupFile.error.too-large',
};

/**
 * Sicherung und Wiederherstellung (0.1 Schritt 6): ganzes Gerät in eine .seedly-Datei. Einlesen
 * prüft vollständig und zeigt eine Vorschau; erst die Bestätigung ersetzt die Daten, nach einer
 * lokalen Sicherung des bisherigen Stands.
 */
export function BackupPanel() {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [restored] = useState(() => {
    const value = window.sessionStorage.getItem(sessionKeys.backupRestored) === '1';
    window.sessionStorage.removeItem(sessionKeys.backupRestored);
    return value;
  });
  const busy = status.kind === 'busy';

  const describe = (error: unknown): string => {
    if (error instanceof BackupFormatError) return t(errorKey[error.code]);
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return fill(t('backupFile.error.other'), { detail });
  };

  const download = async () => {
    setStatus({ kind: 'busy', text: 'backupFile.exporting' });
    try {
      const { blob, manifest } = await exportBackup(getRepository().db, {
        appVersion: __APP_VERSION__,
      });
      const name = `seedly-sicherung-${new Date(manifest.createdAt).toISOString().slice(0, 19).replace(/:/g, '-')}.seedly`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      recordBackupExport(manifest.createdAt);
      getDeviceLog().add('backup', `Sicherung erstellt, ${blob.size} Bytes`);
      setStatus({ kind: 'exported', name, size: blob.size });
    } catch (error) {
      setStatus({ kind: 'error', text: describe(error) });
    }
  };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const element = event.currentTarget;
    const file = element.files?.[0];
    element.value = '';
    if (!file) return;
    setStatus({ kind: 'busy', text: 'backupFile.checking' });
    readBackup(file).then(
      (parsed) => setStatus({ kind: 'preview', parsed }),
      (error: unknown) => {
        getDeviceLog().add(
          'backup',
          `Sicherung abgelehnt: ${error instanceof BackupFormatError ? error.code : 'Fehler'}`,
        );
        setStatus({ kind: 'error', text: describe(error) });
      },
    );
  };

  const restore = async (parsed: ParsedBackup) => {
    setStatus({ kind: 'busy', text: 'backupFile.restoring' });
    try {
      // Keine destruktive Änderung ohne Sicherung: bisherigen Stand lokal sichern.
      await createSnapshot({
        databaseName: defaultDatabaseName,
        toVersion: currentDatabaseVersion,
        appVersion: __APP_VERSION__,
        reason: 'before-import',
      });
      // Kein Abgleich darf zwischen Ersetzen und Neuladen auf den alten Zustand schreiben.
      await syncServicesStore.get()?.controller.suspend();
      await restoreBackup(getRepository().db, parsed);
      getDeviceLog().add('backup', 'Sicherung wiederhergestellt (neues Gerät)');
      window.sessionStorage.setItem(sessionKeys.backupRestored, '1');
      window.location.reload();
    } catch (error) {
      setStatus({ kind: 'error', text: describe(error) });
    }
  };

  return (
    <div aria-busy={busy}>
      <h2 id="settings-backup">{t('backupFile.heading')}</h2>
      <p className="muted">{t('backupFile.intro')}</p>
      {restored && status.kind === 'idle' && (
        <p role="status" data-testid="restore-done">
          {t('backupFile.restored')}
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          onClick={() => void download()}
          disabled={busy}
          data-testid="export-backup"
        >
          {t('backupFile.export')}
        </button>
        <button type="button" onClick={() => input.current?.click()} disabled={busy}>
          {t('backupFile.import')}
        </button>
        <input
          ref={input}
          className="visually-hidden"
          type="file"
          accept=".seedly"
          tabIndex={-1}
          aria-hidden="true"
          disabled={busy}
          onChange={choose}
          data-testid="import-backup"
        />
      </div>
      <div role="status" aria-live="polite">
        {status.kind === 'busy' && <p>{t(status.text)}</p>}
        {status.kind === 'exported' && (
          <p data-testid="export-done">
            {fill(t('backupFile.exported'), {
              name: status.name,
              size: formatBytes(status.size, locale),
            })}
          </p>
        )}
      </div>
      {status.kind === 'error' && (
        <p role="alert" data-testid="backup-error">
          {status.text}
        </p>
      )}
      {status.kind === 'preview' && (
        <Preview
          parsed={status.parsed}
          onRestore={() => void restore(status.parsed)}
          onCancel={() => setStatus({ kind: 'idle' })}
        />
      )}
    </div>
  );
}

function Preview(props: { parsed: ParsedBackup; onRestore: () => void; onCancel: () => void }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const { manifest, workspaces } = props.parsed.preview;
  const created = new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(manifest.createdAt);
  return (
    <div className="notice--block preview" data-testid="backup-preview">
      <h3>{t('backupFile.preview.heading')}</h3>
      <p>{fill(t('backupFile.preview.meta'), { date: created, app: manifest.appVersion })}</p>
      <ul>
        {workspaces.map((workspace) => (
          <li key={workspace.id}>
            {fill(t('backupFile.preview.workspace'), {
              name: workspace.name,
              items: workspace.items,
            })}
            {workspace.linked && ` ${t('backupFile.preview.linked')}`}
            {workspace.photos > 0 &&
              ` ${fill(t('backupFile.preview.photos'), { count: workspace.photos })}`}
            {workspace.pending > 0 &&
              ` ${fill(t('backupFile.preview.pending'), { count: workspace.pending })}`}
          </li>
        ))}
      </ul>
      {props.parsed.preview.photoBytes > 0 && (
        <p>
          {fill(t('backupFile.preview.photoBytes'), {
            size: (props.parsed.preview.photoBytes / 1024 / 1024).toFixed(1),
          })}
        </p>
      )}
      {props.parsed.preview.missingPhotos > 0 && (
        <p>
          {fill(t('backupFile.preview.missingPhotos'), {
            count: props.parsed.preview.missingPhotos,
          })}
        </p>
      )}
      <p>
        <strong>{t('backupFile.preview.warning')}</strong>
      </p>
      <div className="actions">
        <button type="button" onClick={props.onRestore} data-testid="restore-backup">
          {t('backupFile.restore')}
        </button>
        <button type="button" onClick={props.onCancel}>
          {t('backupFile.cancel')}
        </button>
      </div>
    </div>
  );
}
