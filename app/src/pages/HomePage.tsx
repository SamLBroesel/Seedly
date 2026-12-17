import { hrefFor, hrefForHarvest } from '../router';
import { fill } from '../i18n';
import { Heading, useT } from '../ui';
import { useWorkspaces } from '../workspace';
import { BackupReminder } from './BackupReminder';
import { QuickActions } from './GroupPage';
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
      <section className="card" aria-labelledby="home-quick">
        <h2 id="home-quick">{t('quick.heading')}</h2>
        <p className="muted">{t('quick.intro')}</p>
        <QuickActions harvest={hrefForHarvest()} subject={null} />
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
