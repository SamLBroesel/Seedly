import { useEffect, useState } from 'react';
import { listSnapshots, readSnapshot, snapshotToJson, type SnapshotInfo } from '../data/backup';
import { defaultDatabaseName } from '../data/db';
import { fill, type MessageKey } from '../i18n';
import { useDeviceSettings } from '../settings';
import { useT } from '../ui';

const reasonKey: Record<SnapshotInfo['reason'], MessageKey> = {
  'before-migration': 'backups.entry.migration',
  'before-delete': 'backups.entry.delete',
  'before-import': 'backups.entry.import',
};

/** Lokale Sicherungen (vor Migration, Löschen, Wiederherstellen) als JSON herunterladen. */
export function LocalBackups({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const [snapshots, setSnapshots] = useState<SnapshotInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    listSnapshots(defaultDatabaseName).then(
      (list) => {
        if (!cancelled) setSnapshots(list);
      },
      (reason: unknown) => {
        if (!cancelled) setError(String(reason));
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const download = async (info: SnapshotInfo) => {
    const snapshot = await readSnapshot(defaultDatabaseName, info.id);
    if (!snapshot) return;
    const url = URL.createObjectURL(
      new Blob([snapshotToJson(snapshot)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `seedly-lokale-sicherung-${new Date(info.createdAt).toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const date = new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (
    <>
      <Heading>{t('backups.heading')}</Heading>
      <p className="muted">{t('backups.intro')}</p>
      {error && <p role="alert">{error}</p>}
      {snapshots?.length === 0 && <p>{t('backups.none')}</p>}
      {snapshots && snapshots.length > 0 && (
        <ul className="plain-list" data-testid="backups">
          {snapshots.map((info) => (
            <li key={info.id} className="row">
              <span>
                {fill(t(reasonKey[info.reason]), {
                  date: date.format(info.createdAt),
                  from: info.fromVersion,
                  to: info.toVersion,
                  rows: info.rowCount,
                })}
              </span>
              <button type="button" onClick={() => void download(info).catch(() => undefined)}>
                {t('backups.download')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
