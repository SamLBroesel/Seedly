import { hrefFor } from '../router';
import { Heading, useT } from '../ui';
import { StorageNotice } from './StorageNotice';

export function HomePage() {
  const t = useT();
  return (
    <>
      <section className="card">
        <Heading>{t('home.heading')}</Heading>
        <p>{t('home.text')}</p>
      </section>
      <section className="card" aria-labelledby="home-data">
        <h2 id="home-data">{t('home.data.heading')}</h2>
        <p>{t('home.data.local')}</p>
        <StorageNotice />
        <p>
          <a href={hrefFor('settings')}>{t('home.data.settingsLink')}</a>
        </p>
      </section>
    </>
  );
}
