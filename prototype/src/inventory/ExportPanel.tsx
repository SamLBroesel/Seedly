import { useId, useState, type ChangeEvent } from 'react';
import { createSnapshot } from '../data/backup';
import {
  BackupFormatError,
  exportBackup,
  readBackup,
  restoreBackup,
  type ParsedBackup,
} from '../data/backupFile';
import { currentDatabaseVersion, defaultDatabaseName } from '../data/db';
import { getRepository } from '../data/instance';
import type { Locale } from '../i18n';
import type { SyncServices } from '../sync/instance';
import { fill, formatBytes, type InventoryMessageKey } from './messages';

type T = (key: InventoryMessageKey) => string;

type Status =
  | { kind: 'idle' }
  | { kind: 'busy'; text: InventoryMessageKey }
  | { kind: 'exported'; name: string; size: number }
  | { kind: 'preview'; parsed: ParsedBackup }
  | { kind: 'error'; text: string };

/**
 * Sicherung und Wiederherstellung (Schritt 9, P14): ganzes Gerät mit Fotos in eine .seedly-Datei;
 * Einlesen prüft vollständig und zeigt eine Vorschau, erst die Bestätigung ersetzt die Daten.
 */
export function ExportPanel(props: { t: T; locale: Locale; services: SyncServices }) {
  const { t, locale, services } = props;
  const inputId = useId();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const busy = status.kind === 'busy';

  const download = async () => {
    setStatus({ kind: 'busy', text: 'exporting' });
    try {
      const { blob } = await exportBackup(getRepository().db, { appVersion: __APP_VERSION__ });
      const name = `seedly-sicherung-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.seedly`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setStatus({ kind: 'exported', name, size: blob.size });
    } catch (error) {
      setStatus({ kind: 'error', text: describe(error) });
    }
  };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setStatus({ kind: 'busy', text: 'importChecking' });
    readBackup(file).then(
      (parsed) => setStatus({ kind: 'preview', parsed }),
      (error: unknown) =>
        setStatus({ kind: 'error', text: `${t('importFailed')} ${describe(error)}` }),
    );
  };

  const restore = async (parsed: ParsedBackup) => {
    setStatus({ kind: 'busy', text: 'restoring' });
    try {
      // Lokale Sicherung vor dem Ersetzen (keine destruktive Änderung ohne Sicherung).
      await createSnapshot({
        databaseName: defaultDatabaseName,
        toVersion: currentDatabaseVersion,
        appVersion: __APP_VERSION__,
        reason: 'before-import',
      });
      // Kein Abgleich darf zwischen Ersetzen und Neuladen auf den alten Zustand schreiben.
      await services.controller.suspend();
      await restoreBackup(getRepository().db, parsed);
      window.sessionStorage.setItem(restoredFlag, '1');
      window.location.reload();
    } catch (error) {
      setStatus({ kind: 'error', text: `${t('importFailed')} ${describe(error)}` });
    }
  };

  const [restored] = useState(() => {
    const value = window.sessionStorage.getItem(restoredFlag) === '1';
    window.sessionStorage.removeItem(restoredFlag);
    return value;
  });

  return (
    <section className="card" aria-labelledby="export-heading" aria-busy={busy}>
      <h2 id="export-heading">{t('exportHeading')}</h2>
      <p className="muted">{t('exportIntro')}</p>
      {restored && status.kind === 'idle' && (
        <p role="status" data-testid="restore-done">
          {t('restored')}
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          onClick={() => void download()}
          disabled={busy}
          data-testid="export-backup"
        >
          {t('exportButton')}
        </button>
        <label className="file-button" htmlFor={inputId}>
          {t('importLabel')}
        </label>
        <input
          id={inputId}
          className="visually-hidden"
          type="file"
          accept=".seedly,application/octet-stream"
          disabled={busy}
          onChange={choose}
          data-testid="import-backup"
        />
      </div>
      <div role="status" aria-live="polite">
        {status.kind === 'busy' && <p>{t(status.text)}</p>}
        {status.kind === 'exported' && (
          <p data-testid="export-done">
            {fill(t('exported'), { name: status.name, size: formatBytes(status.size, locale) })}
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
          t={t}
          locale={locale}
          parsed={status.parsed}
          onRestore={() => void restore(status.parsed)}
          onCancel={() => setStatus({ kind: 'idle' })}
        />
      )}
    </section>
  );
}

const restoredFlag = 'seedly.backup.restored';

function Preview(props: {
  t: T;
  locale: Locale;
  parsed: ParsedBackup;
  onRestore: () => void;
  onCancel: () => void;
}) {
  const { t, locale, parsed, onRestore, onCancel } = props;
  const { preview } = parsed;
  const created = new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(preview.manifest.createdAt);
  return (
    <div className="notice-inline" data-testid="backup-preview">
      <h3>{t('previewHeading')}</h3>
      <p>
        {fill(t('previewMeta'), {
          date: created,
          app: preview.manifest.appVersion,
          db: preview.manifest.dbVersion,
        })}
      </p>
      <ul>
        {preview.workspaces.map((workspace) => (
          <li key={workspace.id}>{fill(t('previewWorkspace'), workspace)}</li>
        ))}
      </ul>
      <p>{fill(t('previewPhotos'), { size: formatBytes(preview.photoBytes, locale) })}</p>
      {preview.missingPhotos > 0 && (
        <p>{fill(t('previewMissing'), { count: preview.missingPhotos })}</p>
      )}
      <p>
        <strong>{t('previewWarning')}</strong>
      </p>
      <div className="actions">
        <button type="button" onClick={onRestore} data-testid="restore-backup">
          {t('restore')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </div>
  );
}

function describe(error: unknown): string {
  if (error instanceof BackupFormatError) return error.message;
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}
