import { useState } from 'react';
import { useStorageInfo } from '../storageHooks';
import { useT } from '../ui';

/**
 * Dauerhafter Speicher: Ohne ihn darf der Browser die Daten bei Platzmangel löschen (P16/G5).
 * Chrome entscheidet ohne Rückfrage; abgelehnt heißt nicht endgültig.
 */
export function StorageNotice() {
  const t = useT();
  const { info, request } = useStorageInfo();
  const [denied, setDenied] = useState(false);
  if (!info || info.persisted === null) return null;
  if (info.persisted) {
    return (
      <p data-testid="storage-status" data-persisted="true">
        {t('storage.persisted')}
      </p>
    );
  }
  return (
    <div data-testid="storage-status" data-persisted="false">
      <p>{t('storage.notPersisted')}</p>
      <div className="actions">
        <button
          type="button"
          onClick={() => void request().then((granted) => setDenied(granted === false))}
        >
          {t('storage.request')}
        </button>
      </div>
      {denied && <p role="status">{t('storage.denied')}</p>}
    </div>
  );
}
