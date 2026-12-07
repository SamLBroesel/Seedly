import { z } from 'zod';

// Prototyp-Fachmodell (Phase 0, Schritt 3). Reduziert auf das, was P03/P07–P10 brauchen.
// Löschen erfolgt über Löschmarkierungen (deletedAt), damit Sync keine Wiederauferstehung erzeugt.

/** Aktuelle Schema-Version der lokalen Daten und neuer Operationen. v1 → v2: Bewegung mit Richtung. */
export const schemaVersion = 2 as const;
export const supportedSchemaVersions = [1, 2] as const;

export const units = ['piece', 'gram', 'packet'] as const;
export const unitSchema = z.enum(units);
export type Unit = z.infer<typeof unitSchema>;

export const movementReasons = ['initial', 'inbound', 'outbound', 'correction', 'task'] as const;
export const movementReasonSchema = z.enum(movementReasons);
export type MovementReason = z.infer<typeof movementReasonSchema>;

const id = z.uuid();
const timestamp = z.number().int().nonnegative();
const name = z.string().trim().min(1).max(200);
const deletedAt = timestamp.nullable();

export const workspaceSchema = z.object({
  id,
  name,
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type Workspace = z.infer<typeof workspaceSchema>;

/** Charge bzw. Saatgutposten. Der Bestand wird nie gespeichert, sondern aus Bewegungen berechnet. */
export const lotSchema = z.object({
  id,
  workspaceId: id,
  name,
  unit: unitSchema,
  createdAt: timestamp,
  updatedAt: timestamp,
  deletedAt,
});
export type Lot = z.infer<typeof lotSchema>;

export const directions = ['in', 'out'] as const;
export const directionSchema = z.enum(directions);
export type Direction = z.infer<typeof directionSchema>;

/**
 * Unveränderliche Bestandsbewegung (Schema v2); Korrekturen nur durch Gegenbuchung.
 * Menge immer positiv, die Richtung bestimmt Zugang oder Entnahme.
 */
export const movementSchema = z.object({
  id,
  workspaceId: id,
  lotId: id,
  direction: directionSchema,
  amount: z.number().positive(),
  unit: unitSchema,
  reason: movementReasonSchema,
  occurredAt: timestamp,
  createdAt: timestamp,
  taskId: id.nullable(),
  /** Fachlicher Ausführungsschlüssel, z. B. `<taskId>:complete`, zur Deduplizierung über Geräte. */
  executionKey: z.string().min(1).max(200).nullable(),
});
export type Movement = z.infer<typeof movementSchema>;

/** Eingefrorene Form aus Schema v1 (vorzeichenbehaftete Menge); nur für Migration und Altoperationen. */
export const movementV1Schema = z.object({
  id,
  workspaceId: id,
  lotId: id,
  quantity: z.number().refine((value) => value !== 0, 'Menge darf nicht 0 sein'),
  unit: unitSchema,
  reason: movementReasonSchema,
  occurredAt: timestamp,
  createdAt: timestamp,
  taskId: id.nullable(),
  executionKey: z.string().min(1).max(200).nullable(),
});
export type MovementV1 = z.infer<typeof movementV1Schema>;

export const noteSchema = z.object({
  id,
  workspaceId: id,
  lotId: id,
  text: z.string().trim().min(1).max(5000),
  createdAt: timestamp,
  updatedAt: timestamp,
  deletedAt,
});
export type Note = z.infer<typeof noteSchema>;

export const taskStatusSchema = z.enum(['open', 'done']);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

/** Minimale Aufgabe für P10: Abschluss erzeugt genau eine Entnahme aus der Charge. */
export const taskSchema = z.object({
  id,
  workspaceId: id,
  lotId: id,
  title: name,
  quantity: z.number().positive(),
  status: taskStatusSchema,
  completedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  deletedAt,
});
export type Task = z.infer<typeof taskSchema>;

/**
 * Fotos: höchstens 5 MB nach dem Verkleinern (Entscheidung Auftraggeber 2026-12-07; Ziel
 * etwa 1–2 MB). Der Hash wird über das verkleinerte Bild gebildet und gilt auf allen Geräten.
 */
export const maxAttachmentBytes = 5 * 1024 * 1024;

/**
 * Anhang (Schritt 8, P12): nur Metadaten werden als Operation übertragen; der Inhalt liegt lokal
 * als Blob und in der Cloud unter seinem SHA-256 (inhaltsadressiert, dadurch idempotent).
 */
export const attachmentSchema = z.object({
  id,
  workspaceId: id,
  lotId: id,
  name: z.string().trim().min(1).max(200),
  mimeType: z.string().regex(/^image\/[a-z0-9.+-]+$/i),
  size: z.number().int().positive().max(maxAttachmentBytes),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  createdAt: timestamp,
  updatedAt: timestamp,
  deletedAt,
});
export type Attachment = z.infer<typeof attachmentSchema>;

export const entityTypes = ['workspace', 'lot', 'movement', 'note', 'task', 'attachment'] as const;
export const entityTypeSchema = z.enum(entityTypes);
export type EntityType = z.infer<typeof entityTypeSchema>;

export const operationActionSchema = z.enum(['create', 'update', 'delete']);
export type OperationAction = z.infer<typeof operationActionSchema>;

/** Operation: eine fachliche Änderung, wie sie zwischen Geräten übertragen wird (A6). */
export const operationSchema = z.object({
  operationId: id,
  /** Gemeinsame Kennung aller Operationen einer Transaktion. */
  batchId: id,
  workspaceId: id,
  deviceId: id,
  /** Person; im Local Mode noch nicht bekannt. */
  actorId: z.string().min(1).nullable(),
  deviceSeq: z.number().int().positive(),
  hlc: z.string().min(1),
  entityType: entityTypeSchema,
  entityId: id,
  action: operationActionSchema,
  /** create: vollständige Entität; update: nur geänderte Felder; delete: Löschmarkierung. */
  payload: z.record(z.string(), z.unknown()),
  /**
   * Basisversion (A6): HLC der zuletzt gesehenen Änderung je Feld, auf der diese Änderung beruht.
   * Erkennt gleichzeitige Änderungen. Fehlt bei Operationen vor Schritt 5 (dann null).
   */
  base: z.record(z.string(), z.string()).nullable().default(null),
  /** Schema der Nutzlast; ältere Operationen bleiben unverändert und werden beim Anwenden angehoben. */
  schemaVersion: z.union([z.literal(1), z.literal(2)]),
  createdAt: timestamp,
});
export type Operation = z.infer<typeof operationSchema>;

/** Lokaler Outbox-Eintrag: Operation plus Übertragungszustand (nicht Teil der Übertragung). */
export const outboxEntrySchema = operationSchema.extend({
  status: z.enum(['pending', 'uploaded']),
  /** Zugeordnetes Paket; fest, sobald vergeben, damit Wiederholungen denselben Pfad nutzen. */
  packPath: z.string().min(1).nullable().default(null),
});
export type OutboxEntry = z.infer<typeof outboxEntrySchema>;

/** Felder, deren gleichzeitige Änderung als Konflikt angezeigt wird (übrige: still letzte gewinnt). */
export const conflictFields: Record<EntityType, readonly string[]> = {
  workspace: ['name'],
  lot: ['name', 'unit'],
  movement: [],
  note: ['text'],
  task: ['title', 'quantity', 'status'],
  attachment: [],
};

export const conflictKinds = [
  'field',
  'edited-after-delete',
  'deleted-while-edited',
  'duplicate-completion',
  'movement-on-deleted-lot',
] as const;
export type ConflictKind = (typeof conflictKinds)[number];

/** Lokal sichtbarer Konflikt; jedes Gerät führt seine eigene Liste. */
export interface Conflict {
  id: string;
  workspaceId: string;
  entityType: EntityType;
  entityId: string;
  kind: ConflictKind;
  field: string | null;
  localValue: unknown;
  remoteValue: unknown;
  /** Welcher Wert gilt: remote, local, deleted (Löschung bleibt), kept (beide Buchungen bleiben). */
  outcome: 'remote' | 'local' | 'deleted' | 'kept';
  operationId: string;
  createdAt: number;
  acknowledgedAt: number | null;
}
