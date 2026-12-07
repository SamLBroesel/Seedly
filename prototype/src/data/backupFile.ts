import { z } from 'zod';
import {
  attachmentSchema,
  conflictKinds,
  entityTypeSchema,
  lotSchema,
  maxAttachmentBytes,
  movementSchema,
  noteSchema,
  outboxEntrySchema,
  schemaVersion,
  taskSchema,
  workspaceSchema,
  type OutboxEntry,
} from '../domain/model';
import { allTables, currentDatabaseVersion, type SeedlyDatabase } from './db';
import { sha256Hex } from './hash';
import { uuidv7 } from './ids';

// Sicherung und Wiederherstellung (Schritt 9, P14). Entscheidungen Auftraggeber 2026-12-07:
// eigenes Containerformat (keine Bibliothek), Umfang ganzes Gerät, Wiederherstellung als neues Gerät.
//
// Aufbau einer .seedly-Datei (alle Zahlen little-endian):
//   8 Byte  Kennung "SEEDLYBK"
//   4 Byte  Formatversion (1)
//   4 Byte  Länge des Manifests in Byte
//   n Byte  Manifest (JSON, UTF-8): Versionen, Zählungen, Lage und SHA-256 jedes Abschnitts
//   Rumpf   Daten (JSON, UTF-8), danach die Fotos unverändert hintereinander
// Abschnitte werden einzeln gelesen und per SHA-256 geprüft; der Import gilt als nicht
// vertrauenswürdig (SEEDLY-SECURITY) und wird vollständig validiert, bevor etwas ersetzt wird.

const magic = 'SEEDLYBK';
export const backupFormatVersion = 1;
const prefixBytes = 16;
const maxManifestBytes = 1024 * 1024;
const maxDataBytes = 200 * 1024 * 1024;

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const section = z.object({
  offset: z.number().int().nonnegative(),
  length: z.number().int().nonnegative(),
  sha256,
});

export const manifestSchema = z.object({
  format: z.literal('seedly-backup'),
  formatVersion: z.literal(backupFormatVersion),
  createdAt: z.number().int().nonnegative(),
  appVersion: z.string().max(100),
  dbVersion: z.number().int().positive(),
  schemaVersion: z.literal(schemaVersion),
  deviceId: z.uuid(),
  data: section,
  attachments: z
    .array(
      section
        .extend({ mimeType: z.string().max(100) })
        .refine((s) => s.length <= maxAttachmentBytes),
    )
    .max(100_000),
});
export type BackupManifest = z.infer<typeof manifestSchema>;

const hlcState = z.object({
  wallMs: z.number().int().nonnegative(),
  counter: z.number().int().nonnegative(),
});

const dataSchema = z.object({
  workspaces: z.array(workspaceSchema),
  lots: z.array(lotSchema),
  movements: z.array(movementSchema),
  notes: z.array(noteSchema),
  tasks: z.array(taskSchema),
  attachments: z.array(attachmentSchema),
  versions: z.array(
    z.object({
      key: z.string().max(200),
      workspaceId: z.uuid(),
      entityType: entityTypeSchema,
      entityId: z.uuid(),
      fields: z.record(z.string(), z.string()),
    }),
  ),
  appliedOps: z.array(
    z.object({
      operationId: z.uuid(),
      workspaceId: z.uuid(),
      deviceId: z.uuid(),
      deviceSeq: z.number().int().positive(),
      hlc: z.string().min(1),
      appliedAt: z.number().int().nonnegative(),
    }),
  ),
  syncState: z.array(
    z.object({
      workspaceId: z.uuid(),
      cursors: z.record(z.string(), z.number().int().nonnegative()),
      lastSyncAt: z.number().int().nonnegative().nullable(),
      lastError: z.string().nullable(),
    }),
  ),
  conflicts: z.array(
    z.object({
      id: z.string().max(300),
      workspaceId: z.uuid(),
      entityType: entityTypeSchema,
      entityId: z.uuid(),
      kind: z.enum(conflictKinds),
      field: z.string().nullable(),
      localValue: z.unknown(),
      remoteValue: z.unknown(),
      outcome: z.enum(['remote', 'local', 'deleted', 'kept']),
      operationId: z.uuid(),
      createdAt: z.number().int().nonnegative(),
      acknowledgedAt: z.number().int().nonnegative().nullable(),
    }),
  ),
  outbox: z.array(outboxEntrySchema),
  /** Upload-Zustand: bereits übertragene Fotos müssen nach dem Wiederherstellen nicht erneut hoch. */
  transfers: z
    .array(
      z.object({
        sha256,
        workspaceId: z.uuid(),
        done: z.boolean(),
      }),
    )
    .default([]),
  device: z
    .object({
      deviceId: z.uuid(),
      deviceSeq: z.number().int().nonnegative(),
      hlc: hlcState.nullable(),
    })
    .nullable(),
});
export type BackupData = z.infer<typeof dataSchema>;

export class BackupFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

// ---------- Export ----------

/** Liest den gesamten Gerätezustand in einer Lesetransaktion und baut die Datei. */
export async function exportBackup(
  db: SeedlyDatabase,
  options: { appVersion: string; now?: number },
): Promise<{ blob: Blob; manifest: BackupManifest }> {
  const now = options.now ?? Date.now();
  const { data, blobs } = await db.transaction('r', allTables(db), async () => {
    const device = await db.meta.get('device');
    const attachments = await db.attachments.toArray();
    const wanted = new Set(attachments.map((attachment) => attachment.sha256));
    const value: BackupData = {
      workspaces: await db.workspaces.toArray(),
      lots: await db.lots.toArray(),
      movements: await db.movements.toArray(),
      notes: await db.notes.toArray(),
      tasks: await db.tasks.toArray(),
      attachments,
      versions: await db.versions.toArray(),
      appliedOps: await db.appliedOps.toArray(),
      syncState: await db.syncState.toArray(),
      conflicts: await db.conflicts.toArray(),
      outbox: await db.outbox.toArray(),
      transfers: (await db.transfers.toArray()).map((transfer) => ({
        sha256: transfer.sha256,
        workspaceId: transfer.workspaceId,
        done: transfer.status === 'done',
      })),
      device: device
        ? { deviceId: device.deviceId, deviceSeq: device.deviceSeq, hlc: device.hlc }
        : null,
    };
    // Nur Inhalte, auf die ein Anhang verweist (gelöschte Anhänge eingeschlossen: Metadaten bleiben).
    const stored = (await db.blobs.toArray()).filter((blob) => wanted.has(blob.sha256));
    return { data: value, blobs: stored };
  });

  const dataBytes = new TextEncoder().encode(JSON.stringify(data));
  let offset = dataBytes.byteLength;
  const attachmentSections = blobs.map((blob) => {
    const entry = {
      offset,
      length: blob.data.byteLength,
      sha256: blob.sha256,
      mimeType: blob.mimeType,
    };
    offset += blob.data.byteLength;
    return entry;
  });
  const manifest: BackupManifest = {
    format: 'seedly-backup',
    formatVersion: backupFormatVersion,
    createdAt: now,
    appVersion: options.appVersion,
    dbVersion: currentDatabaseVersion,
    schemaVersion,
    deviceId: data.device?.deviceId ?? uuidv7(now),
    data: { offset: 0, length: dataBytes.byteLength, sha256: await sha256Hex(dataBytes.buffer) },
    attachments: attachmentSections,
  };
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const prefix = new Uint8Array(prefixBytes);
  prefix.set(new TextEncoder().encode(magic), 0);
  const view = new DataView(prefix.buffer);
  view.setUint32(8, backupFormatVersion, true);
  view.setUint32(12, manifestBytes.byteLength, true);
  // Blob-Teile: die Fotos müssen nicht zu einem großen Puffer zusammenkopiert werden.
  const blob = new Blob([prefix, manifestBytes, dataBytes, ...blobs.map((b) => b.data)], {
    type: 'application/octet-stream',
  });
  return { blob, manifest };
}

// ---------- Einlesen und Prüfen ----------

export interface BackupPreview {
  manifest: BackupManifest;
  workspaces: {
    id: string;
    name: string;
    lots: number;
    movements: number;
    notes: number;
    tasks: number;
    photos: number;
  }[];
  photoBytes: number;
  /** Ersetzt der Import einen mit der Cloud verknüpften Arbeitsbereich? */
  linkedWorkspaces: number;
  /** Fotos ohne Inhalt in der Sicherung (werden aus der Cloud nachgeladen). */
  missingPhotos: number;
}

export interface ParsedBackup {
  preview: BackupPreview;
  data: BackupData;
  blobs: { sha256: string; mimeType: string; data: ArrayBuffer }[];
}

/** Prüft die Datei vollständig (Kennung, Versionen, Schemas, alle Hashes) ohne etwas zu ändern. */
export async function readBackup(file: Blob): Promise<ParsedBackup> {
  if (file.size < prefixBytes) throw new BackupFormatError('Datei zu klein');
  const prefix = new Uint8Array(await file.slice(0, prefixBytes).arrayBuffer());
  if (new TextDecoder().decode(prefix.slice(0, 8)) !== magic) {
    throw new BackupFormatError('Keine Seedly-Sicherung');
  }
  const view = new DataView(prefix.buffer);
  const version = view.getUint32(8, true);
  if (version !== backupFormatVersion) {
    throw new BackupFormatError(`Formatversion ${version} wird nicht unterstützt`);
  }
  const manifestLength = view.getUint32(12, true);
  if (manifestLength === 0 || manifestLength > maxManifestBytes) {
    throw new BackupFormatError('Manifest ungültig');
  }
  const body = prefixBytes + manifestLength;
  if (file.size < body) throw new BackupFormatError('Datei abgeschnitten');
  let manifest: BackupManifest;
  try {
    const text = new TextDecoder().decode(await file.slice(prefixBytes, body).arrayBuffer());
    manifest = manifestSchema.parse(JSON.parse(text));
  } catch {
    throw new BackupFormatError('Manifest ungültig');
  }
  if (manifest.dbVersion > currentDatabaseVersion) {
    throw new BackupFormatError(
      `Sicherung stammt aus einer neueren Seedly-Version (v${manifest.dbVersion}); bitte App aktualisieren`,
    );
  }

  const readSection = async (part: { offset: number; length: number; sha256: string }) => {
    const start = body + part.offset;
    if (start + part.length > file.size) throw new BackupFormatError('Datei abgeschnitten');
    const bytes = await file.slice(start, start + part.length).arrayBuffer();
    if (bytes.byteLength !== part.length || (await sha256Hex(bytes)) !== part.sha256) {
      throw new BackupFormatError('Prüfsumme stimmt nicht – Datei beschädigt');
    }
    return bytes;
  };

  if (manifest.data.length > maxDataBytes) throw new BackupFormatError('Datenteil zu groß');
  let data: BackupData;
  try {
    const bytes = await readSection(manifest.data);
    data = dataSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (error) {
    if (error instanceof BackupFormatError) throw error;
    throw new BackupFormatError('Daten entsprechen nicht dem erwarteten Schema');
  }

  const blobs: ParsedBackup['blobs'] = [];
  for (const part of manifest.attachments) {
    blobs.push({ sha256: part.sha256, mimeType: part.mimeType, data: await readSection(part) });
  }
  const present = new Set(blobs.map((blob) => blob.sha256));
  const missing = data.attachments.filter(
    (attachment) => attachment.deletedAt === null && !present.has(attachment.sha256),
  );
  // Fehlende Inhalte sind zulässig: Das Gerät hatte sie noch nicht aus der Cloud geladen.
  // Nach dem Wiederherstellen lädt der Abgleich sie nach.

  const count = <T extends { workspaceId: string; deletedAt?: number | null }>(
    rows: T[],
    workspaceId: string,
  ) => rows.filter((row) => row.workspaceId === workspaceId && !row.deletedAt).length;
  return {
    data,
    blobs,
    preview: {
      manifest,
      workspaces: data.workspaces.map((ws) => ({
        id: ws.id,
        name: ws.name,
        lots: count(data.lots, ws.id),
        movements: count(data.movements, ws.id),
        notes: count(data.notes, ws.id),
        tasks: count(data.tasks, ws.id),
        photos: count(data.attachments, ws.id),
      })),
      photoBytes: blobs.reduce((sum, blob) => sum + blob.data.byteLength, 0),
      linkedWorkspaces: data.syncState.length,
      missingPhotos: new Set(missing.map((attachment) => attachment.sha256)).size,
    },
  };
}

// ---------- Wiederherstellen als neues Gerät ----------

/**
 * Ersetzt alle lokalen Daten in einer Transaktion (alles oder nichts). Das Gerät erhält eine
 * neue Kennung, damit es nie mit dem gesicherten Gerät verwechselt wird:
 * - Operationen des gesicherten Geräts bis zum Sicherungsstand gelten als angewandt
 *   (Cursor); spätere lädt der Abgleich wie die anderer Geräte nach.
 * - Noch nicht übertragene Operationen werden als neue Operationen dieses Geräts erneut
 *   gesendet (neue IDs; Anwenden ist idempotent, falls das alte Gerät sie doch noch sendete).
 */
export async function restoreBackup(
  db: SeedlyDatabase,
  parsed: ParsedBackup,
  options: { now?: number } = {},
): Promise<{ deviceId: string }> {
  const now = options.now ?? Date.now();
  const { data } = parsed;
  const deviceId = uuidv7(now);
  const oldDevice = data.device?.deviceId ?? null;

  // Cursor für das gesicherte Gerät: höchste in der Sicherung enthaltene Sequenz je Arbeitsbereich.
  const oldSeqs: Record<string, number> = {};
  for (const entry of data.outbox) {
    if (entry.deviceId !== oldDevice) continue;
    oldSeqs[entry.workspaceId] = Math.max(oldSeqs[entry.workspaceId] ?? 0, entry.deviceSeq);
  }
  const syncState = data.syncState.map((state) => ({
    ...state,
    cursors:
      oldDevice && oldSeqs[state.workspaceId]
        ? { ...state.cursors, [oldDevice]: oldSeqs[state.workspaceId] ?? 0 }
        : state.cursors,
    lastError: null,
  }));

  // Ausstehende Operationen neu nummerieren (lückenlos je Arbeitsbereich ab 1).
  const workspaceSeqs: Record<string, number> = {};
  const pending = data.outbox
    .filter((entry) => entry.status === 'pending')
    .sort((a, b) => a.hlc.localeCompare(b.hlc) || a.operationId.localeCompare(b.operationId));
  const outbox: OutboxEntry[] = pending.map((entry) => {
    const seq = (workspaceSeqs[entry.workspaceId] ?? 0) + 1;
    workspaceSeqs[entry.workspaceId] = seq;
    return {
      ...entry,
      operationId: uuidv7(now),
      deviceId,
      deviceSeq: seq,
      status: 'pending',
      packPath: null,
    };
  });
  const deviceSeq = Math.max(0, ...Object.values(workspaceSeqs));

  await db.transaction('rw', allTables(db), async () => {
    for (const table of allTables(db)) await table.clear();
    await db.workspaces.bulkPut(data.workspaces);
    await db.lots.bulkPut(data.lots);
    await db.movements.bulkPut(data.movements);
    await db.notes.bulkPut(data.notes);
    await db.tasks.bulkPut(data.tasks);
    await db.attachments.bulkPut(data.attachments);
    await db.versions.bulkPut(data.versions);
    await db.appliedOps.bulkPut(data.appliedOps);
    await db.syncState.bulkPut(syncState);
    await db.conflicts.bulkPut(data.conflicts);
    await db.outbox.bulkPut(outbox);
    await db.meta.put({
      key: 'device',
      deviceId,
      deviceSeq,
      hlc: data.device?.hlc ?? null,
      workspaceSeqs,
    });
    for (const blob of parsed.blobs) {
      await db.blobs.put({ ...blob, size: blob.data.byteLength, storedAt: now });
    }
    // Upload-Zustand: Übertragenes bleibt übertragen; alles andere wartet auf den Upload
    // (eine unterbrochene Sitzung beginnt neu).
    const done = new Set(data.transfers.filter((t) => t.done).map((t) => t.sha256));
    for (const attachment of data.attachments) {
      if (await db.transfers.get(attachment.sha256)) continue;
      const uploaded = done.has(attachment.sha256);
      await db.transfers.put({
        sha256: attachment.sha256,
        workspaceId: attachment.workspaceId,
        status: uploaded ? 'done' : 'pending',
        sessionId: null,
        offset: uploaded ? attachment.size : 0,
        size: attachment.size,
        lastError: null,
        updatedAt: now,
      });
    }
  });
  return { deviceId };
}
