import { z } from 'zod';
import { sequenceSteps } from '../tasks/sequences';

// Kernmodell des Produkts (0.1). Operationsformat aus Phase 0 übernommen (SEEDLY-SYNC „Stand nach
// Phase 0“); Fachentitäten kommen ab 0.2 über die Registrierung in entities.ts hinzu.

/**
 * Schema der Nutzlasten neuer Operationen. Ältere Operationen werden beim Anwenden angehoben.
 * 2 (0.3): Bewegungen mit Ereignisbezug; ältere Geräte stellen solche Operationen in Quarantäne,
 * statt das Feld beim Anwenden stillschweigend zu verlieren.
 * 3 (0.4): Ablaufwerte an Pflanzen, abgeschaltete Ablaufschritte am Arbeitsbereich, Aufgaben aus
 * Regeln (Herkunft „rule“, Regelbezug). Neue Felder sind optional statt mit Standardwert (siehe
 * library/model.ts, `laterPlantFields`).
 * 4 (0.4 Schritt 2): Aufgaben aus der Anbauplanung (Herkunft „plan“, Planbezug), Planeinträge.
 * 5 (0.4 Schritt 3): Einzelpflanzen; Ereignisse mit Pflanzenbezug (`plantIds`). Ältere Geräte
 * würden das Feld beim Anwenden verlieren und stellen solche Operationen in Quarantäne.
 * 6 (0.5 Schritt 1): Tagebucheinträge; Fotos mit Eintragsbezug (`entryId`, `lotId` null). Ältere
 * Geräte könnten solche Fotos nicht lesen und stellen die Operationen in Quarantäne.
 * 7 (0.5 Schritt 2): Ernte mit Qualität, Verwendung und Einheit Kilogramm; Messwerte im
 * Tagebucheintrag (`measurements`). Ältere Geräte kennen „kg“ nicht bzw. würden die Messwerte
 * verlieren und stellen die Operationen in Quarantäne.
 * 8 (0.5 Schritt 3): Charge mit Keimquote laut Hersteller (`manufacturerGermination`). Ältere
 * Geräte würden das Feld verwerfen und stellen die Operationen in Quarantäne.
 */
export const payloadSchemaVersion = 8 as const;

export const idSchema = z.uuid();
export const timestampSchema = z.number().int().nonnegative();
export const nameSchema = z.string().trim().min(1).max(200);

export const workspaceSchema = z.object({
  id: idSchema,
  name: nameSchema,
  /** Abgeschaltete Schritte der festen Abläufe (0.4, E3); fehlt = alle an. */
  disabledSequences: z.array(z.enum(sequenceSteps)).max(sequenceSteps.length).optional(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const operationActionSchema = z.enum(['create', 'update', 'delete']);
export type OperationAction = z.infer<typeof operationActionSchema>;

/** Operation: eine fachliche Änderung, wie sie zwischen Geräten übertragen wird. */
export const operationSchema = z.object({
  operationId: idSchema,
  /** Gemeinsame Kennung aller Operationen einer Transaktion. */
  batchId: idSchema,
  workspaceId: idSchema,
  deviceId: idSchema,
  /** Person; ohne geteilte Arbeitsbereiche noch nicht bekannt. */
  actorId: z.string().min(1).nullable(),
  /** Lückenlos je Gerät und Arbeitsbereich (Grundlage der Sync-Cursor). */
  deviceSeq: z.number().int().positive(),
  hlc: z.string().min(1),
  /** Entitätsart als Text: Unbekannte Arten aus neueren Versionen werden erkannt, nicht verworfen. */
  entityType: z.string().min(1).max(50),
  entityId: idSchema,
  action: operationActionSchema,
  /** create: vollständige Entität; update: nur geänderte Felder; delete: Löschmarkierung. */
  payload: z.record(z.string(), z.unknown()),
  /** HLC der zuletzt gesehenen Änderung je Feld, auf der diese Änderung beruht (null bei create). */
  base: z.record(z.string(), z.string()).nullable(),
  schemaVersion: z.number().int().positive(),
  createdAt: timestampSchema,
});
export type Operation = z.infer<typeof operationSchema>;

/** Lokaler Outbox-Eintrag: Operation plus Übertragungszustand (nicht Teil der Übertragung). */
export const outboxEntrySchema = operationSchema.extend({
  status: z.enum(['pending', 'uploaded']),
  /** Zugeordnetes Paket; fest, sobald vergeben, damit Wiederholungen denselben Pfad nutzen. */
  packPath: z.string().min(1).nullable(),
});
export type OutboxEntry = z.infer<typeof outboxEntrySchema>;
