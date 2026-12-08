import { z } from 'zod';
import { idSchema, timestampSchema } from '../data/model';

// Fotos an Chargen (B2, aus Phase 0 P12): Nur Metadaten werden als Operation übertragen; der
// Inhalt liegt lokal als Blob und in der Cloud unter seinem SHA-256 (inhaltsadressiert, damit
// idempotent). Vor dem Speichern verkleinert (Entscheidung Auftraggeber 2026-12-07).

/** Hartes Limit nach dem Verkleinern. */
export const maxAttachmentBytes = 5 * 1024 * 1024;

export const attachmentSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  lotId: idSchema,
  name: z.string().trim().min(1).max(200),
  mimeType: z.string().regex(/^image\/[a-z0-9.+-]+$/i),
  size: z.number().int().positive().max(maxAttachmentBytes),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Bildunterschrift, z. B. „Tüte vorn“. */
  caption: z.string().trim().min(1).max(200).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type Attachment = z.infer<typeof attachmentSchema>;

/** Lokal gespeicherter Inhalt, Schlüssel = SHA-256 (gleicher Inhalt nur einmal). Nie synchronisiert. */
export interface StoredBlob {
  sha256: string;
  mimeType: string;
  size: number;
  data: ArrayBuffer;
  storedAt: number;
}

/**
 * Übertragungszustand eines Inhalts (nur lokal). Für den wiederaufnehmbaren Upload werden
 * Sitzung und bestätigter Versatz nach jedem Teil gespeichert.
 */
export interface Transfer {
  sha256: string;
  workspaceId: string;
  /**
   * pending: noch hochzuladen; uploading: Sitzung offen; done: in der Cloud; missing: Inhalt
   * fehlt lokal und ist in der Cloud noch nicht vorhanden.
   */
  status: 'pending' | 'uploading' | 'done' | 'missing';
  sessionId: string | null;
  offset: number;
  size: number;
  lastError: string | null;
  updatedAt: number;
}
