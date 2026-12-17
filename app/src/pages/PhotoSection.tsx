import { useEffect, useId, useState, type ChangeEvent } from 'react';
import { getRepository } from '../data/instance';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { fill, type Locale } from '../i18n';
import { addPhoto, deletePhoto } from '../photos/actions';
import type { Attachment, PhotoOwner, Transfer } from '../photos/model';
import { jpegName, resizePhoto } from '../photos/resize';
import { useDeviceSettings } from '../settings';
import { useT, type Translate } from '../ui';
import { useAction } from './useAction';

/** Zeit, in der sich die Kamera geöffnet haben sollte (Gerätebefund Phase 0, Schritt 8). */
const cameraTimeoutMs = 2000;

interface PhotoView {
  attachment: Attachment;
  /** Inhalt liegt auf diesem Gerät. */
  local: boolean;
  transfer: Transfer | null;
}

/**
 * Fotos einer Charge (B2) oder eines Tagebucheintrags (0.5, E5): aufnehmen oder auswählen, vor dem Speichern verkleinern (JPEG,
 * höchstens 2048 px, Metadaten wie der Aufnahmeort entfallen), offline ablegen; Übertragung
 * beim nächsten Abgleich.
 */
export function PhotoSection(props: { workspaceId: string; owner: PhotoOwner; readOnly: boolean }) {
  const { owner } = props;
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const cameraId = useId();
  const fileId = useId();
  const headingId = useId();
  const { busy, run, view } = useAction();
  const [cameraHint, setCameraHint] = useState(false);
  const photos = useRepositoryQuery(async (repository) => {
    const db = repository.db;
    const index = owner.kind === 'lot' ? 'lotId' : 'entryId';
    const attachments = (await db.attachments.where(index).equals(owner.id).toArray())
      .filter((attachment) => attachment.deletedAt === null)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    return Promise.all(
      attachments.map(async (attachment): Promise<PhotoView> => ({
        attachment,
        local: (await db.blobs.where('sha256').equals(attachment.sha256).count()) > 0,
        transfer: (await db.transfers.get([attachment.workspaceId, attachment.sha256])) ?? null,
      })),
    );
  }, `photos:${owner.kind}:${owner.id}`);

  /**
   * Öffnet sich die Kamera, verliert die Seite den Fokus. Geschieht das nicht, hat Android das
   * Öffnen verweigert (häufig: Chrome fehlt die Kamera-Berechtigung) – dann erklären.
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
      const photo = await resizePhoto(file);
      await addPhoto(getRepository(), props.workspaceId, owner, {
        name: jpegName(file.name),
        mimeType: photo.mimeType,
        data: photo.data,
      });
      return fill(t('photos.added'), { size: formatSize(photo.data.byteLength, locale) });
    }).finally(() => {
      input.value = '';
    });
  };

  return (
    <section className="card" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('photos.heading')}</h2>
      <p className="muted">{t(owner.kind === 'lot' ? 'photos.intro' : 'photos.introEntry')}</p>
      {!props.readOnly && (
        <div className="actions">
          <label className="file-button" htmlFor={cameraId}>
            {t('photos.take')}
          </label>
          <input
            id={cameraId}
            className="visually-hidden"
            type="file"
            accept="image/*"
            capture="environment"
            disabled={busy}
            onClick={watchCamera}
            onChange={add}
          />
          <label className="file-button" htmlFor={fileId}>
            {t('photos.choose')}
          </label>
          <input
            id={fileId}
            className="visually-hidden"
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={add}
            data-testid="photo-file"
          />
        </div>
      )}
      {busy && <p role="status">{t('photos.processing')}</p>}
      {cameraHint && (
        <p className="notice notice--block" role="status" data-testid="camera-hint">
          {t('photos.cameraHint')}
        </p>
      )}
      {photos.status === 'ready' &&
        (photos.value.length === 0 ? (
          <p>{t('photos.none')}</p>
        ) : (
          <ul className="plain-list" data-testid="photos">
            {photos.value.map((photo) => (
              <li key={photo.attachment.id} className="photo" data-testid="photo">
                <PhotoThumb photo={photo} t={t} />
                <div>
                  <p>
                    {photo.attachment.name} · {formatSize(photo.attachment.size, locale)}
                  </p>
                  <p className="muted" data-testid="photo-status">
                    {describeStatus(photo, t)}
                  </p>
                  {!props.readOnly && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={fill(t('photos.deleteNamed'), { name: photo.attachment.name })}
                      onClick={() =>
                        void run(async () => {
                          await deletePhoto(
                            getRepository(),
                            props.workspaceId,
                            photo.attachment.id,
                          );
                          return t('photos.deleted');
                        })
                      }
                    >
                      {t('photos.delete')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ))}
      {view('photos')}
    </section>
  );
}

/** Objekt-URL des lokal gespeicherten Inhalts; null, solange er fehlt oder lädt. */
function useBlobUrl(sha256: string, enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let created: string | null = null;
    let cancelled = false;
    void getRepository()
      .db.blobs.get(sha256)
      .then((blob) => {
        if (!blob || cancelled) return;
        created = URL.createObjectURL(new Blob([blob.data], { type: blob.mimeType }));
        setUrl(created);
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [sha256, enabled]);
  return enabled ? url : null;
}

function PhotoThumb({ photo, t }: { photo: PhotoView; t: Translate }) {
  const { sha256, name } = photo.attachment;
  const url = useBlobUrl(sha256, photo.local);
  if (!url) {
    return <div className="photo-thumb photo-placeholder" aria-hidden="true" />;
  }
  return (
    <a href={url} target="_blank" rel="noopener" aria-label={fill(t('photos.open'), { name })}>
      <img className="photo-thumb" src={url} alt={name} />
    </a>
  );
}

/**
 * Kleines Vorschaubild (Zeitleiste des Tagebuchs). Fehlt der Inhalt noch (Abgleich), steht ein
 * Platzhalter mit dem Namen da.
 */
export function PhotoPreview({ attachment }: { attachment: Attachment }) {
  const url = useBlobUrl(attachment.sha256, true);
  if (!url) {
    return (
      <span className="photo-preview photo-placeholder" role="img" aria-label={attachment.name} />
    );
  }
  return <img className="photo-preview" src={url} alt={attachment.name} />;
}

function describeStatus(photo: PhotoView, t: Translate): string {
  const transfer = photo.transfer;
  if (!photo.local) {
    return transfer?.status === 'missing' ? t('photos.status.missing') : t('photos.status.loading');
  }
  if (transfer?.status === 'done') return t('photos.status.done');
  if (transfer?.status === 'uploading') {
    const percent = Math.floor((transfer.offset / photo.attachment.size) * 100);
    return fill(t('photos.status.uploading'), { percent });
  }
  return t('photos.status.pending');
}

function formatSize(bytes: number, locale: Locale): string {
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return bytes >= 1024 * 1024
    ? `${format.format(bytes / 1024 / 1024)} MB`
    : `${format.format(bytes / 1024)} KB`;
}
