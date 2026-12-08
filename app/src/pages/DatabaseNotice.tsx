import { useState, useSyncExternalStore } from 'react';
import { databaseStore } from '../data/instance';
import { fill } from '../i18n';
import { useT } from '../ui';
import { LocalBackups } from './LocalBackups';

/**
 * Zustand der lokalen Datenbank über allen Seiten: veraltetes Fenster, fehlgeschlagener Start
 * (mit Sicherungen zum Herunterladen) oder Hinweis nach einer Migration.
 */
export function DatabaseNotice() {
  const t = useT();
  const state = useSyncExternalStore(databaseStore.subscribe, databaseStore.getState);
  const [dismissed, setDismissed] = useState(false);
  switch (state.status) {
    case 'opening':
      return null;
    case 'outdated':
      return (
        <div className="notice" role="alert" data-testid="database-notice">
          <span>{t('db.outdated')}</span>
          <button type="button" onClick={() => window.location.reload()}>
            {t('db.reload')}
          </button>
        </div>
      );
    case 'failed':
      return (
        <section className="notice notice--block" role="alert" data-testid="database-notice">
          <p>
            <strong>{t(`db.failed.${state.reason}`)}</strong>
          </p>
          {state.storedVersion !== null && state.reason !== 'newer-version' && (
            <p>{fill(t('db.keptVersion'), { version: state.storedVersion })}</p>
          )}
          <p className="muted">
            {t('db.detail')}: <code>{state.detail}</code>
          </p>
          <LocalBackups headingLevel={3} />
        </section>
      );
    case 'ready':
      if (state.migratedFrom === null || dismissed) return null;
      return (
        <div className="notice" role="status" data-testid="database-notice">
          <span>{fill(t('db.migrated'), { from: state.migratedFrom, to: state.version })}</span>
          <button type="button" onClick={() => setDismissed(true)}>
            {t('pwa.close')}
          </button>
        </div>
      );
  }
}
