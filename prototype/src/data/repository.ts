import {
  attachmentSchema,
  maxAttachmentBytes,
  lotSchema,
  movementSchema,
  noteSchema,
  outboxEntrySchema,
  schemaVersion,
  taskSchema,
  workspaceSchema,
  type Attachment,
  type Direction,
  type EntityType,
  type Lot,
  type Movement,
  type MovementReason,
  type Note,
  type Conflict,
  type OutboxEntry,
  type OperationAction,
  type Task,
  type Unit,
  type Workspace,
} from '../domain/model';
import { computeStock, isValidAmount, type StockSummary } from '../domain/stock';
import { allTables, versionKey, type DeviceMeta, type SeedlyDatabase, type Transfer } from './db';
import { sha256Hex } from './hash';
import { formatHlc, nextHlc } from './hlc';
import { uuidv7 } from './ids';

export type DomainErrorCode =
  | 'not-found'
  | 'deleted'
  | 'unit-mismatch'
  | 'invalid-quantity'
  | 'workspace-linked'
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
   * Ein Fehler hier muss die gesamte Transaktion zurückrollen (P03).
   */
  beforeCommit?: (operations: readonly OutboxEntry[]) => void;
}

interface OperationDraft {
  workspaceId: string;
  entityType: EntityType;
  entityId: string;
  action: OperationAction;
  payload: Record<string, unknown>;
}

interface MutationContext {
  now: number;
  newId: () => string;
  record: (draft: OperationDraft) => void;
}

export interface LotView {
  lot: Lot;
  stock: StockSummary;
}

export interface AttachmentView {
  attachment: Attachment;
  /** Inhalt liegt auf diesem Gerät. */
  local: boolean;
  transfer: { status: Transfer['status']; offset: number; lastError: string | null } | null;
}

export interface OutboxSummary {
  deviceId: string | null;
  pending: number;
  total: number;
  recent: OutboxEntry[];
  /** Nicht verwendbare entfernte Dateien (Sync). */
  quarantined: number;
}

export class Repository {
  readonly db: SeedlyDatabase;
  private readonly now: () => number;
  private readonly beforeCommit: ((operations: readonly OutboxEntry[]) => void) | undefined;

  constructor(db: SeedlyDatabase, options: RepositoryOptions = {}) {
    this.db = db;
    this.now = options.now ?? Date.now;
    this.beforeCommit = options.beforeCommit;
  }

  // ---------- Schreiben ----------

  /**
   * Liefert den bevorzugten (zuletzt gewählten) Arbeitsbereich, sonst den ersten;
   * legt beim ersten Start einen an.
   */
  async ensureWorkspace(defaultName: string, preferredId?: string | null): Promise<Workspace> {
    return this.mutate(async (ctx) => {
      if (preferredId) {
        const preferred = await this.db.workspaces.get(preferredId);
        if (preferred) return preferred;
      }
      const existing = await this.db.workspaces.orderBy('id').first();
      if (existing) return existing;
      const workspace = workspaceSchema.parse({
        id: ctx.newId(),
        name: defaultName,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      });
      await this.db.workspaces.add(workspace);
      ctx.record(create(workspace.id, 'workspace', workspace.id, workspace));
      return workspace;
    });
  }

  /** Legt einen weiteren lokalen Arbeitsbereich an (z. B. vor dem Beitritt getrennt halten). */
  async createWorkspace(name: string): Promise<Workspace> {
    return this.mutate(async (ctx) => {
      const workspace = workspaceSchema.parse({
        id: ctx.newId(),
        name,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      });
      await this.db.workspaces.add(workspace);
      ctx.record(create(workspace.id, 'workspace', workspace.id, workspace));
      return workspace;
    });
  }

  async createLot(input: {
    workspaceId: string;
    name: string;
    unit: Unit;
    initialQuantity?: number;
  }): Promise<Lot> {
    return this.mutate(async (ctx) => {
      await this.requireWorkspace(input.workspaceId);
      const lot = lotSchema.parse({
        id: ctx.newId(),
        workspaceId: input.workspaceId,
        name: input.name,
        unit: input.unit,
        createdAt: ctx.now,
        updatedAt: ctx.now,
        deletedAt: null,
      });
      await this.db.lots.add(lot);
      ctx.record(create(lot.workspaceId, 'lot', lot.id, lot));
      if (input.initialQuantity !== undefined && input.initialQuantity !== 0) {
        await this.writeMovement(ctx, lot, {
          direction: input.initialQuantity > 0 ? 'in' : 'out',
          amount: Math.abs(input.initialQuantity),
          reason: 'initial',
          taskId: null,
          executionKey: null,
        });
      }
      return lot;
    });
  }

  async renameLot(lotId: string, name: string): Promise<void> {
    await this.mutate(async (ctx) => {
      const lot = await this.requireActiveLot(lotId);
      const next = lotSchema.parse({ ...lot, name, updatedAt: ctx.now });
      if (next.name === lot.name) return;
      await this.db.lots.put(next);
      ctx.record(update(lot.workspaceId, 'lot', lot.id, { name: next.name, updatedAt: ctx.now }));
    });
  }

  async deleteLot(lotId: string): Promise<void> {
    await this.mutate(async (ctx) => {
      const lot = await this.requireActiveLot(lotId);
      await this.db.lots.put({ ...lot, deletedAt: ctx.now, updatedAt: ctx.now });
      ctx.record(remove(lot.workspaceId, 'lot', lot.id, ctx.now));
    });
  }

  async addMovement(input: {
    lotId: string;
    direction: Direction;
    /** Immer positiv; die Richtung bestimmt Zugang oder Entnahme. */
    amount: number;
    reason: Exclude<MovementReason, 'initial' | 'task'>;
    /** Optional zur Prüfung; muss zur Einheit der Charge passen. */
    unit?: Unit;
  }): Promise<Movement> {
    return this.mutate(async (ctx) => {
      const lot = await this.requireActiveLot(input.lotId);
      if (input.unit !== undefined && input.unit !== lot.unit) {
        throw new DomainError(
          'unit-mismatch',
          `Einheit ${input.unit} passt nicht zur Charge (${lot.unit})`,
        );
      }
      return this.writeMovement(ctx, lot, {
        direction: input.direction,
        amount: input.amount,
        reason: input.reason,
        taskId: null,
        executionKey: null,
      });
    });
  }

  async addNote(input: { lotId: string; text: string }): Promise<Note> {
    return this.mutate(async (ctx) => {
      const lot = await this.requireActiveLot(input.lotId);
      const note = noteSchema.parse({
        id: ctx.newId(),
        workspaceId: lot.workspaceId,
        lotId: lot.id,
        text: input.text,
        createdAt: ctx.now,
        updatedAt: ctx.now,
        deletedAt: null,
      });
      await this.db.notes.add(note);
      ctx.record(create(note.workspaceId, 'note', note.id, note));
      return note;
    });
  }

  async deleteNote(noteId: string): Promise<void> {
    await this.mutate(async (ctx) => {
      const note = await this.db.notes.get(noteId);
      if (!note) throw new DomainError('not-found', `Notiz ${noteId} nicht gefunden`);
      if (note.deletedAt !== null) return;
      await this.db.notes.put({ ...note, deletedAt: ctx.now, updatedAt: ctx.now });
      ctx.record(remove(note.workspaceId, 'note', note.id, ctx.now));
    });
  }

  /**
   * Foto ablegen (P12): Inhalt lokal als Blob unter seinem SHA-256, Metadaten als Operation.
   * Der Hash wird vor der Transaktion gebildet (WebCrypto ist asynchron und hielte sie sonst
   * nicht offen). Der Upload folgt beim nächsten Abgleich.
   */
  async addAttachment(input: {
    lotId: string;
    name: string;
    mimeType: string;
    data: ArrayBuffer;
  }): Promise<Attachment> {
    if (input.data.byteLength === 0 || input.data.byteLength > maxAttachmentBytes) {
      throw new DomainError('attachment-size', `Größe ${input.data.byteLength} Bytes`);
    }
    const sha256 = await sha256Hex(input.data);
    return this.mutate(async (ctx) => {
      const lot = await this.requireActiveLot(input.lotId);
      const attachment = attachmentSchema.parse({
        id: ctx.newId(),
        workspaceId: lot.workspaceId,
        lotId: lot.id,
        name: input.name.trim() || 'foto',
        mimeType: input.mimeType,
        size: input.data.byteLength,
        sha256,
        createdAt: ctx.now,
        updatedAt: ctx.now,
        deletedAt: null,
      });
      if (!(await this.db.blobs.get(sha256))) {
        await this.db.blobs.put({
          sha256,
          mimeType: input.mimeType,
          size: input.data.byteLength,
          data: input.data,
          storedAt: ctx.now,
        });
      }
      if (!(await this.db.transfers.get(sha256))) {
        await this.db.transfers.put({
          sha256,
          workspaceId: lot.workspaceId,
          status: 'pending',
          sessionId: null,
          offset: 0,
          size: input.data.byteLength,
          lastError: null,
          updatedAt: ctx.now,
        });
      }
      await this.db.attachments.add(attachment);
      ctx.record(create(attachment.workspaceId, 'attachment', attachment.id, attachment));
      return attachment;
    });
  }

  /** Markiert den Anhang als gelöscht; der Inhalt bleibt (gleicher Inhalt kann mehrfach vorkommen). */
  async deleteAttachment(attachmentId: string): Promise<void> {
    await this.mutate(async (ctx) => {
      const attachment = await this.db.attachments.get(attachmentId);
      if (!attachment) throw new DomainError('not-found', `Anhang ${attachmentId} nicht gefunden`);
      if (attachment.deletedAt !== null) return;
      await this.db.attachments.put({ ...attachment, deletedAt: ctx.now, updatedAt: ctx.now });
      ctx.record(remove(attachment.workspaceId, 'attachment', attachment.id, ctx.now));
    });
  }

  async createTask(input: { lotId: string; title: string; quantity: number }): Promise<Task> {
    return this.mutate(async (ctx) => {
      const lot = await this.requireActiveLot(input.lotId);
      if (!isValidAmount(input.quantity, lot.unit)) {
        throw new DomainError('invalid-quantity', `Ungültige Menge ${input.quantity}`);
      }
      const task = taskSchema.parse({
        id: ctx.newId(),
        workspaceId: lot.workspaceId,
        lotId: lot.id,
        title: input.title,
        quantity: input.quantity,
        status: 'open',
        completedAt: null,
        createdAt: ctx.now,
        updatedAt: ctx.now,
        deletedAt: null,
      });
      await this.db.tasks.add(task);
      ctx.record(create(task.workspaceId, 'task', task.id, task));
      return task;
    });
  }

  /**
   * Schließt eine Aufgabe ab und bucht die Entnahme in derselben Transaktion.
   * Idempotent: Ein zweiter Abschluss erzeugt weder Bewegung noch Operation.
   */
  async completeTask(taskId: string): Promise<{ completed: boolean }> {
    return this.mutate(async (ctx) => {
      const task = await this.db.tasks.get(taskId);
      if (!task) throw new DomainError('not-found', `Aufgabe ${taskId} nicht gefunden`);
      if (task.deletedAt !== null) throw new DomainError('deleted', `Aufgabe ${taskId} gelöscht`);
      const executionKey = `${task.id}:complete`;
      const alreadyBooked = await this.db.movements
        .where('executionKey')
        .equals(executionKey)
        .count();
      if (task.status === 'done' || alreadyBooked > 0) return { completed: false };

      const lot = await this.db.lots.get(task.lotId);
      if (!lot) throw new DomainError('not-found', `Charge ${task.lotId} nicht gefunden`);
      await this.db.tasks.put({
        ...task,
        status: 'done',
        completedAt: ctx.now,
        updatedAt: ctx.now,
      });
      ctx.record(
        update(task.workspaceId, 'task', task.id, {
          status: 'done',
          completedAt: ctx.now,
          updatedAt: ctx.now,
        }),
      );
      await this.writeMovement(ctx, lot, {
        direction: 'out',
        amount: task.quantity,
        reason: 'task',
        taskId: task.id,
        executionKey,
      });
      return { completed: true };
    });
  }

  // ---------- Lesen ----------

  async listWorkspaces(): Promise<Workspace[]> {
    const workspaces = await this.db.workspaces.toArray();
    return workspaces.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  /**
   * Entfernt einen nur lokal vorhandenen Arbeitsbereich mit allen Daten (keine Operation, weil er
   * nie übertragen wurde). Vorher muss der Aufrufer eine Sicherung anlegen.
   */
  async deleteLocalWorkspace(workspaceId: string): Promise<void> {
    const db = this.db;
    await db.transaction('rw', allTables(db), async () => {
      if (await db.syncState.get(workspaceId)) {
        throw new DomainError('workspace-linked', 'Arbeitsbereich ist mit der Cloud verbunden');
      }
      for (const table of [
        db.lots,
        db.movements,
        db.notes,
        db.tasks,
        db.attachments,
        db.transfers,
        db.versions,
        db.conflicts,
      ]) {
        await table.where('workspaceId').equals(workspaceId).delete();
      }
      await db.outbox.filter((entry) => entry.workspaceId === workspaceId).delete();
      await db.workspaces.delete(workspaceId);
      const device = await db.meta.get('device');
      if (device?.workspaceSeqs?.[workspaceId] !== undefined) {
        const workspaceSeqs = Object.fromEntries(
          Object.entries(device.workspaceSeqs).filter(([id]) => id !== workspaceId),
        );
        await db.meta.put({ ...device, workspaceSeqs });
      }
    });
  }

  async getWorkspace(): Promise<Workspace | undefined> {
    return this.db.workspaces.orderBy('id').first();
  }

  async listLots(workspaceId: string): Promise<LotView[]> {
    const [lots, movements] = await Promise.all([
      this.db.lots.where('workspaceId').equals(workspaceId).toArray(),
      this.db.movements.where('workspaceId').equals(workspaceId).toArray(),
    ]);
    return lots
      .filter((lot) => lot.deletedAt === null)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      .map((lot) => ({ lot, stock: computeStock(lot, movements) }));
  }

  async listMovements(lotId: string): Promise<Movement[]> {
    const movements = await this.db.movements.where('lotId').equals(lotId).toArray();
    return movements.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  }

  async listNotes(lotId: string): Promise<Note[]> {
    const notes = await this.db.notes.where('lotId').equals(lotId).toArray();
    return notes
      .filter((note) => note.deletedAt === null)
      .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  }

  /** Anhänge einer Charge mit Übertragungs- und Inhaltszustand. */
  async listAttachments(lotId: string): Promise<AttachmentView[]> {
    const attachments = (await this.db.attachments.where('lotId').equals(lotId).toArray())
      .filter((attachment) => attachment.deletedAt === null)
      .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    return Promise.all(
      attachments.map(async (attachment) => {
        const [blob, transfer] = await Promise.all([
          this.db.blobs.get(attachment.sha256),
          this.db.transfers.get(attachment.sha256),
        ]);
        return {
          attachment,
          local: blob !== undefined,
          transfer: transfer
            ? { status: transfer.status, offset: transfer.offset, lastError: transfer.lastError }
            : null,
        };
      }),
    );
  }

  async getBlob(sha256: string): Promise<{ data: ArrayBuffer; mimeType: string } | undefined> {
    const blob = await this.db.blobs.get(sha256);
    return blob && { data: blob.data, mimeType: blob.mimeType };
  }

  async listTasks(lotId: string): Promise<Task[]> {
    const tasks = await this.db.tasks.where('lotId').equals(lotId).toArray();
    return tasks
      .filter((task) => task.deletedAt === null)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  /** Offene Konflikte (nur lokal sichtbar; Quittieren erzeugt keine Operation). */
  async listOpenConflicts(workspaceId: string): Promise<Conflict[]> {
    const conflicts = await this.db.conflicts.where('workspaceId').equals(workspaceId).toArray();
    return conflicts
      .filter((conflict) => conflict.acknowledgedAt === null)
      .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  }

  async acknowledgeConflict(conflictId: string): Promise<void> {
    await this.db.conflicts.update(conflictId, { acknowledgedAt: this.now() });
  }

  async outboxSummary(limit = 10): Promise<OutboxSummary> {
    const [device, pending, total, recent, quarantined] = await Promise.all([
      this.db.meta.get('device'),
      this.db.outbox.where('status').equals('pending').count(),
      this.db.outbox.count(),
      this.db.outbox.orderBy('deviceSeq').reverse().limit(limit).toArray(),
      this.db.quarantine.count(),
    ]);
    return { deviceId: device?.deviceId ?? null, pending, total, recent, quarantined };
  }

  // ---------- Intern ----------

  /**
   * Führt eine Änderung aus: Fachdaten, Outbox-Einträge und Gerätezähler werden in genau
   * einer IndexedDB-Transaktion geschrieben. Wirft `work` oder `beforeCommit`, bleibt nichts zurück.
   */
  private async mutate<T>(work: (ctx: MutationContext) => Promise<T>): Promise<T> {
    const db = this.db;
    return db.transaction('rw', allTables(db), async () => {
      const now = this.now();
      const drafts: OperationDraft[] = [];
      const result = await work({
        now,
        newId: () => uuidv7(now),
        record: (draft) => drafts.push(draft),
      });
      if (drafts.length === 0) return result;

      const device = (await db.meta.get('device')) ?? newDevice(now);
      const batchId = uuidv7(now);
      let { deviceSeq, hlc } = device;
      const workspaceSeqs = { ...device.workspaceSeqs };
      const operations: OutboxEntry[] = [];
      for (const draft of drafts) {
        const previous =
          workspaceSeqs[draft.workspaceId] ??
          (await this.legacySeq(draft.workspaceId, device.deviceId));
        const workspaceSeq = previous + 1;
        workspaceSeqs[draft.workspaceId] = workspaceSeq;
        deviceSeq = Math.max(deviceSeq + 1, workspaceSeq);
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
            // Lückenlos je Gerät und Arbeitsbereich (Grundlage der Sync-Cursor).
            deviceSeq: workspaceSeq,
            hlc: hlcText,
            schemaVersion,
            createdAt: now,
            status: 'pending',
            packPath: null,
          }),
        );
      }
      await db.outbox.bulkAdd(operations);
      await db.meta.put({ ...device, deviceSeq, hlc, workspaceSeqs });
      this.beforeCommit?.(operations);
      return result;
    });
  }

  /** Höchste Nummer eines Arbeitsbereichs aus der Zeit vor `workspaceSeqs`. */
  private async legacySeq(workspaceId: string, deviceId: string): Promise<number> {
    const entries = await this.db.outbox.toArray();
    return entries
      .filter((entry) => entry.workspaceId === workspaceId && entry.deviceId === deviceId)
      .reduce((max, entry) => Math.max(max, entry.deviceSeq), 0);
  }

  /**
   * Führt die Feldversionen nach und liefert die Basisversion der Operation:
   * update – Versionen der geänderten Felder; delete – alle Versionen; create – keine.
   */
  private async trackVersions(
    draft: OperationDraft,
    hlc: string,
  ): Promise<Record<string, string> | null> {
    // Bewegungen sind unveränderlich: keine Feldversionen nötig (gleich wie beim Anwenden fremder Operationen).
    if (draft.entityType === 'movement') return null;
    const key = versionKey(draft.entityType, draft.entityId);
    const row = await this.db.versions.get(key);
    const current = row?.fields ?? {};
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

  private async writeMovement(
    ctx: MutationContext,
    lot: Lot,
    input: Pick<Movement, 'direction' | 'amount' | 'reason' | 'taskId' | 'executionKey'>,
  ): Promise<Movement> {
    if (!isValidAmount(input.amount, lot.unit)) {
      throw new DomainError('invalid-quantity', `Ungültige Menge ${input.amount} für ${lot.unit}`);
    }
    const movement = movementSchema.parse({
      id: ctx.newId(),
      workspaceId: lot.workspaceId,
      lotId: lot.id,
      direction: input.direction,
      amount: input.amount,
      unit: lot.unit,
      reason: input.reason,
      occurredAt: ctx.now,
      createdAt: ctx.now,
      taskId: input.taskId,
      executionKey: input.executionKey,
    });
    await this.db.movements.add(movement);
    ctx.record(create(movement.workspaceId, 'movement', movement.id, movement));
    return movement;
  }

  private async requireWorkspace(workspaceId: string): Promise<Workspace> {
    const workspace = await this.db.workspaces.get(workspaceId);
    if (!workspace) throw new DomainError('not-found', `Arbeitsbereich ${workspaceId} fehlt`);
    return workspace;
  }

  private async requireActiveLot(lotId: string): Promise<Lot> {
    const lot = await this.db.lots.get(lotId);
    if (!lot) throw new DomainError('not-found', `Charge ${lotId} nicht gefunden`);
    if (lot.deletedAt !== null) throw new DomainError('deleted', `Charge ${lotId} ist gelöscht`);
    return lot;
  }
}

function newDevice(now: number): DeviceMeta {
  return { key: 'device', deviceId: uuidv7(now), deviceSeq: 0, hlc: null };
}

function create(
  workspaceId: string,
  entityType: EntityType,
  entityId: string,
  entity: object,
): OperationDraft {
  return { workspaceId, entityType, entityId, action: 'create', payload: { ...entity } };
}

function update(
  workspaceId: string,
  entityType: EntityType,
  entityId: string,
  changes: Record<string, unknown>,
): OperationDraft {
  return { workspaceId, entityType, entityId, action: 'update', payload: changes };
}

function remove(
  workspaceId: string,
  entityType: EntityType,
  entityId: string,
  deletedAt: number,
): OperationDraft {
  return {
    workspaceId,
    entityType,
    entityId,
    action: 'delete',
    payload: { deletedAt, updatedAt: deletedAt },
  };
}
