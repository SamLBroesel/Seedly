import { useEffect, useSyncExternalStore } from 'react';
import { databaseStore } from './data/instance';
import { buildInfo } from './buildInfo';
import { useFocusHeadingOnRouteChange, useOnline, useRoute } from './hooks';
import { translate, type MessageKey } from './i18n';
import { DatabaseNotice } from './pages/DatabaseNotice';
import { CalendarPage } from './pages/CalendarPage';
import { CultivationPage } from './pages/CultivationPage';
import { DiagnosticsPage } from './pages/DiagnosticsPage';
import { GroupPage } from './pages/GroupPage';
import { IndividualPlantPage } from './pages/IndividualPlantPage';
import { LabelsPage } from './pages/LabelsPage';
import { JournalEntryPage, JournalPage } from './pages/JournalPage';
import { HarvestPage } from './pages/HarvestPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { ReviewPage } from './pages/ReviewPage';
import { QrPage } from './pages/QrPage';
import { GardenPage } from './pages/GardenPage';
import { HomePage } from './pages/HomePage';
import { InventoryPage } from './pages/InventoryPage';
import { LocationsPage } from './pages/LocationsPage';
import { LotPage } from './pages/LotPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlantPage } from './pages/PlantPage';
import { PlantsPage } from './pages/PlantsPage';
import { PlanningPage } from './pages/PlanningPage';
import { RulesPage } from './pages/RulesPage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { ShoppingPage } from './pages/ShoppingPage';
import { SyncPage } from './pages/SyncPage';
import { WorkspacesPage } from './pages/WorkspacesPage';
import { applyUpdate, dismissOfflineReady, dismissUpdate, pwaStore } from './pwa';
import { hrefFor, type PageName, type Route } from './router';
import { useDeviceSettings } from './settings';
import { TranslateContext, useT, type Translate } from './ui';
import { useWorkspaces } from './workspace';
import { useRuleRunner } from './rules/useRuleRunner';

/**
 * Hauptbereiche (D6: nur vorhandene; 0.3 Entscheidung C1: höchstens vier, Pflanzen und Bestand
 * zusammen, Einstellungen in der Kopfzeile). Kalender folgt in 0.3 Schritt 3.
 * Icons aus assets/branding/icons (dekorativ, die Beschriftung trägt die Bedeutung).
 */
const navigation: { target: PageName; label: MessageKey; icon: string }[] = [
  { target: 'home', label: 'nav.home', icon: 'dashboard' },
  { target: 'garden', label: 'nav.garden', icon: 'bed' },
  { target: 'calendar', label: 'nav.calendar', icon: 'calendar' },
  { target: 'inventory', label: 'nav.inventory', icon: 'storage' },
];

/** Seiten, die in der Navigation unter einem Hauptbereich hervorgehoben werden. */
const sectionOf: Record<Exclude<Route['name'], 'not-found'>, PageName> = {
  home: 'home',
  garden: 'garden',
  areas: 'garden',
  planning: 'garden',
  journal: 'garden',
  journalEntry: 'garden',
  harvest: 'garden',
  statistics: 'garden',
  review: 'garden',
  calendar: 'calendar',
  rules: 'calendar',
  group: 'garden',
  individual: 'garden',
  labels: 'garden',
  qr: 'home',
  plants: 'inventory',
  plant: 'inventory',
  inventory: 'inventory',
  locations: 'inventory',
  shopping: 'inventory',
  search: 'home',
  lot: 'inventory',
  settings: 'settings',
  diagnostics: 'settings',
  workspaces: 'settings',
  sync: 'settings',
};

export function App() {
  const [settings] = useDeviceSettings();
  const route = useRoute();
  useFocusHeadingOnRouteChange(route);

  const t: Translate = (key) => translate(settings.locale, key);
  useFirstWorkspace(translate(settings.locale, 'workspaces.defaultName'));
  useRuleRunner();

  useEffect(() => {
    document.documentElement.lang = settings.locale;
    document.title = translate(settings.locale, 'app.title');
  }, [settings.locale]);

  return (
    <TranslateContext.Provider value={t}>
      <img className="app-background" src="branding/hills.svg" alt="" aria-hidden="true" />
      <a className="skip-link" href="#main" onClick={focusMain}>
        {t('app.skipToContent')}
      </a>
      <header className="app-header">
        <a href={hrefFor('home')} className="brand">
          <img className="logo" src="branding/logo-light.svg" alt="Seedly" />
        </a>
        <WorkspaceLink />
        <ConnectionStatus />
        <a
          href={hrefFor('search')}
          className="header-search"
          aria-current={route.name === 'search' ? 'page' : undefined}
        >
          <img src="branding/icons/search.svg" alt="" width="24" height="24" />
          <span className="visually-hidden">{t('search.heading')}</span>
        </a>
        <a
          href={hrefFor('settings')}
          className="header-search"
          aria-current={
            route.name !== 'not-found' && sectionOf[route.name] === 'settings' ? 'page' : undefined
          }
        >
          <img src="branding/icons/settings.svg" alt="" width="24" height="24" />
          <span className="visually-hidden">{t('nav.settings')}</span>
        </a>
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

/**
 * Verbindungsstatus kompakt: Symbol in Farbe **und** Form (gefüllt = online, Ring mit Strich =
 * offline), damit er nicht nur über Farbe erkennbar ist (WCAG 1.4.1). Text für Screenreader;
 * auf breiten Bildschirmen auch sichtbar.
 */
function ConnectionStatus() {
  const t = useT();
  const online = useOnline();
  const label = online ? t('status.online') : t('status.offline');
  return (
    <p className="connection" role="status" data-online={online} title={label}>
      <svg
        className="connection-icon"
        viewBox="0 0 16 16"
        width="16"
        height="16"
        aria-hidden="true"
      >
        {online ? (
          <circle cx="8" cy="8" r="7" fill="currentColor" />
        ) : (
          <>
            <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
            <line x1="3" y1="13" x2="13" y2="3" stroke="currentColor" strokeWidth="2" />
          </>
        )}
      </svg>
      <span className="connection-text">
        <span className="visually-hidden">{t('status.connection')}: </span>
        {label}
      </span>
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
    case 'sync':
      return <SyncPage />;
    case 'plants':
      return <PlantsPage />;
    case 'plant':
      return <PlantPage plantRef={route.ref} />;
    case 'inventory':
      return <InventoryPage />;
    case 'locations':
      return <LocationsPage />;
    case 'search':
      return <SearchPage />;
    case 'garden':
      return <CultivationPage />;
    case 'areas':
      return <GardenPage />;
    case 'planning':
      return <PlanningPage />;
    case 'calendar':
      return <CalendarPage />;
    case 'rules':
      return <RulesPage />;
    case 'group':
      return <GroupPage groupId={route.id} />;
    case 'labels':
      return <LabelsPage />;
    case 'journal':
      return <JournalPage />;
    case 'journalEntry':
      return <JournalEntryPage entryId={route.id} />;
    case 'harvest':
      return <HarvestPage />;
    case 'statistics':
      return <StatisticsPage />;
    case 'review':
      return <ReviewPage />;
    case 'qr':
      return <QrPage id={route.id} />;
    case 'individual':
      return <IndividualPlantPage plantId={route.id} />;
    case 'shopping':
      return <ShoppingPage />;
    case 'lot':
      return <LotPage lotId={route.id} />;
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
