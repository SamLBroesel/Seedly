import { useEffect, useSyncExternalStore } from 'react';
import { databaseStore } from './data/instance';
import { buildInfo } from './buildInfo';
import { useFocusHeadingOnRouteChange, useMediaQuery, useOnline, useRoute } from './hooks';
import { translate, type MessageKey } from './i18n';
import { DatabaseNotice } from './pages/DatabaseNotice';
import { DiagnosticsPage } from './pages/DiagnosticsPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SettingsPage } from './pages/SettingsPage';
import { WorkspacesPage } from './pages/WorkspacesPage';
import { applyUpdate, dismissOfflineReady, dismissUpdate, pwaStore } from './pwa';
import { hrefFor, type PageName, type Route } from './router';
import { useDeviceSettings } from './settings';
import { resolveTheme } from './theme';
import { TranslateContext, useT, type Translate } from './ui';
import { useWorkspaces } from './workspace';

/**
 * Hauptbereiche (D6: nur vorhandene). Diagnose ist über die Einstellungen erreichbar.
 * Icons aus assets/branding/icons (dekorativ, die Beschriftung trägt die Bedeutung).
 */
const navigation: { target: PageName; label: MessageKey; icon: string }[] = [
  { target: 'home', label: 'nav.home', icon: 'dashboard' },
  { target: 'settings', label: 'nav.settings', icon: 'settings' },
];

/** Seiten, die in der Navigation unter einem Hauptbereich hervorgehoben werden. */
const sectionOf: Record<PageName, PageName> = {
  home: 'home',
  settings: 'settings',
  diagnostics: 'settings',
  workspaces: 'settings',
};

export function App() {
  const [settings] = useDeviceSettings();
  const systemPrefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme = resolveTheme(settings.theme, systemPrefersDark);
  const route = useRoute();
  useFocusHeadingOnRouteChange(route);

  const t: Translate = (key) => translate(settings.locale, key);
  useFirstWorkspace(translate(settings.locale, 'workspaces.defaultName'));

  useEffect(() => {
    document.documentElement.lang = settings.locale;
    document.title = translate(settings.locale, 'app.title');
  }, [settings.locale]);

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
        <WorkspaceLink />
        <ConnectionStatus />
      </header>
      <nav className="app-nav" aria-label={t('nav.label')}>
        <ul>
          {navigation.map((item) => (
            <li key={item.target}>
              <a
                href={hrefFor(item.target)}
                aria-current={
                  route.name !== 'not-found' && sectionOf[route.name] === item.target
                    ? 'page'
                    : undefined
                }
              >
                <img src={`branding/icons/${item.icon}.svg`} alt="" width="24" height="24" />
                <span>{t(item.label)}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <PwaNotices />
      <DatabaseNotice />
      <main id="main" tabIndex={-1}>
        <Page route={route} />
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

/**
 * Erster Start ohne Konto: einen Arbeitsbereich mit vorgeschlagenem Namen anlegen, sobald die
 * Datenbank bereit ist (kein Pflicht-Dialog; umbenennen jederzeit möglich).
 */
function useFirstWorkspace(defaultName: string) {
  const database = useSyncExternalStore(databaseStore.subscribe, databaseStore.getState);
  useEffect(() => {
    if (database.status !== 'ready') return;
    void database.repository.ensureWorkspace(defaultName).catch(() => undefined);
    // Nur einmal je geöffneter Datenbank; der Name zählt nur beim allerersten Start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [database]);
}

/** Aktiver Arbeitsbereich im Kopf; führt zur Verwaltung (wechseln, anlegen). */
function WorkspaceLink() {
  const t = useT();
  const state = useWorkspaces();
  if (state.status !== 'ready' || !state.active) return null;
  return (
    <a className="workspace-link" href={hrefFor('workspaces')} data-testid="active-workspace">
      <span className="visually-hidden">{t('workspaces.current')}: </span>
      {state.active.name}
    </a>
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

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <HomePage />;
    case 'settings':
      return <SettingsPage />;
    case 'diagnostics':
      return <DiagnosticsPage />;
    case 'workspaces':
      return <WorkspacesPage />;
    case 'not-found':
      return <NotFoundPage />;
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
