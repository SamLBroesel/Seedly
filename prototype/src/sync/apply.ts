import { z } from 'zod';
import { upcastOperation } from '../domain/migrations';
import {
  attachmentSchema,
  conflictFields,
  lotSchema,
  movementSchema,
  noteSchema,
  taskSchema,
  workspaceSchema,
  type Conflict,
  type ConflictKind,
  type EntityType,
  type Movement,
  type Operation,
} from '../domain/model';
import { versionKey, type SeedlyDatabase } from '../data/db';

// Anwenden fremder Operationen (A8). Läuft innerhalb einer Transaktion der Sync-Engine.
// Grundsätze: idempotent, reihenfolgeunabhängig (gleicher Endzustand auf allen Geräten),
// kein stiller Verlust – gleichzeitige sichtbare Änderungen erzeugen einen Konflikteintrag.

const entitySchemas = {
  workspace: workspaceSchema,
  lot: lotSchema,
  movement: movementSchema,
  note: noteSchema,
  task: taskSchema,
  attachment: attachmentSchema,
} as const;

const deletePayloadSchema = z.object({
  deletedAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative().optional(),
});

/**
 * Vor der Transaktion: auf das aktuelle Schema heben und die Nutzlast streng prüfen.
 * Wirft bei ungültigen Daten; die Engine stellt das Paket dann unter Quarantäne.
 */
export function normalizeOperation(operation: Operation): Operation {
  const op = upcastOperation(operation);
  const schema = entitySchemas[op.entityType];
  let payload: Record<string, unknown>;
  if (op.action === 'create') {
    const entity: Record<string, unknown> = schema.parse(op.payload);
    if (entity.id !== op.entityId) throw new Error('Entitäts-ID passt nicht zur Operation');
    const workspaceId = op.entityType === 'workspace' ? entity.id : entity.workspaceId;
    if (workspaceId !== op.workspaceId) throw new Error('Arbeitsbereich passt nicht');
    payload = entity;
  } else if (op.action === 'delete') {
    const parsed = deletePayloadSchema.parse(op.payload);
    // Ältere Löschungen enthielten updatedAt nicht; lokal wurde es auf deletedAt gesetzt.
    payload = { deletedAt: parsed.deletedAt, updatedAt: parsed.updatedAt ?? parsed.deletedAt };
  } else {
    payload = schema.partial().parse(op.payload);
    if ('id' in payload || 'workspaceId' in payload) {
      throw new Error('Identität darf nicht geändert werden');
    }
    if (Object.keys(payload).length === 0) throw new Error('Leere Änderung');
  }
  return { ...op, payload };
}

export type ApplyOutcome = { outcome: 'applied'; conflicts: Conflict[] } | { outcome: 'deferred' };

type EntityRecord = Record<string, unknown> & { id: string; workspaceId?: string };

function tableFor(db: SeedlyDatabase, entityType: EntityType) {
  const tables = {
    workspace: db.workspaces,
    lot: db.lots,
    movement: db.movements,
    note: db.notes,
    task: db.tasks,
    attachment: db.attachments,
  };
  // Die Tabellen unterscheiden sich nur im Typ; die Werte sind vorab validiert.
  return tables[entityType] as unknown as {
    get(id: string): Promise<EntityRecord | undefined>;
    put(value: EntityRecord): Promise<unknown>;
    delete(id: string): Promise<void>;
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Wendet eine normalisierte fremde Operation an. `deferred`, wenn eine Voraussetzung fehlt
 * (z. B. Änderung an einer Entität, deren Anlage noch nicht angekommen ist).
 */
export async function applyOperation(
  db: SeedlyDatabase,
  op: Operation,
  now: number,
): Promise<ApplyOutcome> {
  const table = tableFor(db, op.entityType);
  const existing = await table.get(op.entityId);
  const key = versionKey(op.entityType, op.entityId);
  const versions = { ...(await db.versions.get(key))?.fields };
  const conflicts: Conflict[] = [];
  const conflict = (
    kind: ConflictKind,
    field: string | null,
    localValue: unknown,
    remoteValue: unknown,
    outcome: Conflict['outcome'],
  ) =>
    conflicts.push({
      id: `${op.operationId}:${kind}:${field ?? ''}`,
      workspaceId: op.workspaceId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind,
      field,
      localValue: localValue ?? null,
      remoteValue: remoteValue ?? null,
      outcome,
      operationId: op.operationId,
      createdAt: now,
      acknowledgedAt: null,
    });
  const saveVersions = () =>
    db.versions.put({
      key,
      workspaceId: op.workspaceId,
      entityType: op.entityType,
      entityId: op.entityId,
      fields: versions,
    });

  if (op.action === 'create') {
    if (!(await parentsPresent(db, op))) return { outcome: 'deferred' };
    if (op.entityType === 'movement') {
      if (existing) return { outcome: 'applied', conflicts };
      await applyMovement(db, op.payload as Movement, conflict);
      return { outcome: 'applied', conflicts };
    }
    if (!existing) {
      await table.put(op.payload as EntityRecord);
      for (const field of Object.keys(op.payload)) versions[field] = op.hlc;
      await saveVersions();
      return { outcome: 'applied', conflicts };
    }
    // Bereits vorhanden (z. B. aus Snapshot): wie Änderung ohne Konfliktprüfung behandeln.
  }

  if (!existing) return { outcome: 'deferred' };
  const merged: EntityRecord = { ...existing };
  const visible = conflictFields[op.entityType];
  const base = op.action === 'update' ? op.base : null;
  for (const [field, value] of Object.entries(op.payload)) {
    const local = versions[field];
    const remoteWins = local === undefined || op.hlc > local;
    const concurrent = base !== null && local !== undefined && base[field] !== local;
    if (concurrent && visible.includes(field) && !same(existing[field], value)) {
      conflict('field', field, existing[field], value, remoteWins ? 'remote' : 'local');
    }
    if (remoteWins) {
      merged[field] = value;
      versions[field] = op.hlc;
    }
  }

  const wasDeleted = existing.deletedAt !== null && existing.deletedAt !== undefined;
  if (op.action === 'update' && wasDeleted) {
    for (const field of visible) {
      if (field in op.payload && !same(existing[field], op.payload[field])) {
        conflict('edited-after-delete', field, existing[field], op.payload[field], 'deleted');
      }
    }
  }
  if (op.action === 'delete' && !wasDeleted && op.base) {
    // Lokale Änderungen, die der Löschende nicht kannte: Löschung bleibt, Änderung wird gemeldet.
    for (const field of visible) {
      const local = versions[field];
      if (local !== undefined && op.base[field] !== local && local !== op.hlc) {
        conflict('deleted-while-edited', field, existing[field], null, 'deleted');
      }
    }
  }
  await table.put(merged);
  await saveVersions();
  return { outcome: 'applied', conflicts };
}

async function parentsPresent(db: SeedlyDatabase, op: Operation): Promise<boolean> {
  if (op.entityType === 'workspace') return true;
  if (!(await db.workspaces.get(op.workspaceId))) return false;
  if (op.entityType === 'lot') return true;
  const lotId = op.payload.lotId;
  return typeof lotId === 'string' && (await db.lots.get(lotId)) !== undefined;
}

/**
 * Bewegungen sind unveränderlich und additiv. Sonderfall Ausführungsschlüssel (A8):
 * zwei Abschlüsse derselben Aufgabe ergeben genau eine Buchung; auf allen Geräten gewinnt
 * deterministisch die Bewegung mit der kleineren ID.
 */
async function applyMovement(
  db: SeedlyDatabase,
  incoming: Movement,
  conflict: (
    kind: ConflictKind,
    field: string | null,
    localValue: unknown,
    remoteValue: unknown,
    outcome: Conflict['outcome'],
  ) => void,
): Promise<void> {
  if (incoming.executionKey) {
    const rivals = await db.movements.where('executionKey').equals(incoming.executionKey).toArray();
    const rival = rivals.find((movement) => movement.id !== incoming.id);
    if (rival) {
      const remoteWins = incoming.id < rival.id;
      conflict(
        'duplicate-completion',
        null,
        { movementId: rival.id, amount: rival.amount },
        { movementId: incoming.id, amount: incoming.amount },
        remoteWins ? 'remote' : 'local',
      );
      if (!remoteWins) return;
      await db.movements.delete(rival.id);
    }
  }
  const lot = await db.lots.get(incoming.lotId);
  if (lot && lot.deletedAt !== null) {
    conflict('movement-on-deleted-lot', null, null, incoming.amount, 'kept');
  }
  await db.movements.put(incoming);
}
