import { createContext, useContext, useEffect, type ReactNode } from 'react';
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
import { DriveSpikePage } from './spike/DriveSpikePage';
import { DropboxSpikePage } from './spike/DropboxSpikePage';
import { isThemePreference, resolveTheme, themePreferences } from './theme';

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
  const rows: [MessageKey, string][] = [
    ['diagnostics.version', buildInfo.version],
    ['diagnostics.commit', buildInfo.commit],
    ['diagnostics.builtAt', buildInfo.builtAt],
    ['diagnostics.basePath', buildInfo.basePath],
    [
      'diagnostics.displayMode',
      t(standalone ? 'diagnostics.displayMode.standalone' : 'diagnostics.displayMode.browser'),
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
    </section>
  );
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
