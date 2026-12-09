import { z } from 'zod';
import { versionKey, type Conflict, type SeedlyDatabase } from '../data/db';
import { workspaceOf, type EntityDefinition, type EntityRegistry } from '../data/entities';
import { payloadSchemaVersion, type Operation } from '../data/model';

// Anwenden fremder Operationen (A8, Regeln aus Phase 0). Läuft innerhalb einer Transaktion der
// Sync-Engine. Grundsätze: idempotent, reihenfolgeunabhängig (gleicher Endzustand auf allen
// Geräten), kein stiller Verlust – gleichzeitige sichtbare Änderungen erzeugen einen Konflikt.
// Anders als im Prototyp ohne Sonderfälle je Entitätsart: alles über die Registrierung (U2).

export type ConflictKind = 'field' | 'edited-after-delete' | 'deleted-while-edited';

const deletePayloadSchema = z.object({
  deletedAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
});

/**
 * Vor der Transaktion: Nutzlast streng prüfen. Wirft bei unbekannter Art, neuerem Schema oder
 * ungültigen Daten; die Engine stellt das Paket dann unter Quarantäne (eine neuere App-Version
 * prüft es erneut).
 */
export function normalizeOperation(operation: Operation, registry: EntityRegistry): Operation {
  const definition = registry[operation.entityType];
  if (!definition) throw new Error(`Unbekannte Entitätsart ${operation.entityType}`);
  if (operation.schemaVersion > payloadSchemaVersion) {
    throw new Error(`Operation aus neuerer Version (Schema ${operation.schemaVersion})`);
  }
  let payload: Record<string, unknown>;
  if (operation.action === 'create') {
    const entity = definition.schema.parse(operation.payload) as Record<string, unknown>;
    if (entity.id !== operation.entityId) throw new Error('Entitäts-ID passt nicht zur Operation');
    if (workspaceOf(definition, entity) !== operation.workspaceId) {
      throw new Error('Arbeitsbereich passt nicht');
    }
    payload = entity;
  } else if (operation.action === 'delete') {
    if (!definition.softDelete) throw new Error(`${definition.type} wird nicht gelöscht`);
    payload = deletePayloadSchema.parse(operation.payload);
  } else {
    if (definition.immutable) throw new Error(`${definition.type} ist unveränderlich`);
    const partial = (definition.schema as unknown as z.ZodObject).partial();
    payload = partial.parse(operation.payload) as Record<string, unknown>;
    if ('id' in payload || definition.workspaceField in payload) {
      throw new Error('Identität darf nicht geändert werden');
    }
    if (Object.keys(payload).length === 0) throw new Error('Leere Änderung');
  }
  return { ...operation, payload };
}

export type ApplyOutcome = { outcome: 'applied'; conflicts: Conflict[] } | { outcome: 'deferred' };

type EntityRecord = Record<string, unknown> & { id: string };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Inhalt mit sortierten Schlüsseln (gleicher Inhalt = gleicher Text auf allen Geräten). */
function canonicalJson(value: Record<string, unknown>): string {
  return JSON.stringify(
    Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))),
  );
}

/** Deterministische Wahl zwischen zwei Fassungen einer unveränderlichen Entität. */
export function immutableWins(
  incoming: Record<string, unknown>,
  existing: Record<string, unknown>,
): boolean {
  const a = canonicalJson(incoming);
  const b = canonicalJson(existing);
  if (a === b) return false;
  const timeA = typeof incoming.createdAt === 'number' ? incoming.createdAt : 0;
  const timeB = typeof existing.createdAt === 'number' ? existing.createdAt : 0;
  return timeA !== timeB ? timeA > timeB : a > b;
}

/**
 * Wendet eine normalisierte fremde Operation an. `deferred`, wenn eine Voraussetzung fehlt
 * (Arbeitsbereich oder Anlage der Entität noch nicht angekommen); der nächste Lauf versucht erneut.
 */
export async function applyOperation(
  db: SeedlyDatabase,
  registry: EntityRegistry,
  op: Operation,
  now: number,
): Promise<ApplyOutcome> {
  const definition = registry[op.entityType] as EntityDefinition;
  const table = db.table<EntityRecord, string>(definition.table);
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
    definition.immutable
      ? Promise.resolve()
      : db.versions.put({
          key,
          workspaceId: op.workspaceId,
          entityType: op.entityType,
          entityId: op.entityId,
          fields: versions,
        });

  if (op.action === 'create') {
    if (definition.workspaceField !== 'id' && !(await db.workspaces.get(op.workspaceId))) {
      return { outcome: 'deferred' };
    }
    if (!existing) {
      await table.put(op.payload as EntityRecord);
      for (const field of Object.keys(op.payload)) versions[field] = op.hlc;
      await saveVersions();
      return { outcome: 'applied', conflicts };
    }
    // Unveränderliche Entitäten mit derselben ID: in der Regel gleich (z. B. Storno mit
    // abgeleiteter ID). Legen zwei Geräte dieselbe abgeleitete Buchung mit verschiedenen Angaben
    // an (0.4: dieselbe Planaufgabe auf zwei Geräten mit anderer Anzahl erledigt), gilt auf allen
    // Geräten dieselbe Fassung: die später angelegte, bei Gleichstand die nach Inhalt größere.
    if (definition.immutable) {
      if (immutableWins(op.payload, existing)) await table.put(op.payload as EntityRecord);
      return { outcome: 'applied', conflicts };
    }
    // Bereits vorhanden (z. B. aus Snapshot): wie Änderung ohne Konfliktprüfung behandeln.
  }

  if (!existing) return { outcome: 'deferred' };
  const merged: EntityRecord = { ...existing };
  const visible = definition.conflictFields;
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
