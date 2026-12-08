import { Dexie, type Table } from 'dexie';
import { allTables, versionKey, type Conflict, type DeviceMeta, type SeedlyDatabase } from './db';
import {
  entityDefinitions,
  type EntityDefinition,
  type EntityOf,
  type EntityRegistry,
  type EntityType,
} from './entities';
import { formatHlc, nextHlc } from './hlc';
import { uuidv7 } from './ids';
import {
  outboxEntrySchema,
  payloadSchemaVersion,
  type OperationAction,
  type OutboxEntry,
  type Workspace,
} from './model';

export type DomainErrorCode =
  | 'not-found'
  | 'deleted'
  | 'immutable'
  | 'invalid'
  | 'workspace-linked'
  | 'last-workspace'
  | 'attachment-size'
  | 'attachment-format';

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}

export interface RepositoryOptions {
  now?: () => number;
  /**
   * Testnaht: wird innerhalb der Transaktion nach allen Schreibvorgängen aufgerufen.
   * Ein Fehler hier muss die gesamte Transaktion zurückrollen.
   */
  beforeCommit?: (operations: readonly OutboxEntry[]) => void;
  /** Testnaht: zusätzliche Entitätsarten (Szenario-Tests des Abgleichs). */
  entities?: EntityRegistry;
}

interface OperationDraft {
  workspaceId: string;
  entityType: EntityType;
  entityId: string;
  action: OperationAction;
  payload: Record<string, unknown>;
}

/**
 * Schreibzugriff innerhalb einer Transaktion. Jede Änderung prüft die vollständige Entität mit
 * ihrem Schema, schreibt sie und erzeugt die Operation; alles wird gemeinsam festgeschrieben.
 */
export interface MutationContext {
  readonly now: number;
  newId(): string;
  create<T extends EntityType>(
    type: T,
    workspaceId: string,
    entity: Omit<EntityOf<T>, 'createdAt' | 'updatedAt'> & Partial<EntityOf<T>>,
  ): Promise<EntityOf<T>>;
  /** Ändert Felder; ohne tatsächliche Änderung keine Operation. */
  update<T extends EntityType>(
    type: T,
    workspaceId: string,
    id: string,
    changes: Partial<Omit<EntityOf<T>, 'id' | 'createdAt' | 'updatedAt'>>,
  ): Promise<EntityOf<T>>;
  /** Löschmarkierung (nur Arten mit `softDelete`). */
  remove(type: EntityType, workspaceId: string, id: string): Promise<void>;
}

export interface DeviceInfo {
  deviceId: string;
  createdAt: number;
}

export class Repository {
  readonly db: SeedlyDatabase;
  private readonly now: () => number;
  private readonly beforeCommit: ((operations: readonly OutboxEntry[]) => void) | undefined;
  readonly entities: EntityRegistry;

  constructor(db: SeedlyDatabase, options: RepositoryOptions = {}) {
    this.db = db;
    this.now = options.now ?? Date.now;
    this.beforeCommit = options.beforeCommit;
    this.entities = options.entities ?? entityDefinitions;
  }

  private definition(type: string): EntityDefinition {
    const definition = this.entities[type];
    if (!definition) throw new DomainError('invalid', `Unbekannte Entitätsart ${type}`);
    return definition;
  }

  // ---------- Arbeitsbereiche (Grundlage für Schritt 4) ----------

  async createWorkspace(name: string): Promise<Workspace> {
    return this.mutate(async (ctx) => {
      const id = ctx.newId();
      return ctx.create('workspace', id, { id, name });
    });
  }

  /**
   * Liefert den ersten Arbeitsbereich oder legt beim ersten Start einen an. In einer Transaktion,
   * damit zwei gleichzeitig startende Fenster nicht zwei Arbeitsbereiche anlegen.
   */
  async ensureWorkspace(defaultName: string): Promise<Workspace> {
    return this.mutate(async (ctx) => {
      const [existing] = await this.listWorkspaces();
      if (existing) return existing;
      const id = ctx.newId();
      return ctx.create('workspace', id, { id, name: defaultName });
    });
  }

  /**
   * Entfernt einen Arbeitsbereich mit allen zugehörigen Daten **nur auf diesem Gerät** (keine
   * Operation). Der Aufrufer legt vorher eine lokale Sicherung an. Verknüpfte Arbeitsbereiche
   * müssen erst getrennt werden; der letzte bleibt immer erhalten.
   *
   * Der Sequenzzähler des Arbeitsbereichs bleibt stehen: Tritt das Gerät ihm später wieder bei,
   * dürfen keine Nummern doppelt vergeben werden, die schon in der Cloud liegen.
   */
  async deleteLocalWorkspace(workspaceId: string): Promise<void> {
    const db = this.db;
    await db.transaction('rw', allTables(db), async () => {
      if (!(await db.workspaces.get(workspaceId))) {
        throw new DomainError('not-found', `Arbeitsbereich ${workspaceId} fehlt`);
      }
      if ((await db.workspaces.count()) <= 1) {
        throw new DomainError('last-workspace', 'Der letzte Arbeitsbereich bleibt erhalten');
      }
      if (await db.syncState.get(workspaceId)) {
        throw new DomainError('workspace-linked', 'Arbeitsbereich ist mit der Cloud verbunden');
      }
      for (const table of db.tables) {
        if (table.name === 'workspaces' || table.name === 'meta') continue;
        await workspaceRows(table, workspaceId).delete();
      }
      await db.workspaces.delete(workspaceId);
    });
  }

  async renameWorkspace(id: string, name: string): Promise<Workspace> {
    return this.mutate((ctx) => ctx.update('workspace', id, id, { name }));
  }

  async listWorkspaces(): Promise<Workspace[]> {
    const all = await this.db.workspaces.toArray();
    return all.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  async getDevice(): Promise<DeviceInfo | null> {
    const device = await this.db.meta.get('device');
    return device ? { deviceId: device.deviceId, createdAt: device.createdAt } : null;
  }

  async pendingOperations(workspaceId?: string): Promise<number> {
    const pending = this.db.outbox.where('status').equals('pending');
    return workspaceId
      ? pending.filter((entry) => entry.workspaceId === workspaceId).count()
      : pending.count();
  }

  // ---------- Konflikte (lokale Liste dieses Geräts) ----------

  /** Noch nicht quittierte Konflikte, neueste zuerst. */
  async openConflicts(): Promise<Conflict[]> {
    const all = await this.db.conflicts
      .filter((conflict) => conflict.acknowledgedAt === null)
      .toArray();
    return all.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  }

  /** Quittieren blendet den Konflikt aus; er bleibt für die Diagnose gespeichert. */
  async acknowledgeConflict(id: string): Promise<void> {
    await this.db.conflicts.update(id, { acknowledgedAt: this.now() });
  }

  // ---------- Schreibpfad ----------

  /**
   * Führt `work` in einer Transaktion über alle Tabellen aus: Fachdaten, Feldversionen,
   * Outbox und Gerätezähler werden gemeinsam geschrieben oder gar nicht.
   */
  async mutate<T>(work: (ctx: MutationContext) => Promise<T>): Promise<T> {
    const db = this.db;
    return db.transaction('rw', allTables(db), async () => {
      const now = this.now();
      const drafts: OperationDraft[] = [];
      const ctx: MutationContext = {
        now,
        newId: () => uuidv7(now),
        create: async (type, workspaceId, input) => {
          const definition = this.definition(type);
          const entity = definition.schema.parse({
            createdAt: now,
            updatedAt: now,
            ...input,
          }) as EntityOf<typeof type>;
          await db.table(definition.table).add(entity);
          drafts.push({
            workspaceId,
            entityType: type,
            entityId: entity.id,
            action: 'create',
            payload: { ...entity },
          });
          return entity;
        },
        update: async (type, workspaceId, id, changes) => {
          const definition = this.definition(type);
          if (definition.immutable)
            throw new DomainError('immutable', `${type} ist unveränderlich`);
          const current = await this.requireActive(type, id);
          const next = definition.schema.parse({ ...current, ...changes, updatedAt: now });
          const changed = Object.keys(changes).filter(
            (field) =>
              JSON.stringify((next as Record<string, unknown>)[field]) !==
              JSON.stringify(current[field]),
          );
          if (changed.length === 0) return current as EntityOf<typeof type>;
          await db.table(definition.table).put(next);
          const payload: Record<string, unknown> = { updatedAt: now };
          for (const field of changed) payload[field] = (next as Record<string, unknown>)[field];
          drafts.push({ workspaceId, entityType: type, entityId: id, action: 'update', payload });
          return next as EntityOf<typeof type>;
        },
        remove: async (type, workspaceId, id) => {
          const definition = this.definition(type);
          if (!definition.softDelete) {
            throw new DomainError('invalid', `${type} wird nicht per Markierung gelöscht`);
          }
          const current = await this.requireActive(type, id);
          await db.table(definition.table).put({ ...current, deletedAt: now, updatedAt: now });
          drafts.push({
            workspaceId,
            entityType: type,
            entityId: id,
            action: 'delete',
            payload: { deletedAt: now, updatedAt: now },
          });
        },
      };
      const result = await work(ctx);
      if (drafts.length > 0) await this.writeOperations(drafts, now);
      return result;
    });
  }

  private async writeOperations(drafts: readonly OperationDraft[], now: number): Promise<void> {
    const db = this.db;
    const device = (await db.meta.get('device')) ?? newDevice(now);
    const batchId = uuidv7(now);
    let hlc = device.hlc;
    const workspaceSeqs = { ...device.workspaceSeqs };
    const operations: OutboxEntry[] = [];
    for (const draft of drafts) {
      const deviceSeq = (workspaceSeqs[draft.workspaceId] ?? 0) + 1;
      workspaceSeqs[draft.workspaceId] = deviceSeq;
      hlc = nextHlc(hlc, now);
      const hlcText = formatHlc(hlc, device.deviceId);
      const base = await this.trackVersions(draft, hlcText);
      operations.push(
        outboxEntrySchema.parse({
          ...draft,
          base,
          operationId: uuidv7(now),
          batchId,
          deviceId: device.deviceId,
          actorId: null,
          deviceSeq,
          hlc: hlcText,
          schemaVersion: payloadSchemaVersion,
          createdAt: now,
          status: 'pending',
          packPath: null,
        }),
      );
    }
    await db.outbox.bulkAdd(operations);
    await db.meta.put({ ...device, hlc, workspaceSeqs });
    this.beforeCommit?.(operations);
  }

  /**
   * Führt die Feldversionen nach und liefert die Basisversion der Operation:
   * update – Versionen der geänderten Felder; delete – alle Versionen; create – keine.
   */
  private async trackVersions(
    draft: OperationDraft,
    hlc: string,
  ): Promise<Record<string, string> | null> {
    if (this.definition(draft.entityType).immutable) return null;
    const key = versionKey(draft.entityType, draft.entityId);
    const current = (await this.db.versions.get(key))?.fields ?? {};
    const changed = Object.keys(draft.payload);
    let base: Record<string, string> | null = null;
    if (draft.action === 'update') {
      base = Object.fromEntries(
        changed.flatMap((field) => (current[field] ? [[field, current[field]]] : [])),
      );
    } else if (draft.action === 'delete') {
      base = { ...current };
    }
    const fields = { ...current };
    for (const field of changed) fields[field] = hlc;
    await this.db.versions.put({
      key,
      workspaceId: draft.workspaceId,
      entityType: draft.entityType,
      entityId: draft.entityId,
      fields,
    });
    return base;
  }

  private async requireActive(type: EntityType, id: string): Promise<Record<string, unknown>> {
    const definition = this.definition(type);
    const current = (await this.db.table(definition.table).get(id)) as
      Record<string, unknown> | undefined;
    if (!current) throw new DomainError('not-found', `${type} ${id} nicht gefunden`);
    if (definition.softDelete && current.deletedAt != null) {
      throw new DomainError('deleted', `${type} ${id} ist gelöscht`);
    }
    return current;
  }
}

/**
 * Zeilen eines Arbeitsbereichs in einer Tabelle, über einen passenden Index; ohne Index wird
 * gefiltert. So erfasst das Löschen auch Tabellen späterer Schema-Versionen.
 */
function workspaceRows(table: Table, workspaceId: string) {
  const schema = table.schema;
  if (schema.primKey.keyPath === 'workspaceId') return table.where(':id').equals(workspaceId);
  if (schema.idxByName.workspaceId) return table.where('workspaceId').equals(workspaceId);
  const compound = schema.indexes.find(
    (index) => Array.isArray(index.keyPath) && index.keyPath[0] === 'workspaceId',
  );
  if (compound) {
    return table
      .where(compound.name)
      .between([workspaceId, Dexie.minKey], [workspaceId, Dexie.maxKey], true, true);
  }
  return table.filter((row: { workspaceId?: unknown }) => row.workspaceId === workspaceId);
}

/** Neuer Gerätezustand (erste Änderung oder erster Abgleich auf diesem Gerät). */
export function newDevice(now: number): DeviceMeta {
  return { key: 'device', deviceId: uuidv7(now), hlc: null, workspaceSeqs: {}, createdAt: now };
}
