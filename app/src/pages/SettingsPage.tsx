import { supportedLocales } from '../i18n';
import { hrefFor } from '../router';
import { useDeviceSettings } from '../settings';
import { isThemePreference, themePreferences } from '../theme';
import { Heading, useT } from '../ui';
import { LeftoversNotice } from './LeftoversNotice';
import { BackupPanel } from './BackupPanel';
import { LocalBackups } from './LocalBackups';
import { StorageNotice } from './StorageNotice';

export function SettingsPage() {
  const t = useT();
  const [settings, update] = useDeviceSettings();
  return (
    <>
      <section className="card">
        <Heading>{t('settings.heading')}</Heading>
        <p className="muted">{t('settings.intro')}</p>
        <ul className="plain-list link-list">
          <li>
            <a href={hrefFor('workspaces')}>{t('settings.workspacesLink')}</a>
          </li>
          <li>
            <a href={hrefFor('sync')}>{t('settings.syncLink')}</a>
          </li>
        </ul>
        <fieldset className="choice">
          <legend>{t('settings.language')}</legend>
          {supportedLocales.map((locale) => (
            <label key={locale}>
              <input
                type="radio"
                name="locale"
                value={locale}
                checked={settings.locale === locale}
                onChange={() => update({ locale })}
              />
              <span lang={locale}>{t(`settings.language.${locale}`)}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="choice">
          <legend>{t('settings.theme')}</legend>
          {themePreferences.map((theme) => (
            <label key={theme}>
              <input
                type="radio"
                name="theme"
                value={theme}
                checked={settings.theme === theme}
                onChange={(event) => {
                  if (isThemePreference(event.target.value)) update({ theme: event.target.value });
                }}
              />
              <span>{t(`settings.theme.${theme}`)}</span>
            </label>
          ))}
        </fieldset>
      </section>
      <section className="card" aria-labelledby="settings-storage">
        <h2 id="settings-storage">{t('settings.storage')}</h2>
        <StorageNotice />
        <LeftoversNotice />
      </section>
      <section className="card" aria-labelledby="settings-backup">
        <BackupPanel />
      </section>
      <section className="card">
        <LocalBackups />
      </section>
      <section className="card" aria-labelledby="settings-help">
        <h2 id="settings-help">{t('settings.help')}</h2>
        <p>
          <a href={hrefFor('diagnostics')}>{t('settings.diagnosticsLink')}</a>
        </p>
      </section>
    </>
  );
}
