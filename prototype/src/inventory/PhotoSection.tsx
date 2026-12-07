import { useEffect, useId, useState, type ChangeEvent } from 'react';
import { getRepository } from '../data/instance';
import type { AttachmentView } from '../data/repository';
import { useLiveQuery } from '../data/useLiveQuery';
import type { Locale } from '../i18n';
import { fill, type InventoryMessageKey } from './messages';
import { jpegName, resizePhoto } from './resizePhoto';

type T = (key: InventoryMessageKey) => string;

/** Zeit, in der sich die Kamera geöffnet haben sollte. */
const cameraTimeoutMs = 2000;
type Run = (action: () => Promise<unknown>) => Promise<boolean>;

/**
 * Fotos einer Charge (P12): offline aufnehmen oder auswählen, Originaldatei lokal speichern.
 * Der Upload läuft beim nächsten Abgleich; der Hash dient dem Vergleich zwischen Geräten.
 */
export function PhotoSection(props: { t: T; run: Run; locale: Locale; lotId: string }) {
  const { t, run, locale, lotId } = props;
  const cameraId = useId();
  const fileId = useId();
  const photos = useLiveQuery(() => getRepository().listAttachments(lotId), `attachments:${lotId}`);

  const [cameraHint, setCameraHint] = useState(false);

  /**
   * Öffnet sich die Kamera, verliert die Seite den Fokus. Geschieht das nicht, hat Android das
   * Öffnen verweigert (häufig: Chrome fehlt die Kamera-Berechtigung). Die Web-App erfährt davon
   * sonst nichts – deshalb nach kurzer Zeit erklären statt still zu bleiben.
   */
  const watchCamera = () => {
    setCameraHint(false);
    let opened = false;
    const mark = () => {
      opened = true;
    };
    window.addEventListener('blur', mark);
    document.addEventListener('visibilitychange', mark);
    window.setTimeout(() => {
      window.removeEventListener('blur', mark);
      document.removeEventListener('visibilitychange', mark);
      if (!opened) setCameraHint(true);
    }, cameraTimeoutMs);
  };

  const add = (event: ChangeEvent<HTMLInputElement>) => {
    setCameraHint(false);
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    void run(async () => {
      // Vor dem Speichern verkleinern; Hash und Upload beziehen sich auf das verkleinerte Bild.
      const photo = await resizePhoto(file);
      return getRepository().addAttachment({
        lotId,
        name: jpegName(file.name),
        mimeType: photo.mimeType,
        data: photo.data,
      });
    }).finally(() => {
      input.value = '';
    });
  };

  return (
    <>
      <div className="actions">
        <label className="file-button" htmlFor={cameraId}>
          {t('takePhoto')}
        </label>
        <input
          id={cameraId}
          className="visually-hidden"
          type="file"
          accept="image/*"
          capture="environment"
          onClick={watchCamera}
          onChange={add}
        />
        <label className="file-button" htmlFor={fileId}>
          {t('choosePhoto')}
        </label>
        <input
          id={fileId}
          className="visually-hidden"
          type="file"
          accept="image/*"
          onChange={add}
        />
      </div>
      {cameraHint && (
        <p className="notice-inline" role="status" data-testid="camera-hint">
          {t('cameraNotOpened')}
        </p>
      )}
      {photos.status === 'ready' &&
        (photos.value.length === 0 ? (
          <p className="muted">{t('noPhotos')}</p>
        ) : (
          <ul className="plain-list" data-testid="photos">
            {photos.value.map((view) => (
              <li key={view.attachment.id} className="photo" data-testid="photo">
                <PhotoThumb view={view} t={t} />
                <div>
                  <p>
                    {view.attachment.name} · {formatSize(view.attachment.size, locale)}
                  </p>
                  <p data-testid="photo-status">{describeStatus(view, t)}</p>
                  <p className="muted">
                    {t('photoHash')}: <code>{view.attachment.sha256.slice(0, 16)}…</code>
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void run(() => getRepository().deleteAttachment(view.attachment.id))
                    }
                  >
                    {t('deletePhoto')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ))}
    </>
  );
}

function PhotoThumb({ view, t }: { view: AttachmentView; t: T }) {
  const [url, setUrl] = useState<string | null>(null);
  const { sha256, name } = view.attachment;
  useEffect(() => {
    if (!view.local) return;
    let created: string | null = null;
    let cancelled = false;
    void getRepository()
      .getBlob(sha256)
      .then((blob) => {
        if (!blob || cancelled) return;
        created = URL.createObjectURL(new Blob([blob.data], { type: blob.mimeType }));
        setUrl(created);
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [sha256, view.local]);
  if (!view.local || !url) {
    return <div className="photo-thumb photo-placeholder" aria-hidden="true" />;
  }
  return (
    <a href={url} target="_blank" rel="noopener" aria-label={`${t('openPhoto')}: ${name}`}>
      <img className="photo-thumb" src={url} alt={name} />
    </a>
  );
}

function describeStatus(view: AttachmentView, t: T): string {
  const transfer = view.transfer;
  if (!view.local) return transfer?.status === 'missing' ? t('photo.missing') : t('photo.loading');
  if (transfer?.status === 'done') return t('photo.cloud');
  if (transfer?.status === 'uploading') {
    const percent = Math.floor((transfer.offset / view.attachment.size) * 100);
    return fill(t('photo.uploading'), { percent });
  }
  return t('photo.pending');
}

function formatSize(bytes: number, locale: Locale): string {
  const format = new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    maximumFractionDigits: 1,
  });
  return bytes >= 1024 * 1024
    ? `${format.format(bytes / 1024 / 1024)} MB`
    : `${format.format(bytes / 1024)} KB`;
}
