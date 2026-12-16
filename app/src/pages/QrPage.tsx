import { useEffect } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { resolveTarget } from '../labels/resolve';
import { hrefFor } from '../router';
import { Heading, useT } from '../ui';
import { activeWorkspaceStore } from '../workspace';

/**
 * Ziel eines QR-Codes (`#/q/<ID>`, 0.4 Schritt 4): sucht das Objekt auf diesem Gerät, wechselt
 * bei Bedarf den Arbeitsbereich und ersetzt die Adresse durch die Seite des Objekts (Zurück führt
 * nicht wieder hierher).
 */
export function QrPage({ id }: { id: string }) {
  const t = useT();
  const result = useRepositoryQuery((repository) => resolveTarget(repository.db, id), `qr:${id}`);
  const target = result.status === 'ready' ? result.value : undefined;

  useEffect(() => {
    if (!target) return;
    if (activeWorkspaceStore.get() !== target.workspaceId) {
      activeWorkspaceStore.select(target.workspaceId);
    }
    window.location.replace(target.href);
  }, [target]);

  return (
    <section className="card">
      {result.status === 'loading' || target ? (
        <>
          <Heading>{t('qr.heading')}</Heading>
          <p role="status">{t('qr.searching')}</p>
        </>
      ) : (
        <>
          <Heading>{t('qr.notFound')}</Heading>
          <p data-testid="qr-not-found">{t('qr.notFoundText')}</p>
          <a href={hrefFor('home')}>{t('notFound.back')}</a>
        </>
      )}
    </section>
  );
}
