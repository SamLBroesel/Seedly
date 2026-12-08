import {
  allTables,
  currentDatabaseVersion,
  type Conflict,
  type SeedlyDatabase,
  type SyncState,
} from '../data/db';
import { entityDefinitions, type EntityRegistry } from '../data/entities';
import { sha256Hex } from '../data/hash';
import { parseHlc, receiveHlc } from '../data/hlc';
import {
  operationSchema,
  payloadSchemaVersion,
  type Operation,
  type OutboxEntry,
} from '../data/model';
import { newDevice } from '../data/repository';
import type { Transfer } from '../photos/model';
import { applyOperation, normalizeOperation } from './apply';
import {
  attachmentPath,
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
import { ProviderError, UploadOffsetError, isRetryable, type SyncProvider } from './provider';

// Sync-Engine je Arbeitsbereich (aus Phase 0, P07–P10, P13, P15 bestanden). Abweichungen vom
// Prototyp: nur verknüpfte Arbeitsbereiche (Zeile in `syncState`), Entitäten über die
// Registrierung, eigene Pakete werden nach einem lokalen Löschen wieder geladen. Fotoinhalte
// (0.2, P12) überträgt `transferAttachments()` getrennt nach dem Abgleich der Metadaten.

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
  /** Teilgröße beim Hochladen von Fotos (Standard 256 KiB): kleiner Verlust bei Abbruch. */
  uploadChunkSize?: number;
  /** Fortschritt für Anzeige und Diagnose (welcher Schritt dauert). */
  onProgress?: (progress: SyncProgress) => void;
}

export type SyncProgress =
  | { step: 'upload' | 'download' | 'apply'; done: number; total: number }
  | { step: 'list' }
  | AttachmentProgress
  | { step: 'wait'; delayMs: number; reason: string };

/** Fotos: Bytes des aktuellen Inhalts, Nummer (ab 0) und Anzahl der Inhalte. */
export interface AttachmentProgress {
  step: 'attachment-upload' | 'attachment-download';
  done: number;
  total: number;
  index: number;
  count: number;
}

export interface TransferResult {
  status: 'ok' | 'busy' | 'error';
  error: { kind: SyncErrorKind; message: string } | null;
  uploaded: number;
  downloaded: number;
  /** In der Cloud noch nicht vorhanden (Upload des anderen Geräts steht aus). */
  waiting: number;
  /** Heruntergeladen, aber Hash oder Größe falsch: nicht übernommen, in Quarantäne. */
  rejected: string[];
}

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
  private readonly uploadChunkSize: number;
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
    this.uploadChunkSize = options.uploadChunkSize ?? 256 * 1024;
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

  private async ownOperations(deviceId: string): Promise<OutboxEntry[]> {
    // Bereich per getAll laden und in JavaScript filtern: Dexie-`filter()` liefe über einen
    // Cursor, Eintrag für Eintrag (gemessen 0.2 Schritt 4: bei ~6 000 Einträgen um ein Vielfaches
    // langsamer).
    const entries = await this.db.outbox
      .where('[workspaceId+deviceSeq]')
      .between([this.workspaceId, 0], [this.workspaceId, Infinity])
      .toArray();
    return entries.filter((entry) => entry.deviceId === deviceId);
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

  // ---------- Fotoinhalte (P12) ----------

  /**
   * Überträgt Fotoinhalte: eigene hochladen (wiederaufnehmbar), fehlende herunterladen und per
   * SHA-256 und Größe prüfen. Läuft nach `sync()`, damit die Metadaten bereits angekommen sind.
   */
  async transferAttachments(): Promise<TransferResult> {
    const result: TransferResult = {
      status: 'ok',
      error: null,
      uploaded: 0,
      downloaded: 0,
      waiting: 0,
      rejected: [],
    };
    const outcome = await this.lock.run(this.lockName, async () => {
      try {
        await this.loadState();
        await this.uploadAttachments(result);
        await this.downloadAttachments(result);
      } catch (error) {
        result.status = 'error';
        result.error = describeSyncError(error);
      }
      return result;
    });
    return outcome === busy ? { ...result, status: 'busy' } : outcome;
  }

  private async liveAttachments() {
    return (
      await this.db.attachments.where('workspaceId').equals(this.workspaceId).toArray()
    ).filter((attachment) => attachment.deletedAt === null);
  }

  private async uploadAttachments(result: TransferResult): Promise<void> {
    const db = this.db;
    const wanted = new Set((await this.liveAttachments()).map((attachment) => attachment.sha256));
    const open = (
      await db.transfers.where('workspaceId').equals(this.workspaceId).toArray()
    ).filter(
      (transfer) =>
        (transfer.status === 'pending' || transfer.status === 'uploading') &&
        wanted.has(transfer.sha256),
    );
    for (const [index, transfer] of open.entries()) {
      const blob = await db.blobs.get(transfer.sha256);
      if (!blob) continue;
      const path = attachmentPath(this.workspaceId, transfer.sha256);
      const size = blob.data.byteLength;
      const progress = (done: number) =>
        this.onProgress({
          step: 'attachment-upload',
          done,
          total: size,
          index,
          count: open.length,
        });
      let sessionId = transfer.sessionId;
      let offset = transfer.offset;
      const save = (changes: Partial<Transfer>) =>
        db.transfers.update([transfer.workspaceId, transfer.sha256], {
          ...changes,
          updatedAt: this.now(),
        });
      let restarts = 0;
      let corrections = 0;
      for (;;) {
        try {
          if (!sessionId) {
            sessionId = await this.retry(() => this.provider.startUpload());
            offset = 0;
            await save({ status: 'uploading', sessionId, offset, lastError: null });
          }
          const session = sessionId;
          while (offset < size) {
            progress(offset);
            const chunk = blob.data.slice(offset, offset + this.uploadChunkSize);
            const at = offset;
            await this.retry(() => this.provider.appendUpload(session, at, chunk));
            offset += chunk.byteLength;
            // Bestätigten Versatz sofort sichern: nach Abbruch geht es hier weiter.
            await save({ offset });
          }
          const at = offset;
          await this.retry(() => this.provider.finishUpload(session, at, path));
          await save({ status: 'done', sessionId: null, offset: size, lastError: null });
          progress(size);
          result.uploaded += 1;
          break;
        } catch (error) {
          if (
            error instanceof UploadOffsetError &&
            error.correctOffset <= size &&
            corrections < maxOffsetCorrections
          ) {
            // Teil kam an, Antwort ging verloren: an der bestätigten Stelle weitermachen.
            corrections += 1;
            offset = error.correctOffset;
            await save({ offset });
            continue;
          }
          if (error instanceof ProviderError && error.kind === 'not-found' && restarts < 2) {
            // Sitzung abgelaufen oder unbekannt: neu beginnen.
            restarts += 1;
            sessionId = null;
            offset = 0;
            await save({ status: 'pending', sessionId: null, offset: 0 });
            continue;
          }
          await save({ lastError: describeSyncError(error).kind });
          throw error;
        }
      }
    }
  }

  private async downloadAttachments(result: TransferResult): Promise<void> {
    const db = this.db;
    const bySha = new Map<string, { size: number; mimeType: string }>();
    for (const attachment of await this.liveAttachments()) {
      if (!(await db.blobs.get(attachment.sha256))) bySha.set(attachment.sha256, attachment);
    }
    const missing = [...bySha.entries()];
    for (const [index, [sha256, attachment]] of missing.entries()) {
      this.onProgress({
        step: 'attachment-download',
        done: 0,
        total: attachment.size,
        index,
        count: missing.length,
      });
      const path = attachmentPath(this.workspaceId, sha256);
      const data = await this.retry(() => this.provider.readBinary(path));
      const now = this.now();
      if (!data) {
        // Noch nicht hochgeladen (anderes Gerät offline): beim nächsten Abgleich erneut.
        await db.transfers.put({
          sha256,
          workspaceId: this.workspaceId,
          status: 'missing',
          sessionId: null,
          offset: 0,
          size: attachment.size,
          lastError: null,
          updatedAt: now,
        });
        result.waiting += 1;
        continue;
      }
      const actual = await sha256Hex(data);
      if (actual !== sha256 || data.byteLength !== attachment.size) {
        // Nie einen falschen Inhalt speichern; die Datei wird gemeldet, nicht übernommen.
        await this.quarantine(path, `Hash oder Größe stimmt nicht (${actual.slice(0, 12)}…)`, []);
        result.rejected.push(path);
        continue;
      }
      await db.transaction('rw', db.blobs, db.transfers, async () => {
        await db.blobs.put({
          sha256,
          mimeType: attachment.mimeType,
          size: data.byteLength,
          data,
          storedAt: now,
        });
        await db.transfers.put({
          sha256,
          workspaceId: this.workspaceId,
          status: 'done',
          sessionId: null,
          offset: data.byteLength,
          size: data.byteLength,
          lastError: null,
          updatedAt: now,
        });
      });
      this.onProgress({
        step: 'attachment-download',
        done: attachment.size,
        total: attachment.size,
        index,
        count: missing.length,
      });
      result.downloaded += 1;
    }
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

/** Schutz vor endlosem Hin und Her bei widersprüchlichen Versatzangaben des Providers. */
const maxOffsetCorrections = 20;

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
