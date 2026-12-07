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

export const entityTypes = ['workspace', 'lot', 'movement', 'note', 'task'] as const;
export const entityTypeSchema = z.enum(entityTypes);
export type EntityType = z.infer<typeof entityTypeSchema>;

export const operationActionSchema = z.enum(['create', 'update', 'delete']);
export type OperationAction = z.infer<typeof operationActionSchema>;

/** Outbox-Eintrag: eine fachliche Änderung, atomar mit den Fachdaten gespeichert (A6). */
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
  /** Schema der Nutzlast; ältere Operationen bleiben unverändert und werden beim Anwenden angehoben. */
  schemaVersion: z.union([z.literal(1), z.literal(2)]),
  createdAt: timestamp,
  status: z.enum(['pending', 'uploaded']),
});
export type Operation = z.infer<typeof operationSchema>;
