import {
  allTables,
  currentDatabaseVersion,
  type Conflict,
  type SeedlyDatabase,
  type SyncState,
} from '../data/db';
import { entityDefinitions, type EntityRegistry } from '../data/entities';
import { parseHlc, receiveHlc } from '../data/hlc';
import {
  operationSchema,
  payloadSchemaVersion,
  type Operation,
  type OutboxEntry,
} from '../data/model';
import { newDevice } from '../data/repository';
import { applyOperation, normalizeOperation } from './apply';
import {
  operationsPrefix,
  packPath,
  packSchema,
  parsePackPath,
  parseSnapshot,
  serializePack,
  snapshotPath,
  snapshotSchema,
  type Snapshot,
} from './format';
import { browserLock, busy, type SyncLock } from './lock';
import { ProviderError, isRetryable, type SyncProvider } from './provider';

// Sync-Engine je Arbeitsbereich (aus Phase 0, P07–P10, P13, P15 bestanden). Abweichungen vom
// Prototyp: nur verknüpfte Arbeitsbereiche (Zeile in `syncState`), Entitäten über die
// Registrierung, eigene Pakete werden nach einem lokalen Löschen wieder geladen, keine Anhänge
// (ab 0.2).

export interface SyncEngineOptions {
  db: SeedlyDatabase;
  provider: SyncProvider;
  workspaceId: string;
  registry?: EntityRegistry;
  now?: () => number;
  /** Warten zwischen Wiederholungen; in Tests ersetzt (deterministisch, ohne echte Zeit). */
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  lock?: SyncLock;
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  packSize?: number;
  /** Fremde Operationen je Transaktion: kurze Transaktionen blockieren Nutzereingaben nicht lange. */
  applyChunkSize?: number;
  /** Fortschritt für Anzeige und Diagnose (welcher Schritt dauert). */
  onProgress?: (progress: SyncProgress) => void;
}

export type SyncProgress =
  | { step: 'upload' | 'download' | 'apply'; done: number; total: number }
  | { step: 'list' }
  | { step: 'wait'; delayMs: number; reason: string };

export type SyncErrorKind = ProviderError['kind'] | 'pack-mismatch' | 'not-linked' | 'unknown';

export interface SyncResult {
  status: 'ok' | 'busy' | 'error';
  error: { kind: SyncErrorKind; message: string } | null;
  uploadedOperations: number;
  downloadedOperations: number;
  appliedOperations: number;
  /** Warten auf Voraussetzungen (z. B. Anlage noch nicht angekommen); nächster Lauf versucht erneut. */
  deferredOperations: number;
  conflicts: Conflict[];
  quarantined: string[];
}

export type SnapshotOutcome = 'written' | 'pending-outbox' | 'unsettled' | 'busy' | 'conflict';

export class SyncEngine {
  private readonly db: SeedlyDatabase;
  private readonly provider: SyncProvider;
  readonly workspaceId: string;
  private readonly registry: EntityRegistry;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly lock: SyncLock;
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly packSize: number;
  private readonly applyChunkSize: number;
  private readonly onProgress: (progress: SyncProgress) => void;

  constructor(options: SyncEngineOptions) {
    this.db = options.db;
    this.provider = options.provider;
    this.workspaceId = options.workspaceId;
    this.registry = options.registry ?? entityDefinitions;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.random = options.random ?? Math.random;
    this.lock = options.lock ?? browserLock();
    this.maxAttempts = options.maxAttempts ?? 5;
    this.baseDelayMs = options.baseDelayMs ?? 500;
    this.maxDelayMs = options.maxDelayMs ?? 30_000;
    this.packSize = options.packSize ?? 100;
    this.applyChunkSize = options.applyChunkSize ?? 25;
    this.onProgress = options.onProgress ?? (() => undefined);
  }

  private get lockName() {
    return `seedly-app-sync:${this.db.name}:${this.workspaceId}`;
  }

  /** Ein vollständiger Lauf: hochladen, herunterladen, anwenden. Die Outbox bleibt bei Fehlern erhalten. */
  async sync(): Promise<SyncResult> {
    const result = emptyResult();
    const outcome = await this.lock.run(this.lockName, async () => {
      try {
        await this.loadState();
        const deviceId = await this.ensureDevice();
        result.uploadedOperations = await this.upload(deviceId);
        const downloaded = await this.download(deviceId, result.quarantined);
        result.downloadedOperations = downloaded.length;
        const applied = await this.apply(downloaded);
        result.appliedOperations = applied.applied;
        result.deferredOperations = applied.deferred;
        result.conflicts = applied.conflicts;
        await this.updateState({ lastSyncAt: this.now(), lastError: null });
        result.status = 'ok';
      } catch (error) {
        result.status = 'error';
        result.error = describeSyncError(error);
        if (result.error.kind !== 'not-linked') {
          await this.updateState({ lastError: `${result.error.kind}: ${result.error.message}` });
        }
      }
      return result;
    });
    return outcome === busy ? { ...result, status: 'busy' } : outcome;
  }

  // ---------- Upload ----------

  private ownOperations(deviceId: string): Promise<OutboxEntry[]> {
    return this.db.outbox
      .where('[workspaceId+deviceSeq]')
      .between([this.workspaceId, 0], [this.workspaceId, Infinity])
      .filter((entry) => entry.deviceId === deviceId)
      .toArray();
  }

  private async upload(deviceId: string): Promise<number> {
    const db = this.db;
    // 1. Paketpfade vergeben und speichern, bevor etwas hochgeladen wird: Ein Wiederholungsversuch
    //    nach Abbruch nutzt denselben Pfad und denselben Inhalt (idempotent).
    const pending = await db.transaction('rw', db.outbox, async () => {
      const entries = (await this.ownOperations(deviceId)).filter(
        (entry) => entry.status === 'pending',
      );
      const unassigned = entries.filter((entry) => !entry.packPath);
      for (let start = 0; start < unassigned.length; start += this.packSize) {
        const chunk = unassigned.slice(start, start + this.packSize);
        const first = chunk[0];
        const last = chunk.at(-1);
        if (!first || !last) continue;
        const path = packPath(this.workspaceId, deviceId, first.deviceSeq, last.deviceSeq);
        for (const entry of chunk) entry.packPath = path;
        await db.outbox.bulkPut(chunk);
      }
      return entries;
    });

    // 2. Pakete hochladen; "existiert bereits" mit gleichem Inhalt gilt als Erfolg.
    const packs = new Map<string, OutboxEntry[]>();
    for (const entry of pending) {
      const path = entry.packPath ?? '';
      packs.set(path, [...(packs.get(path) ?? []), entry]);
    }
    let uploaded = 0;
    const sortedPacks = [...packs].sort(([a], [b]) => a.localeCompare(b));
    for (const [index, [path, entries]] of sortedPacks.entries()) {
      this.onProgress({ step: 'upload', done: index, total: sortedPacks.length });
      const content = serializePack(entries.map(toOperation));
      const created = await this.retry(() => this.provider.createIfAbsent(path, content));
      if (created === 'exists') {
        const remote = await this.retry(() => this.provider.read(path));
        if (remote?.content !== content) {
          throw new SyncError('pack-mismatch', `Paket mit anderem Inhalt vorhanden: ${path}`);
        }
      }
      // 3. Erst nach bestätigtem Upload quittieren.
      await db.transaction('rw', db.outbox, async () => {
        for (const entry of entries)
          await db.outbox.update(entry.operationId, { status: 'uploaded' });
      });
      uploaded += entries.length;
    }
    return uploaded;
  }

  // ---------- Download ----------

  private async download(deviceId: string, quarantined: string[]): Promise<Operation[]> {
    const db = this.db;
    const cursors = { ...(await this.loadState()).cursors };
    // Eigene Pakete nur laden, wenn sie lokal fehlen (z. B. nach lokalem Löschen und erneutem
    // Beitritt); sonst liegen die Änderungen schon in der Outbox.
    const ownSeqs = (await this.ownOperations(deviceId)).map((entry) => entry.deviceSeq);
    cursors[deviceId] = Math.max(cursors[deviceId] ?? 0, ...ownSeqs);
    // Nur unter der aktuellen Version abgewiesene Dateien überspringen; ältere erneut prüfen.
    const known = new Set(
      (await db.quarantine.where('workspaceId').equals(this.workspaceId).toArray())
        .filter((entry) => entry.dbVersion === currentDatabaseVersion)
        .map((entry) => entry.path),
    );
    this.onProgress({ step: 'list' });
    const paths = await this.retry(() => this.provider.list(operationsPrefix(this.workspaceId)));
    const candidates: { path: string; deviceId: string; from: number; to: number }[] = [];
    for (const path of paths) {
      if (known.has(path)) continue;
      const parsed = parsePackPath(path);
      if (!parsed) {
        await this.quarantine(path, 'Ungültiger Dateiname', quarantined);
        continue;
      }
      if (parsed.to <= (cursors[parsed.deviceId] ?? 0)) continue;
      candidates.push({ path, ...parsed });
    }
    candidates.sort((a, b) => a.deviceId.localeCompare(b.deviceId) || a.from - b.from);

    const operations: Operation[] = [];
    for (const [index, candidate] of candidates.entries()) {
      this.onProgress({ step: 'download', done: index, total: candidates.length });
      const file = await this.retry(() => this.provider.read(candidate.path));
      if (!file) continue;
      try {
        const pack = packSchema.parse(JSON.parse(file.content));
        if (
          pack.workspaceId !== this.workspaceId ||
          pack.deviceId !== candidate.deviceId ||
          pack.fromSeq !== candidate.from ||
          pack.toSeq !== candidate.to
        ) {
          throw new Error('Inhalt passt nicht zum Dateinamen');
        }
        const cursor = cursors[candidate.deviceId] ?? 0;
        const normalized = pack.operations.map((op) => normalizeOperation(op, this.registry));
        operations.push(...normalized.filter((op) => op.deviceSeq > cursor));
      } catch (error) {
        const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        await this.quarantine(candidate.path, reason.slice(0, 500), quarantined);
      }
    }
    return operations;
  }

  // ---------- Anwenden ----------

  private async apply(
    operations: Operation[],
  ): Promise<{ applied: number; deferred: number; conflicts: Conflict[] }> {
    const db = this.db;
    if (operations.length === 0) return { applied: 0, deferred: 0, conflicts: [] };
    const now = this.now();
    // Deterministische Reihenfolge: nach HLC, bei Gleichstand nach ID.
    let remaining = [...operations].sort(
      (a, b) => a.hlc.localeCompare(b.hlc) || a.operationId.localeCompare(b.operationId),
    );
    const seen = new Set<string>();
    const conflicts: Conflict[] = [];
    let applied = 0;
    let progress = true;
    // In kleinen Transaktionen anwenden: dazwischen kommen Nutzereingaben sofort zum Zug.
    // Unterbrechungen sind unkritisch, weil jede Operation über appliedOps idempotent ist.
    while (progress && remaining.length > 0) {
      progress = false;
      const next: Operation[] = [];
      for (let start = 0; start < remaining.length; start += this.applyChunkSize) {
        this.onProgress({ step: 'apply', done: applied, total: operations.length });
        const chunk = remaining.slice(start, start + this.applyChunkSize);
        await db.transaction('rw', allTables(db), async () => {
          for (const op of chunk) {
            if (seen.has(op.operationId)) continue; // doppelt im Download (überlappende Pakete)
            if (await db.appliedOps.get(op.operationId)) {
              seen.add(op.operationId);
              continue;
            }
            const outcome = await applyOperation(db, this.registry, op, now);
            if (outcome.outcome === 'deferred') {
              next.push(op);
              continue;
            }
            seen.add(op.operationId);
            await db.appliedOps.put({
              operationId: op.operationId,
              workspaceId: op.workspaceId,
              deviceId: op.deviceId,
              deviceSeq: op.deviceSeq,
              hlc: op.hlc,
              appliedAt: now,
            });
            if (outcome.conflicts.length > 0) await db.conflicts.bulkPut(outcome.conflicts);
            conflicts.push(...outcome.conflicts);
            applied += 1;
            progress = true;
          }
        });
      }
      remaining = next;
    }

    await db.transaction('rw', allTables(db), async () => {
      // Cursor: höchste lückenlos angewandte Sequenz je Gerät.
      const state = await this.loadState();
      for (const deviceId of new Set(operations.map((op) => op.deviceId))) {
        let cursor = state.cursors[deviceId] ?? 0;
        while (
          (await db.appliedOps
            .where('[deviceId+deviceSeq]')
            .equals([deviceId, cursor + 1])
            .filter((row) => row.workspaceId === this.workspaceId)
            .count()) > 0
        ) {
          cursor += 1;
        }
        state.cursors[deviceId] = cursor;
      }
      await db.syncState.put(state);

      // Lokale Uhr nach empfangenen Zeitstempeln nachführen (HLC).
      const latest = operations.reduce((max, op) => (op.hlc > max ? op.hlc : max), '');
      const device = await db.meta.get('device');
      if (device && latest) {
        const { wallMs, counter } = parseHlc(latest);
        await db.meta.put({ ...device, hlc: receiveHlc(device.hlc, { wallMs, counter }, now) });
      }
    });
    return { applied, deferred: remaining.length, conflicts };
  }

  // ---------- Snapshot (P13) ----------

  /**
   * Schreibt den vollständigen Zustand mit Sequenzvektor. Nur in einem "ruhigen" Zustand:
   * keine ausstehenden eigenen Operationen und keine angewandten Operationen hinter einer Lücke.
   */
  async writeSnapshot(): Promise<SnapshotOutcome> {
    const outcome = await this.lock.run(this.lockName, async () => {
      const db = this.db;
      const deviceId = await this.ensureDevice();
      const snapshot = await db.transaction('r', allTables(db), async () => {
        const own = await this.ownOperations(deviceId);
        if (own.some((entry) => entry.status === 'pending')) return 'pending-outbox' as const;
        const state = await this.loadState();
        const appliedOps = await db.appliedOps
          .where('workspaceId')
          .equals(this.workspaceId)
          .toArray();
        if (appliedOps.some((op) => op.deviceSeq > (state.cursors[op.deviceId] ?? 0))) {
          return 'unsettled' as const;
        }
        const vector: Record<string, number> = { ...state.cursors };
        vector[deviceId] = Math.max(vector[deviceId] ?? 0, ...own.map((entry) => entry.deviceSeq));
        const entities: Snapshot['entities'] = {};
        for (const definition of Object.values(this.registry)) {
          entities[definition.type] = await db
            .table<Record<string, unknown>>(definition.table)
            .filter((row) => row[definition.workspaceField] === this.workspaceId)
            .toArray();
        }
        const value: Snapshot = {
          format: 'seedly-snapshot',
          formatVersion: 1,
          schemaVersion: payloadSchemaVersion,
          workspaceId: this.workspaceId,
          deviceId,
          createdAt: this.now(),
          vector,
          entities,
          versions: await db.versions.where('workspaceId').equals(this.workspaceId).toArray(),
        };
        return snapshotSchema.parse(value);
      });
      if (typeof snapshot === 'string') return snapshot;

      const path = snapshotPath(this.workspaceId);
      const content = JSON.stringify(snapshot);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const existing = await this.retry(() => this.provider.read(path));
        try {
          await this.retry(() => this.provider.write(path, content, existing?.rev ?? null));
          await this.updateState({ lastSnapshotAt: snapshot.createdAt });
          return 'written' as const;
        } catch (error) {
          if (!(error instanceof ProviderError && error.kind === 'conflict')) throw error;
        }
      }
      return 'conflict' as const;
    });
    return outcome === busy ? 'busy' : outcome;
  }

  /**
   * Beitritt: Snapshot laden, danach holt `sync()` nur die Operationen nach dem Vektor. Nur wenn
   * der Arbeitsbereich lokal noch fehlt; die Verknüpfung muss schon bestehen.
   */
  async bootstrapFromSnapshot(): Promise<'loaded' | 'none' | 'not-empty' | 'invalid'> {
    const db = this.db;
    await this.loadState();
    if (await db.workspaces.get(this.workspaceId)) return 'not-empty';
    const path = snapshotPath(this.workspaceId);
    const file = await this.retry(() => this.provider.read(path));
    if (!file) return 'none';
    let snapshot: Snapshot;
    try {
      snapshot = parseSnapshot(file.content, this.workspaceId, this.registry);
    } catch (error) {
      await this.quarantine(path, error instanceof Error ? error.message : String(error), []);
      return 'invalid';
    }
    await db.transaction('rw', allTables(db), async () => {
      for (const [type, rows] of Object.entries(snapshot.entities)) {
        const definition = this.registry[type];
        if (definition && rows.length > 0) await db.table(definition.table).bulkPut(rows);
      }
      await db.versions.bulkPut(snapshot.versions);
      await db.syncState.put({ ...(await this.loadState()), cursors: { ...snapshot.vector } });
    });
    return 'loaded';
  }

  // ---------- Hilfen ----------

  /** Wiederholung mit exponentiellem Backoff und Jitter; Retry-After des Servers hat Vorrang. */
  private async retry<T>(task: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await task();
      } catch (error) {
        if (!isRetryable(error) || attempt >= this.maxAttempts) throw error;
        const backoff = Math.min(this.maxDelayMs, this.baseDelayMs * 2 ** (attempt - 1));
        const delay =
          error.retryAfterSeconds !== null
            ? error.retryAfterSeconds * 1000
            : Math.round(backoff / 2 + (this.random() * backoff) / 2);
        this.onProgress({ step: 'wait', delayMs: delay, reason: error.kind });
        await this.sleep(delay);
      }
    }
  }

  private async ensureDevice(): Promise<string> {
    const db = this.db;
    return db.transaction('rw', db.meta, async () => {
      const existing = await db.meta.get('device');
      if (existing) return existing.deviceId;
      const device = newDevice(this.now());
      await db.meta.put(device);
      return device.deviceId;
    });
  }

  /** Sync-Zustand; fehlt er, ist der Arbeitsbereich nicht verknüpft. */
  private async loadState(): Promise<SyncState> {
    const state = await this.db.syncState.get(this.workspaceId);
    if (!state)
      throw new SyncError('not-linked', `Arbeitsbereich ${this.workspaceId} nicht verknüpft`);
    return state;
  }

  private async updateState(changes: Partial<Omit<SyncState, 'workspaceId'>>): Promise<void> {
    const db = this.db;
    await db.transaction('rw', db.syncState, async () => {
      const state = await db.syncState.get(this.workspaceId);
      // Während des Laufs getrennt: nichts wieder anlegen.
      if (state) await db.syncState.put({ ...state, ...changes });
    });
  }

  private async quarantine(path: string, reason: string, collected: string[]): Promise<void> {
    collected.push(path);
    await this.db.quarantine.put({
      id: path,
      workspaceId: this.workspaceId,
      path,
      reason,
      detectedAt: this.now(),
      dbVersion: currentDatabaseVersion,
    });
  }
}

export class SyncError extends Error {
  readonly kind: SyncErrorKind;
  constructor(kind: SyncErrorKind, message: string) {
    super(message);
    this.name = 'SyncError';
    this.kind = kind;
  }
}

function toOperation(entry: OutboxEntry): Operation {
  return operationSchema.parse(entry);
}

export function describeSyncError(error: unknown): { kind: SyncErrorKind; message: string } {
  if (error instanceof ProviderError || error instanceof SyncError) {
    return { kind: error.kind, message: error.message };
  }
  return { kind: 'unknown', message: error instanceof Error ? error.message : String(error) };
}

function emptyResult(): SyncResult {
  return {
    status: 'ok',
    error: null,
    uploadedOperations: 0,
    downloadedOperations: 0,
    appliedOperations: 0,
    deferredOperations: 0,
    conflicts: [],
    quarantined: [],
  };
}
