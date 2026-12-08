import { useEffect, useState } from 'react';
import {
  findLeftovers,
  hasLeftovers,
  removeLeftovers,
  type Leftovers,
} from '../prototypeLeftovers';
import { useT } from '../ui';

/** Reste des Prototyps im Browser anzeigen und auf Wunsch entfernen (D3). */
export function LeftoversNotice() {
  const t = useT();
  const [leftovers, setLeftovers] = useState<Leftovers | null>(null);
  const [state, setState] = useState<'idle' | 'confirm' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    findLeftovers().then(
      (found) => {
        if (!cancelled) setLeftovers(found);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === 'done') {
    return (
      <p role="status" data-testid="leftovers">
        {t('leftovers.removed')}
      </p>
    );
  }
  if (!leftovers || !hasLeftovers(leftovers)) return null;
  return (
    <div data-testid="leftovers">
      <h3>{t('leftovers.heading')}</h3>
      <p>{t('leftovers.text')}</p>
      {state === 'confirm' ? (
        <div className="actions">
          <button
            type="button"
            className="danger"
            onClick={() =>
              void removeLeftovers(leftovers).then(
                () => setState('done'),
                (reason: unknown) => {
                  setError(reason instanceof Error ? reason.message : String(reason));
                  setState('error');
                },
              )
            }
          >
            {t('leftovers.confirm')}
          </button>
          <button type="button" onClick={() => setState('idle')}>
            {t('workspaces.cancel')}
          </button>
        </div>
      ) : (
        <div className="actions">
          <button type="button" onClick={() => setState('confirm')}>
            {t('leftovers.remove')}
          </button>
        </div>
      )}
      {state === 'error' && (
        <p role="alert" className="form-error">
          {t('leftovers.failed')} ({error})
        </p>
      )}
    </div>
  );
}
