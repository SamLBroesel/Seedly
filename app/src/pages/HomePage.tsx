import { hrefFor } from '../router';
import { fill } from '../i18n';
import { Heading, useT } from '../ui';
import { useWorkspaces } from '../workspace';
import { BackupReminder } from './BackupReminder';
import { InventoryOverview } from './InventoryOverview';
import { TodayOverview } from './TodayOverview';
import { StorageNotice } from './StorageNotice';

export function HomePage() {
  const t = useT();
  const workspaces = useWorkspaces();
  return (
    <>
      <section className="card">
        <Heading>{t('home.heading')}</Heading>
        <p>{t('home.text')}</p>
        {workspaces.status === 'ready' && workspaces.active && (
          <p data-testid="home-workspace">
            {fill(t('home.workspace'), { name: workspaces.active.name })}{' '}
            <a href={hrefFor('workspaces')}>{t('home.workspaceLink')}</a>
          </p>
        )}
      </section>
      <TodayOverview />
      <InventoryOverview />
      <section className="card" aria-labelledby="home-data">
        <h2 id="home-data">{t('home.data.heading')}</h2>
        <p>{t('home.data.local')}</p>
        <StorageNotice />
        <BackupReminder />
        <p>
          <a href={hrefFor('settings')}>{t('home.data.settingsLink')}</a>
        </p>
      </section>
    </>
  );
}
