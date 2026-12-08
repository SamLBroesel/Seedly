import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { buildInfo } from './buildInfo';
import {
  useFocusHeadingOnRouteChange,
  useMediaQuery,
  useOnline,
  useRoute,
  useStoredSetting,
} from './hooks';
import {
  detectLocale,
  isLocale,
  supportedLocales,
  translate,
  type Locale,
  type MessageKey,
} from './i18n';
import { hrefFor, type PageName, type Route } from './router';
import { databaseStore, type DatabaseState } from './data/instance';
import { formatDeviceReport, getDeviceLog } from './deviceLog';
import { InventoryPage } from './inventory/InventoryPage';
import { fill } from './inventory/messages';
import { DriveSpikePage } from './spike/DriveSpikePage';
import { DropboxSpikePage } from './spike/DropboxSpikePage';
import { isThemePreference, resolveTheme, themePreferences } from './theme';
import { applyUpdate, dismissOfflineReady, dismissUpdate, pwaStore } from './pwa';
import {
  formatBytes,
  readStorageInfo,
  requestPersistentStorage,
  type StorageInfo,
} from './storage';

type Translate = (key: MessageKey) => string;
const TranslateContext = createContext<Translate>((key) => translate('de', key));
const useT = () => useContext(TranslateContext);

export function App() {
  const [locale, setLocale] = useStoredSetting('seedly.locale', isLocale, () =>
    detectLocale(navigator.languages),
  );
  const [themePreference, setThemePreference] = useStoredSetting(
    'seedly.theme',
    isThemePreference,
    () => 'system',
  );
  const systemPrefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme = resolveTheme(themePreference, systemPrefersDark);
  const route = useRoute();
  useFocusHeadingOnRouteChange(route);

  const t: Translate = (key) => translate(locale, key);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = translate(locale, 'app.title');
  }, [locale]);

  useEffect(() => {
    if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }, [theme]);

  return (
    <TranslateContext.Provider value={t}>
      <a className="skip-link" href="#main" onClick={focusMain}>
        {t('app.skipToContent')}
      </a>
      <header className="app-header">
        <a href={hrefFor('home')} className="brand">
          <img className="logo logo--light" src="branding/logo-light.svg" alt="Seedly" />
          <img className="logo logo--dark" src="branding/logo-dark.svg" alt="Seedly" />
        </a>
        <nav aria-label={t('nav.label')}>
          <ul className="nav-list">
            <NavItem route={route} target="home" label={t('nav.home')} />
            <NavItem route={route} target="inventory" label={t('nav.inventory')} />
            <NavItem route={route} target="diagnostics" label={t('nav.diagnostics')} />
            <NavItem route={route} target="drive-test" label={t('nav.driveTest')} />
            <NavItem route={route} target="dropbox-test" label={t('nav.dropboxTest')} />
          </ul>
        </nav>
        <div className="settings">
          <LocaleSwitch locale={locale} onChange={setLocale} />
          <label className="field">
            <span>{t('settings.theme')}</span>
            <select
              value={themePreference}
              onChange={(event) => {
                if (isThemePreference(event.target.value)) setThemePreference(event.target.value);
              }}
            >
              {themePreferences.map((preference) => (
                <option key={preference} value={preference}>
                  {t(`settings.theme.${preference}`)}
                </option>
              ))}
            </select>
          </label>
          <ConnectionStatus />
        </div>
      </header>
      <p className="prototype-notice" role="note">
        {t('app.prototypeNotice')}
      </p>
      <PwaNotices />
      <main id="main" tabIndex={-1}>
        <Page route={route} locale={locale} />
      </main>
      <footer className="app-footer">
        Seedly {buildInfo.version} · {buildInfo.commit}
      </footer>
    </TranslateContext.Provider>
  );
}

function focusMain(event: React.MouseEvent) {
  // Hash-Router: Sprunganker dürfen location.hash nicht verändern.
  event.preventDefault();
  document.getElementById('main')?.focus();
}

function NavItem(props: { route: Route; target: PageName; label: string }) {
  const isCurrent = props.route.name === props.target;
  return (
    <li>
      <a href={hrefFor(props.target)} aria-current={isCurrent ? 'page' : undefined}>
        {props.label}
      </a>
    </li>
  );
}

function LocaleSwitch(props: { locale: Locale; onChange: (locale: Locale) => void }) {
  const t = useT();
  return (
    <div role="group" aria-label={t('settings.language')} className="segmented">
      {supportedLocales.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={props.locale === locale}
          onClick={() => props.onChange(locale)}
        >
          {locale.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function ConnectionStatus() {
  const t = useT();
  const online = useOnline();
  return (
    <p className="connection" role="status" data-online={online}>
      <span className="visually-hidden">{t('status.connection')}: </span>
      <span aria-hidden="true">{online ? '●' : '○'} </span>
      {online ? t('status.online') : t('status.offline')}
    </p>
  );
}

function Page({ route, locale }: { route: Route; locale: Locale }) {
  switch (route.name) {
    case 'home':
      return <HomePage />;
    case 'inventory':
      return <InventoryPage locale={locale} />;
    case 'diagnostics':
      return <DiagnosticsPage />;
    case 'drive-test':
      return <DriveSpikePage locale={locale} />;
    case 'dropbox-test':
      return <DropboxSpikePage locale={locale} />;
    case 'not-found':
      return <NotFoundPage />;
  }
}

function Heading({ children }: { children: ReactNode }) {
  return <h1 tabIndex={-1}>{children}</h1>;
}

function HomePage() {
  const t = useT();
  return (
    <section className="card">
      <Heading>{t('home.heading')}</Heading>
      <p>{t('home.text')}</p>
      <p className="muted">{t('home.nextSteps')}</p>
    </section>
  );
}

function DiagnosticsPage() {
  const t = useT();
  const standalone = useMediaQuery('(display-mode: standalone)');
  const serviceWorker = useServiceWorkerStatus();
  const [storage, reloadStorage] = useStorageInfo();
  const database = useSyncExternalStore(databaseStore.subscribe, databaseStore.getState);
  const locale = document.documentElement.lang || 'de';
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
      {storage?.persisted === false && (
        <div className="actions">
          <button type="button" onClick={() => void requestPersistentStorage().then(reloadStorage)}>
            {t('diagnostics.requestPersistence')}
          </button>
        </div>
      )}
      <DeviceLogSection facts={rows.map(([label, value]) => [t(label), value])} />
    </section>
  );
}

const shownLogEntries = 30;

/** P16: Geräteprotokoll anzeigen und als Text für das Testprotokoll kopieren. */
function DeviceLogSection({ facts }: { facts: [string, string][] }) {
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
          <ul className="plain-list" data-testid="device-log">
            {recent.map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <time dateTime={new Date(entry.at).toISOString()}>
                  {new Date(entry.at).toLocaleString(document.documentElement.lang || 'de')}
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

function PwaNotices() {
  const t = useT();
  const pwa = useSyncExternalStore(pwaStore.subscribe, pwaStore.getState);
  if (pwa.needRefresh) {
    return (
      <div className="notice" role="status">
        <span>{t('pwa.updateAvailable')}</span>
        <button type="button" onClick={() => void applyUpdate()}>
          {t('pwa.updateNow')}
        </button>
        <button type="button" onClick={dismissUpdate}>
          {t('pwa.later')}
        </button>
      </div>
    );
  }
  if (pwa.offlineReady) {
    return (
      <div className="notice" role="status">
        <span>{t('pwa.offlineReady')}</span>
        <button type="button" onClick={dismissOfflineReady}>
          {t('pwa.close')}
        </button>
      </div>
    );
  }
  return null;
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

function useStorageInfo(): [StorageInfo | null, () => void] {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void readStorageInfo().then((next) => {
      if (!cancelled) setInfo(next);
    });
    return () => {
      cancelled = true;
    };
  }, [version]);
  return [info, () => setVersion((value) => value + 1)];
}

function NotFoundPage() {
  const t = useT();
  return (
    <section className="card">
      <Heading>{t('notFound.heading')}</Heading>
      <p>{t('notFound.text')}</p>
      <a href={hrefFor('home')}>{t('notFound.back')}</a>
    </section>
  );
}
