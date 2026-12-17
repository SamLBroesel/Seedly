import { sha256Hex } from '../data/hash';
import { DomainError, type Repository } from '../data/repository';
import { attachmentSchema, maxAttachmentBytes, type Attachment, type PhotoOwner } from './model';

// Schreibaktionen für Fotos. Inhalt, Übertragungszustand und Metadaten werden in einer
// Transaktion geschrieben; nur die Metadaten gehen als Operation in die Outbox.

export interface NewPhoto {
  name: string;
  mimeType: string;
  data: ArrayBuffer;
  caption?: string | null;
}

export async function addPhoto(
  repository: Repository,
  workspaceId: string,
  owner: PhotoOwner,
  photo: NewPhoto,
): Promise<Attachment> {
  const size = photo.data.byteLength;
  if (size === 0 || size > maxAttachmentBytes) {
    throw new DomainError('attachment-size', `Größe ${size} Bytes`);
  }
  // Hash vor der Transaktion: IndexedDB-Transaktionen enden bei fremden Promises (WebCrypto).
  const sha256 = await sha256Hex(photo.data);
  return repository.mutate(async (ctx) => {
    const db = repository.db;
    const target =
      owner.kind === 'lot' ? await db.lots.get(owner.id) : await db.journalEntries.get(owner.id);
    if (!target || target.workspaceId !== workspaceId) {
      throw new DomainError('not-found', 'Bezug des Fotos nicht gefunden');
    }
    if (target.deletedAt !== null) throw new DomainError('deleted', 'Bezug ist gelöscht');
    if (!(await db.blobs.get(sha256))) {
      await db.blobs.put({
        sha256,
        mimeType: photo.mimeType,
        size,
        data: photo.data,
        storedAt: ctx.now,
      });
    }
    const transfer = await db.transfers.get([workspaceId, sha256]);
    if (!transfer || transfer.status === 'missing') {
      await db.transfers.put({
        sha256,
        workspaceId,
        status: 'pending',
        sessionId: null,
        offset: 0,
        size,
        lastError: null,
        updatedAt: ctx.now,
      });
    }
    const caption = photo.caption?.trim() ? photo.caption.trim() : null;
    const input = attachmentSchema.safeParse({
      id: ctx.newId(),
      workspaceId,
      lotId: owner.kind === 'lot' ? owner.id : null,
      ...(owner.kind === 'entry' ? { entryId: owner.id } : {}),
      name: photo.name,
      mimeType: photo.mimeType,
      size,
      sha256,
      caption,
      createdAt: ctx.now,
      updatedAt: ctx.now,
      deletedAt: null,
    });
    if (!input.success) throw new DomainError('attachment-format', 'Ungültige Fotoangaben');
    return ctx.create('attachment', workspaceId, input.data);
  });
}

export async function setPhotoCaption(
  repository: Repository,
  workspaceId: string,
  id: string,
  caption: string | null,
): Promise<void> {
  const value = caption?.trim() ? caption.trim() : null;
  if (value !== null && value.length > 200) throw new DomainError('invalid', 'Zu lang');
  await repository.mutate((ctx) => ctx.update('attachment', workspaceId, id, { caption: value }));
}

/** Löscht nur die Metadaten; der Inhalt bleibt vorerst (Entscheidung Phase 0, Schritt 8 c). */
export async function deletePhoto(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate((ctx) => ctx.remove('attachment', workspaceId, id));
}
