import { useEffect, useState, useSyncExternalStore } from 'react';
import { buildInfo } from '../buildInfo';
import { databaseStore, type DatabaseState } from '../data/instance';
import { formatDeviceReport, getDeviceLog } from '../deviceLog';
import { useMediaQuery } from '../hooks';
import { fill, type MessageKey } from '../i18n';
import { pwaStore } from '../pwa';
import { useDeviceSettings } from '../settings';
import { formatBytes } from '../storage';
import { useStorageInfo } from '../storageHooks';
import { Heading, useT, type Translate } from '../ui';
import { SyncDiagnostics } from './SyncDiagnostics';

export function DiagnosticsPage() {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const standalone = useMediaQuery('(display-mode: standalone)');
  const serviceWorker = useServiceWorkerStatus();
  const { info: storage } = useStorageInfo();
  const database = useSyncExternalStore(databaseStore.subscribe, databaseStore.getState);
  const local = useLocalFacts(database);
  const persisted =
    storage?.persisted === true
      ? t('diagnostics.storagePersisted.yes')
      : storage?.persisted === false
        ? t('diagnostics.storagePersisted.no')
        : t('diagnostics.unknown');
  const rows: [MessageKey, string][] = [
    ['diagnostics.version', buildInfo.version],
    ['diagnostics.commit', buildInfo.commit],
    ['diagnostics.builtAt', buildInfo.builtAt],
    ['diagnostics.basePath', buildInfo.basePath],
    [
      'diagnostics.displayMode',
      t(standalone ? 'diagnostics.displayMode.standalone' : 'diagnostics.displayMode.browser'),
    ],
    ['diagnostics.serviceWorker', t(serviceWorker)],
    ['diagnostics.database', describeDatabase(database, t)],
    ['diagnostics.device', local?.deviceId ?? '–'],
    ['diagnostics.pending', local ? String(local.pending) : '–'],
    ['diagnostics.storagePersisted', persisted],
    [
      'diagnostics.storageUsage',
      `${formatBytes(storage?.usageBytes ?? null, locale)} / ${formatBytes(storage?.quotaBytes ?? null, locale)}`,
    ],
    ['diagnostics.userAgent', navigator.userAgent],
  ];
  return (
    <section className="card">
      <Heading>{t('diagnostics.heading')}</Heading>
      <p>{t('diagnostics.intro')}</p>
      <dl className="facts" data-testid="diagnostics">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <SyncDiagnostics />
      <DeviceLogSection facts={rows.map(([label, value]) => [t(label), value])} locale={locale} />
    </section>
  );
}

const shownLogEntries = 30;

/** Geräteprotokoll anzeigen und als Text für Fehlermeldungen und Gerätetests kopieren. */
function DeviceLogSection({ facts, locale }: { facts: [string, string][]; locale: string }) {
  const t = useT();
  const log = getDeviceLog();
  const entries = useSyncExternalStore(log.subscribe, log.list);
  const [copy, setCopy] = useState<'none' | 'done' | 'failed'>('none');
  const report = formatDeviceReport(facts, entries);
  const copyReport = () => {
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (!clipboard) {
      setCopy('failed');
      return;
    }
    clipboard.writeText(report).then(
      () => setCopy('done'),
      () => setCopy('failed'),
    );
  };
  const recent = entries.slice(-shownLogEntries).reverse();
  return (
    <>
      <h2>{t('deviceLog.heading')}</h2>
      <p className="muted">{t('deviceLog.intro')}</p>
      {entries.length === 0 ? (
        <p>{t('deviceLog.empty')}</p>
      ) : (
        <>
          <p>{fill(t('deviceLog.recent'), { count: recent.length })}</p>
          <ul className="plain-list log-list" data-testid="device-log">
            {recent.map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <time dateTime={new Date(entry.at).toISOString()}>
                  {new Date(entry.at).toLocaleString(locale)}
                </time>{' '}
                <strong>{entry.kind}</strong> {entry.detail}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="actions">
        <button type="button" onClick={copyReport} data-testid="device-log-copy">
          {t('deviceLog.copy')}
        </button>
        <button
          type="button"
          onClick={() => {
            log.clear();
            setCopy('none');
          }}
        >
          {t('deviceLog.clear')}
        </button>
      </div>
      <p role="status">
        {copy === 'done' && t('deviceLog.copied')}
        {copy === 'failed' && t('deviceLog.copyFailed')}
      </p>
      {copy === 'failed' && (
        <textarea readOnly rows={10} value={report} aria-label={t('deviceLog.heading')} />
      )}
    </>
  );
}

/** Gerätekennung (pseudonym, für Testprotokolle) und ausstehende Änderungen. */
function useLocalFacts(database: DatabaseState) {
  const [facts, setFacts] = useState<{ deviceId: string; pending: number } | null>(null);
  useEffect(() => {
    if (database.status !== 'ready') return;
    let cancelled = false;
    const repository = database.repository;
    void Promise.all([repository.getDevice(), repository.pendingOperations()]).then(
      ([device, pending]) => {
        if (!cancelled) setFacts({ deviceId: device?.deviceId ?? '–', pending });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [database]);
  return facts;
}

function describeDatabase(state: DatabaseState, t: Translate): string {
  switch (state.status) {
    case 'opening':
      return t('diagnostics.database.opening');
    case 'outdated':
      return t('diagnostics.database.outdated');
    case 'failed':
      return fill(t('diagnostics.database.failed'), {
        reason: state.reason,
        stored: state.storedVersion ?? '–',
      });
    case 'ready':
      return state.migratedFrom === null
        ? fill(t('diagnostics.database.ready'), { version: state.version })
        : fill(t('diagnostics.database.migrated'), {
            version: state.version,
            from: state.migratedFrom,
          });
  }
}

function useServiceWorkerStatus(): MessageKey {
  const pwa = useSyncExternalStore(pwaStore.subscribe, pwaStore.getState);
  const [controlled, setControlled] = useState(() => Boolean(navigator.serviceWorker?.controller));
  useEffect(() => {
    const container = navigator.serviceWorker as ServiceWorkerContainer | undefined;
    if (!container) return;
    const onChange = () => setControlled(Boolean(container.controller));
    container.addEventListener('controllerchange', onChange);
    return () => container.removeEventListener('controllerchange', onChange);
  }, []);
  if (!pwa.supported) return 'diagnostics.serviceWorker.unsupported';
  if (controlled) return 'diagnostics.serviceWorker.active';
  if (pwa.registered) return 'diagnostics.serviceWorker.registered';
  return 'diagnostics.serviceWorker.inactive';
}
