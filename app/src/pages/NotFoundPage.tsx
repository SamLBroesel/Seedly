import { hrefFor } from '../router';
import { Heading, useT } from '../ui';

export function NotFoundPage() {
  const t = useT();
  return (
    <section className="card">
      <Heading>{t('notFound.heading')}</Heading>
      <p>{t('notFound.text')}</p>
      <a href={hrefFor('home')}>{t('notFound.back')}</a>
    </section>
  );
}
