import { z } from 'zod';
import {
  allTables,
  currentDatabaseVersion,
  type AppliedOperation,
  type Conflict,
  type SeedlyDatabase,
  type SyncState,
} from './db';
import { entityDefinitions, workspaceOf, type EntityRegistry } from './entities';
import { sha256Hex } from './hash';
import { uuidv7 } from './ids';
import { idSchema, outboxEntrySchema, payloadSchemaVersion, type OutboxEntry } from './model';
import { maxAttachmentBytes } from '../photos/model';
import { newDevice } from './repository';

// Sicherung und Wiederherstellung (0.1 Schritt 6). Containerformat, Umfang und „Wiederherstellen
// als neues Gerät“ aus Phase 0 (P14 bestanden). Abweichungen: eigene Formatversionen (Dateien des
// Prototyps werden erkannt und nicht übernommen, D3), Entitäten über die Registrierung statt
// fester Tabellen, Fehler mit Code (Texte DE/EN in der Oberfläche).
// Formatversion 2 (0.1): ohne Fotos. Formatversion 3 (0.2): Fotoinhalte als rohe Abschnitte nach
// den Daten; Dateien der Version 2 werden weiter gelesen.
//
// Aufbau einer .seedly-Datei (alle Zahlen little-endian):
//   8 Byte  Kennung "SEEDLYBK"
//   4 Byte  Formatversion
//   4 Byte  Länge des Manifests in Byte
//   n Byte  Manifest (JSON, UTF-8): Versionen, Lage und SHA-256 jedes Abschnitts
//   Rumpf   Daten (JSON, UTF-8), danach Fotoinhalte roh (ab Version 3)
// Eine eingelesene Datei gilt als nicht vertrauenswürdig (SEEDLY-SECURITY) und wird vollständig
// geprüft, bevor etwas ersetzt wird.

const magic = 'SEEDLYBK';
/** Formatversion des Produkts; 1 = Prototyp (Phase 0), 2 = 0.1 (ohne Fotos). */
export const backupFormatVersion = 3;
const readableFormatVersions = [2, 3];
const prototypeFormatVersion = 1;
const prefixBytes = 16;
const maxManifestBytes = 1024 * 1024;
const maxDataBytes = 200 * 1024 * 1024;

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const section = z.object({
  offset: z.number().int().nonnegative(),
  length: z.number().int().nonnegative(),
  sha256,
});
const timestamp = z.number().int().nonnegative();

export const manifestSchema = z.object({
  format: z.literal('seedly-backup'),
  formatVersion: z.union([z.literal(2), z.literal(3)]),
  createdAt: timestamp,
  appVersion: z.string().max(100),
  dbVersion: z.number().int().positive(),
  schemaVersion: z.number().int().positive(),
  deviceId: idSchema,
  data: section,
  /** Fotoinhalte (ab Version 3); Versatz wie beim Datenteil relativ zum Rumpf. */
  attachments: z
    .array(section.extend({ mimeType: z.string().regex(/^image\/[a-z0-9.+-]+$/i) }))
    .max(100000)
    .default([]),
});
export type BackupManifest = z.infer<typeof manifestSchema>;

const dataSchema = z.object({
  entities: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
  versions: z.array(
    z.object({
      key: z.string().max(200),
      workspaceId: idSchema,
      entityType: z.string().min(1).max(50),
      entityId: idSchema,
      fields: z.record(z.string(), z.string()),
    }),
  ),
  appliedOps: z.array(
    z.object({
      operationId: idSchema,
      workspaceId: idSchema,
      deviceId: idSchema,
      deviceSeq: z.number().int().positive(),
      hlc: z.string().min(1),
      appliedAt: timestamp,
    }),
  ) satisfies z.ZodType<AppliedOperation[]>,
  syncState: z.array(
    z.object({
      workspaceId: idSchema,
      account: z.string().min(1).max(200),
      linkedAt: timestamp,
      cursors: z.record(z.string(), z.number().int().nonnegative()),
      lastSyncAt: timestamp.nullable(),
      lastError: z.string().nullable(),
      lastSnapshotAt: timestamp.nullable(),
    }),
  ) satisfies z.ZodType<SyncState[]>,
  conflicts: z.array(
    z.object({
      id: z.string().max(300),
      workspaceId: idSchema,
      entityType: z.string().min(1).max(50),
      entityId: idSchema,
      kind: z.string().min(1).max(50),
      field: z.string().nullable(),
      localValue: z.unknown(),
      remoteValue: z.unknown(),
      outcome: z.enum(['remote', 'local', 'deleted', 'kept']),
      operationId: idSchema,
      createdAt: timestamp,
      acknowledgedAt: timestamp.nullable(),
    }),
  ),
  outbox: z.array(outboxEntrySchema),
  /** Upload-Stand der Fotoinhalte (ab Version 3): bereits in der Cloud = nicht erneut hochladen. */
  transfers: z.array(z.object({ sha256, workspaceId: idSchema, done: z.boolean() })).default([]),
  device: z
    .object({
      deviceId: idSchema,
      hlc: z.object({ wallMs: timestamp, counter: timestamp }).nullable(),
      workspaceSeqs: z.record(z.string(), z.number().int().nonnegative()),
    })
    .nullable(),
});
export type BackupData = z.infer<typeof dataSchema>;

export type BackupErrorCode =
  | 'not-seedly'
  | 'prototype'
  | 'unsupported-version'
  | 'truncated'
  | 'manifest'
  | 'checksum'
  | 'schema'
  | 'newer-version'
  | 'too-large';

export class BackupFormatError extends Error {
  readonly code: BackupErrorCode;
  constructor(code: BackupErrorCode, message: string) {
    super(message);
    this.name = 'BackupFormatError';
    this.code = code;
  }
}

// ---------- Export ----------

/** Liest den gesamten Gerätezustand in einer Lesetransaktion und baut die Datei. */
export async function exportBackup(
  db: SeedlyDatabase,
  options: { appVersion: string; now?: number; registry?: EntityRegistry },
): Promise<{ blob: Blob; manifest: BackupManifest }> {
  const now = options.now ?? Date.now();
  const registry: EntityRegistry = options.registry ?? entityDefinitions;
  const { data, blobs } = await db.transaction('r', allTables(db), async () => {
    const device = await db.meta.get('device');
    const entities: BackupData['entities'] = {};
    for (const definition of Object.values(registry)) {
      entities[definition.type] = await db.table(definition.table).toArray();
    }
    const value: BackupData = {
      entities,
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
        ? { deviceId: device.deviceId, hlc: device.hlc, workspaceSeqs: device.workspaceSeqs }
        : null,
    };
    // Nur Inhalte, auf die ein Foto verweist (gelöschte eingeschlossen: Metadaten bleiben erhalten).
    const wanted = new Set((await db.attachments.toArray()).map((photo) => photo.sha256));
    const stored = (await db.blobs.toArray()).filter((blob) => wanted.has(blob.sha256));
    return { data: value, blobs: stored };
  });

  const dataBytes = new TextEncoder().encode(JSON.stringify(data));
  let offset = dataBytes.byteLength;
  const attachments = blobs.map((blob) => {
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
    schemaVersion: payloadSchemaVersion,
    deviceId: data.device?.deviceId ?? uuidv7(now),
    data: {
      offset: 0,
      length: dataBytes.byteLength,
      sha256: await sha256Hex(dataBytes.buffer),
    },
    attachments,
  };
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const prefix = new Uint8Array(prefixBytes);
  prefix.set(new TextEncoder().encode(magic), 0);
  const view = new DataView(prefix.buffer);
  view.setUint32(8, backupFormatVersion, true);
  view.setUint32(12, manifestBytes.byteLength, true);
  const blob = new Blob([prefix, manifestBytes, dataBytes, ...blobs.map((stored) => stored.data)], {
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
    /** Fachdaten im Arbeitsbereich (ab 0.2; in 0.1 immer 0). */
    items: number;
    linked: boolean;
    /** Noch nicht übertragene Änderungen; werden nach dem Wiederherstellen gesendet. */
    pending: number;
    /** Fotos (ohne gelöschte). */
    photos: number;
  }[];
  /** Größe der enthaltenen Fotoinhalte in Byte. */
  photoBytes: number;
  /** Fotos ohne Inhalt in der Sicherung (Gerät hatte sie noch nicht geladen); lädt der Abgleich nach. */
  missingPhotos: number;
}

export interface ParsedBackup {
  preview: BackupPreview;
  data: BackupData;
  blobs: { sha256: string; mimeType: string; data: ArrayBuffer }[];
}

/** Prüft die Datei vollständig (Kennung, Versionen, Prüfsumme, alle Schemas), ohne etwas zu ändern. */
export async function readBackup(
  file: Blob,
  registry: EntityRegistry = entityDefinitions,
): Promise<ParsedBackup> {
  if (file.size < prefixBytes) throw new BackupFormatError('not-seedly', 'Datei zu klein');
  const prefix = new Uint8Array(await file.slice(0, prefixBytes).arrayBuffer());
  if (new TextDecoder().decode(prefix.slice(0, 8)) !== magic) {
    throw new BackupFormatError('not-seedly', 'Keine Seedly-Sicherung');
  }
  const view = new DataView(prefix.buffer);
  const version = view.getUint32(8, true);
  if (version === prototypeFormatVersion) {
    throw new BackupFormatError('prototype', 'Sicherung des Prototyps wird nicht übernommen');
  }
  if (!readableFormatVersions.includes(version)) {
    throw new BackupFormatError(
      version > backupFormatVersion ? 'newer-version' : 'unsupported-version',
      `Formatversion ${version} wird nicht unterstützt`,
    );
  }
  const manifestLength = view.getUint32(12, true);
  if (manifestLength === 0 || manifestLength > maxManifestBytes) {
    throw new BackupFormatError('manifest', 'Manifest ungültig');
  }
  const body = prefixBytes + manifestLength;
  if (file.size < body) throw new BackupFormatError('truncated', 'Datei abgeschnitten');
  let manifest: BackupManifest;
  try {
    const text = new TextDecoder().decode(await file.slice(prefixBytes, body).arrayBuffer());
    manifest = manifestSchema.parse(JSON.parse(text));
    if (manifest.formatVersion !== version) throw new Error('Version passt nicht');
  } catch {
    throw new BackupFormatError('manifest', 'Manifest ungültig');
  }
  if (
    manifest.dbVersion > currentDatabaseVersion ||
    manifest.schemaVersion > payloadSchemaVersion
  ) {
    throw new BackupFormatError(
      'newer-version',
      `Sicherung aus neuerer Version (v${manifest.dbVersion})`,
    );
  }
  if (manifest.data.length > maxDataBytes) {
    throw new BackupFormatError('too-large', 'Datenteil zu groß');
  }
  const start = body + manifest.data.offset;
  if (start + manifest.data.length > file.size) {
    throw new BackupFormatError('truncated', 'Datei abgeschnitten');
  }
  const bytes = await file.slice(start, start + manifest.data.length).arrayBuffer();
  if (
    bytes.byteLength !== manifest.data.length ||
    (await sha256Hex(bytes)) !== manifest.data.sha256
  ) {
    throw new BackupFormatError('checksum', 'Prüfsumme stimmt nicht – Datei beschädigt');
  }

  let data: BackupData;
  try {
    data = dataSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    for (const [type, rows] of Object.entries(data.entities)) {
      const definition = registry[type];
      if (!definition) throw new Error(`Unbekannte Entitätsart ${type}`);
      data.entities[type] = rows.map(
        (row) => definition.schema.parse(row) as Record<string, unknown>,
      );
    }
  } catch {
    throw new BackupFormatError('schema', 'Daten entsprechen nicht dem erwarteten Schema');
  }

  const blobs: ParsedBackup['blobs'] = [];
  for (const part of manifest.attachments) {
    if (part.length > maxAttachmentBytes) throw new BackupFormatError('too-large', 'Foto zu groß');
    const from = body + part.offset;
    if (from + part.length > file.size) {
      throw new BackupFormatError('truncated', 'Datei abgeschnitten');
    }
    const content = await file.slice(from, from + part.length).arrayBuffer();
    if (content.byteLength !== part.length || (await sha256Hex(content)) !== part.sha256) {
      throw new BackupFormatError('checksum', 'Prüfsumme eines Fotos stimmt nicht');
    }
    blobs.push({ sha256: part.sha256, mimeType: part.mimeType, data: content });
  }
  const present = new Set(blobs.map((stored) => stored.sha256));
  const photos = (
    (data.entities.attachment ?? []) as {
      sha256: string;
      workspaceId: string;
      deletedAt: number | null;
    }[]
  ).filter((photo) => photo.deletedAt === null);

  const workspaces = (data.entities.workspace ?? []) as { id: string; name: string }[];
  const linked = new Set(data.syncState.map((state) => state.workspaceId));
  const items = (workspaceId: string) =>
    Object.values(registry)
      .filter((definition) => definition.workspaceField !== 'id')
      .reduce(
        (sum, definition) =>
          sum +
          (data.entities[definition.type] ?? []).filter(
            (row) => workspaceOf(definition, row) === workspaceId && row.deletedAt == null,
          ).length,
        0,
      );
  return {
    data,
    blobs,
    preview: {
      manifest,
      workspaces: workspaces.map((ws) => ({
        id: ws.id,
        name: ws.name,
        items: items(ws.id),
        linked: linked.has(ws.id),
        pending: data.outbox.filter(
          (entry) => entry.workspaceId === ws.id && entry.status === 'pending',
        ).length,
        photos: photos.filter((photo) => photo.workspaceId === ws.id).length,
      })),
      photoBytes: blobs.reduce((sum, stored) => sum + stored.data.byteLength, 0),
      // Fehlende Inhalte sind zulässig: Das Gerät hatte sie noch nicht aus der Cloud geladen.
      missingPhotos: new Set(
        photos.filter((photo) => !present.has(photo.sha256)).map((photo) => photo.sha256),
      ).size,
    },
  };
}

// ---------- Wiederherstellen als neues Gerät ----------

/**
 * Ersetzt alle lokalen Daten in einer Transaktion (alles oder nichts). Das Gerät erhält eine
 * neue Kennung, damit es nie mit dem gesicherten Gerät um dieselben Sequenznummern konkurriert
 * (das alte Gerät kann weiterlaufen):
 * - Operationen des gesicherten Geräts bis zum Sicherungsstand gelten als angewandt (Cursor);
 *   spätere lädt der Abgleich wie die anderer Geräte nach.
 * - Noch nicht übertragene Operationen werden als Operationen dieses Geräts mit neuen IDs und
 *   lückenlosen Nummern erneut gesendet. Sie tragen ihren ursprünglichen HLC und dieselben
 *   Entitäts-IDs; schickt das alte Gerät sie doch noch, ergibt das Anwenden denselben Zustand.
 */
export async function restoreBackup(
  db: SeedlyDatabase,
  parsed: ParsedBackup,
  options: { now?: number; registry?: EntityRegistry } = {},
): Promise<{ deviceId: string }> {
  const now = options.now ?? Date.now();
  const registry: EntityRegistry = options.registry ?? entityDefinitions;
  const { data } = parsed;
  const device = newDevice(now);
  const oldDevice = data.device?.deviceId ?? null;

  // Cursor für das gesicherte Gerät: höchste enthaltene Sequenz je Arbeitsbereich.
  const oldSeqs: Record<string, number> = { ...data.device?.workspaceSeqs };
  for (const entry of data.outbox) {
    if (entry.deviceId !== oldDevice) continue;
    oldSeqs[entry.workspaceId] = Math.max(oldSeqs[entry.workspaceId] ?? 0, entry.deviceSeq);
  }
  const syncState: SyncState[] = data.syncState.map((state) => ({
    ...state,
    cursors:
      oldDevice && oldSeqs[state.workspaceId]
        ? { ...state.cursors, [oldDevice]: oldSeqs[state.workspaceId] ?? 0 }
        : state.cursors,
    lastError: null,
  }));

  // Ausstehende Operationen neu nummerieren (lückenlos je Arbeitsbereich ab 1).
  const workspaceSeqs: Record<string, number> = {};
  const outbox: OutboxEntry[] = data.outbox
    .filter((entry) => entry.status === 'pending')
    .sort((a, b) => a.hlc.localeCompare(b.hlc) || a.operationId.localeCompare(b.operationId))
    .map((entry) => {
      const seq = (workspaceSeqs[entry.workspaceId] ?? 0) + 1;
      workspaceSeqs[entry.workspaceId] = seq;
      return {
        ...entry,
        operationId: uuidv7(now),
        deviceId: device.deviceId,
        deviceSeq: seq,
        status: 'pending',
        packPath: null,
      };
    });

  await db.transaction('rw', allTables(db), async () => {
    for (const table of allTables(db)) await table.clear();
    for (const [type, rows] of Object.entries(data.entities)) {
      const definition = registry[type];
      if (definition && rows.length > 0) await db.table(definition.table).bulkPut(rows);
    }
    await db.versions.bulkPut(data.versions);
    await db.appliedOps.bulkPut(data.appliedOps);
    await db.syncState.bulkPut(syncState);
    await db.conflicts.bulkPut(data.conflicts as Conflict[]);
    await db.outbox.bulkPut(outbox);
    await db.meta.put({ ...device, hlc: data.device?.hlc ?? null, workspaceSeqs });
    for (const stored of parsed.blobs) {
      await db.blobs.put({ ...stored, size: stored.data.byteLength, storedAt: now });
    }
    // Upload-Stand: Übertragenes bleibt übertragen, alles andere wartet auf den Upload (eine
    // unterbrochene Sitzung beginnt neu). Fehlt der Inhalt, lädt der Abgleich ihn herunter.
    const done = new Set(data.transfers.filter((entry) => entry.done).map((entry) => entry.sha256));
    const photos = (data.entities.attachment ?? []) as {
      sha256: string;
      workspaceId: string;
      size: number;
    }[];
    for (const photo of photos) {
      if (await db.transfers.get([photo.workspaceId, photo.sha256])) continue;
      const uploaded = done.has(photo.sha256);
      await db.transfers.put({
        sha256: photo.sha256,
        workspaceId: photo.workspaceId,
        status: uploaded ? 'done' : 'pending',
        sessionId: null,
        offset: uploaded ? photo.size : 0,
        size: photo.size,
        lastError: null,
        updatedAt: now,
      });
    }
  });
  return { deviceId: device.deviceId };
}
