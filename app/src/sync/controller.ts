import { liveQuery } from 'dexie';
import type { SyncState } from '../data/db';
import type { EntityRegistry } from '../data/entities';
import type { Repository } from '../data/repository';
import {
  SyncEngine,
  describeSyncError,
  type AttachmentProgress,
  type SnapshotOutcome,
  type SyncEngineOptions,
  type SyncErrorKind,
  type SyncProgress,
  type SyncResult,
  type TransferResult,
} from './engine';
import { FaultyProvider, type Fault } from './faults';
import { parseSnapshot, snapshotPath, workspacesFolder } from './format';
import type { SyncProvider } from './provider';

// Steuerung des Abgleichs (Schritt 5). Jeder Arbeitsbereich wird einzeln verknüpft (Entscheidung
// Auftraggeber 2026-12-08); alle verknüpften des verbundenen Kontos werden abgeglichen.
// Beitrittsregel beim ersten Verbinden (Entscheidung 2026-12-07, „Erstes Gerät legt an“):
// - keine Arbeitsbereiche in der Cloud → der aktive wird abgelegt,
// - der aktive liegt schon in der Cloud → fortsetzen,
// - genau einer → diesem beitreten (Snapshot, dann Operationen); der lokale bleibt getrennt,
// - mehrere → der Nutzer wählt. Kein automatisches Zusammenführen.
// Nach einem erfolgreichen Abgleich der Metadaten werden je Arbeitsbereich die Fotoinhalte
// übertragen (0.2, P12); deren Fehler erscheinen wie Abgleichfehler unter `issue`.

export interface RemoteWorkspace {
  id: string;
  /** Name aus dem Snapshot; null, wenn noch keiner geschrieben wurde. */
  name: string | null;
}

export type SyncPhase =
  /** Kein App-Key im Build: Abgleich nicht verfügbar, lokale Arbeit unberührt. */
  | 'unavailable'
  /** Kein Konto verbunden: keine Netzaufrufe. */
  | 'disconnected'
  | 'connected';

/** Ursache, die der Nutzer sehen und verstehen soll (Texte in i18n `sync.issue.*`). */
export type SyncIssueKind = SyncErrorKind | 'offline' | 'remote-missing' | 'session';

export interface SyncIssue {
  kind: SyncIssueKind;
  /** Technische Einzelheit für die Diagnose; nie mit Tokens. */
  detail: string;
  workspaceId: string | null;
}

export interface SyncRun {
  at: number;
  durationMs: number;
  status: 'ok' | 'error' | 'busy';
  workspaces: number;
  uploaded: number;
  downloaded: number;
  applied: number;
  conflicts: number;
  quarantined: number;
  /** Fotoinhalte hochgeladen. */
  attachmentsUploaded: number;
  /** Fotoinhalte heruntergeladen und per SHA-256 geprüft. */
  attachmentsDownloaded: number;
  /** Fotos, deren Inhalt in der Cloud noch fehlt (anderes Gerät hat noch nicht hochgeladen). */
  attachmentsWaiting: number;
  /** Fotoinhalte mit falschem Hash oder falscher Größe: abgewiesen, in Quarantäne. */
  attachmentsRejected: number;
}

/** Fortschritt des Abgleichs ohne Fotoübertragung (die steht in `transferProgress`). */
export type MetadataProgress = Exclude<SyncProgress, AttachmentProgress>;

export interface SyncControllerState {
  phase: SyncPhase;
  account: string | null;
  /** Arbeitsbereiche in der Cloud (letzte Abfrage); null = noch nicht abgefragt. */
  remote: RemoteWorkspace[] | null;
  /** Erstes Verbinden mit mehreren Arbeitsbereichen in der Cloud: Nutzer wählt. */
  needsChoice: boolean;
  /** Ergebnis der Beitrittsregel beim ersten Verbinden (für die Anzeige). */
  linkOutcome: { kind: 'created' | 'joined' | 'resumed'; workspaceId: string } | null;
  running: boolean;
  progress: (MetadataProgress & { workspaceId: string }) | { step: 'snapshot' | 'link' } | null;
  /** Fotoübertragung läuft (Bytes des aktuellen Inhalts, Nummer und Anzahl); sonst null. */
  transferProgress: (AttachmentProgress & { workspaceId: string }) | null;
  lastRun: SyncRun | null;
  issue: SyncIssue | null;
  /** Verknüpft, aber der Ordner in der Cloud fehlt: Abgleich angehalten, lokale Daten bleiben. */
  remoteMissing: string[];
  /** Letzter Versuch fand die Sperre belegt: ein anderes Seedly-Fenster gleicht ab. */
  otherWindow: boolean;
  lastSnapshot: { workspaceId: string; at: number; outcome: SnapshotOutcome | 'error' } | null;
}

export interface SyncControllerOptions {
  repository: Repository;
  /** Aktiver Arbeitsbereich dieses Geräts (Beitrittsregel) und Auswahl nach dem Beitritt. */
  activeWorkspace: { get(): string | null; select(id: string): void };
  /** Name für einen ersten Arbeitsbereich, falls beim Verbinden noch keiner existiert. */
  defaultWorkspaceName?: () => string;
  available?: boolean;
  registry?: EntityRegistry;
  now?: () => number;
  isOnline?: () => boolean;
  /**
   * Nur das sichtbare Fenster gleicht ab. Android friert Fenster im Hintergrund ein; ein
   * eingefrorener Abgleich hielte Sperre und Datenbank fest und blockierte das sichtbare Fenster.
   */
  isVisible?: () => boolean;
  engine?: Partial<Omit<SyncEngineOptions, 'db' | 'provider' | 'workspaceId' | 'registry'>>;
  /** Automatischer Snapshot höchstens in diesem Abstand (Standard 10 min). */
  snapshotIntervalMs?: number;
}

export class SyncController {
  private state: SyncControllerState;
  private readonly listeners = new Set<() => void>();
  private provider: FaultyProvider | null = null;
  private running: Promise<SyncRun | null> | null = null;
  private again = false;
  private suspended = false;
  private readonly repository: Repository;
  private readonly now: () => number;
  private readonly isOnline: () => boolean;
  private readonly isVisible: () => boolean;
  private readonly snapshotIntervalMs: number;

  constructor(private readonly options: SyncControllerOptions) {
    this.repository = options.repository;
    this.now = options.now ?? Date.now;
    this.isOnline = options.isOnline ?? (() => navigator.onLine);
    this.isVisible =
      options.isVisible ??
      (() => typeof document === 'undefined' || document.visibilityState === 'visible');
    this.snapshotIntervalMs = options.snapshotIntervalMs ?? 10 * 60_000;
    this.state = {
      phase: options.available === false ? 'unavailable' : 'disconnected',
      account: null,
      remote: null,
      needsChoice: false,
      linkOutcome: null,
      running: false,
      progress: null,
      transferProgress: null,
      lastRun: null,
      issue: null,
      remoteMissing: [],
      otherWindow: false,
      lastSnapshot: null,
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): SyncControllerState => this.state;

  // ---------- Fehlersimulation (nur über die Diagnose) ----------

  injectFault(fault: Fault): void {
    this.provider?.faults.inject(fault);
    this.update({});
  }

  clearFaults(): void {
    this.provider?.faults.clear();
    this.update({});
  }

  get pendingFaults(): number {
    return this.provider?.faults.size ?? 0;
  }

  // ---------- Verbindung und Verknüpfung ----------

  /** Verknüpfungen des verbundenen Kontos (Zeilen in `syncState`). */
  async links(): Promise<SyncState[]> {
    const account = this.state.account;
    if (!account) return [];
    return (await this.repository.db.syncState.toArray()).filter(
      (link) => link.account === account,
    );
  }

  /**
   * Konto verbunden (oder getrennt, `null`). Bestehende Verknüpfungen desselben Kontos werden
   * fortgesetzt; ohne Verknüpfung gilt die Beitrittsregel.
   */
  async setConnection(account: string | null, provider: SyncProvider | null): Promise<void> {
    if (this.state.phase === 'unavailable') return;
    if (!account || !provider) {
      this.provider = null;
      this.update({
        phase: 'disconnected',
        account: null,
        remote: null,
        needsChoice: false,
        linkOutcome: null,
        remoteMissing: [],
      });
      return;
    }
    this.provider = new FaultyProvider(provider);
    this.update({ phase: 'connected', account, issue: null, remoteMissing: [] });
    if ((await this.links()).length > 0) {
      await this.syncNow();
      return;
    }
    await this.applyJoinRule();
  }

  /** Beitrittsregel (siehe Dateikopf); nur beim ersten Verbinden ohne Verknüpfung. */
  private async applyJoinRule(): Promise<void> {
    if (!this.isOnline()) {
      this.update({ issue: { kind: 'offline', detail: '', workspaceId: null } });
      return;
    }
    const remote = await this.refreshRemote();
    if (!remote) return;
    // Beim allerersten Start kann das Verbinden dem Anlegen des ersten Arbeitsbereichs
    // zuvorkommen; ensureWorkspace ist idempotent (eine Transaktion, auch über Fenster).
    if (remote.length === 0 && this.options.defaultWorkspaceName) {
      await this.repository.ensureWorkspace(this.options.defaultWorkspaceName());
    }
    const active = await this.activeWorkspaceId();
    if (active && (remote.length === 0 || remote.some((entry) => entry.id === active))) {
      await this.linkWorkspace(active, remote.length === 0 ? 'created' : 'resumed');
      return;
    }
    const [only] = remote;
    if (remote.length === 1 && only) {
      await this.join(only.id);
      return;
    }
    // Ohne lokalen Arbeitsbereich und leere Cloud: nichts zu tun, bis einer angelegt ist.
    if (remote.length > 1) this.update({ needsChoice: true });
  }

  /** Arbeitsbereiche in der Cloud mit Namen (aus den Snapshots). Null bei Fehler (siehe `issue`). */
  async refreshRemote(): Promise<RemoteWorkspace[] | null> {
    const provider = this.provider;
    if (!provider) return null;
    try {
      const ids = (await provider.listChildren(workspacesFolder)).filter(isWorkspaceId);
      const remote = await Promise.all(ids.map((id) => this.describeRemote(provider, id)));
      this.update({ remote });
      return remote;
    } catch (error) {
      this.reportError(error, null);
      return null;
    }
  }

  /** Lokalen Arbeitsbereich in der Cloud ablegen (oder fortsetzen, wenn er dort schon liegt). */
  async linkWorkspace(
    workspaceId: string,
    outcome: 'created' | 'joined' | 'resumed' | null = null,
  ): Promise<void> {
    const account = this.state.account;
    if (!account || !(await this.repository.db.workspaces.get(workspaceId))) return;
    await this.writeLink(workspaceId, account);
    this.update({
      needsChoice: false,
      ...(outcome ? { linkOutcome: { kind: outcome, workspaceId } } : {}),
    });
    await this.syncNow();
  }

  /**
   * Einem Arbeitsbereich aus der Cloud beitreten: Snapshot, dann Operationen. Ein bisheriger
   * lokaler Arbeitsbereich bleibt getrennt erhalten. Danach wird der beigetretene aktiv.
   */
  async join(workspaceId: string): Promise<void> {
    const account = this.state.account;
    const provider = this.provider;
    if (!account || !provider) return;
    if (await this.repository.db.workspaces.get(workspaceId)) {
      await this.linkWorkspace(workspaceId, 'resumed');
      return;
    }
    this.update({ needsChoice: false, issue: null, progress: { step: 'link' } });
    await this.writeLink(workspaceId, account);
    try {
      await this.createEngine(provider, workspaceId).bootstrapFromSnapshot();
    } catch (error) {
      await this.repository.db.syncState.delete(workspaceId);
      this.update({ progress: null });
      this.reportError(error, workspaceId);
      return;
    }
    this.update({ linkOutcome: { kind: 'joined', workspaceId }, progress: null });
    await this.syncNow();
    if (await this.repository.db.workspaces.get(workspaceId)) {
      this.options.activeWorkspace.select(workspaceId);
    }
  }

  /**
   * Verknüpfung lösen: Der Arbeitsbereich bleibt lokal vollständig erhalten (auch nicht
   * übertragene Änderungen) und wird nicht mehr abgeglichen. In der Cloud wird nichts gelöscht.
   */
  async unlink(workspaceId: string): Promise<void> {
    await this.repository.db.syncState.delete(workspaceId);
    this.update({
      remoteMissing: this.state.remoteMissing.filter((id) => id !== workspaceId),
      issue: this.state.issue?.workspaceId === workspaceId ? null : this.state.issue,
    });
  }

  // ---------- Abgleich ----------

  /**
   * Abgleich anhalten und auf einen laufenden warten (z. B. vor dem Wiederherstellen einer
   * Sicherung in Schritt 6). Danach lädt die Seite neu; ein Fortsetzen ist nicht vorgesehen.
   */
  async suspend(): Promise<void> {
    this.suspended = true;
    await this.running?.catch(() => undefined);
  }

  /**
   * Ein Abgleich aller verknüpften Arbeitsbereiche. Läuft bereits einer, wird genau ein weiterer
   * nachgeholt. Offline, unsichtbar oder ohne Verbindung: nichts tun (die Outbox bleibt).
   */
  async syncNow(): Promise<SyncRun | null> {
    if (this.suspended) return null;
    if (this.running) {
      this.again = true;
      return this.running;
    }
    const provider = this.provider;
    if (!provider || !this.isOnline() || !this.isVisible()) return null;
    this.update({ running: true, progress: null, transferProgress: null });
    this.running = (async () => {
      let run: SyncRun;
      do {
        this.again = false;
        run = await this.runOnce(provider);
      } while (this.again && run.status === 'ok');
      return run;
    })();
    try {
      const run = await this.running;
      if (run) {
        this.update({
          otherWindow: run.status === 'busy',
          // Sperre belegt: letztes echtes Ergebnis stehen lassen.
          lastRun: run.status === 'busy' ? this.state.lastRun : run,
        });
      }
      return run;
    } finally {
      this.running = null;
      this.update({ running: false, progress: null, transferProgress: null });
    }
  }

  private async runOnce(provider: FaultyProvider): Promise<SyncRun> {
    const startedAt = this.now();
    const run: SyncRun = {
      at: startedAt,
      durationMs: 0,
      status: 'ok',
      workspaces: 0,
      uploaded: 0,
      downloaded: 0,
      applied: 0,
      conflicts: 0,
      quarantined: 0,
      attachmentsUploaded: 0,
      attachmentsDownloaded: 0,
      attachmentsWaiting: 0,
      attachmentsRejected: 0,
    };
    const finish = (status: SyncRun['status']) => ({
      ...run,
      status,
      durationMs: this.now() - startedAt,
    });
    const links = await this.links();
    if (links.length === 0) return finish('ok');
    let remoteIds: string[];
    try {
      remoteIds = await provider.listChildren(workspacesFolder);
    } catch (error) {
      this.reportError(error, null);
      return finish('error');
    }
    this.mergeRemoteIds(remoteIds);
    const missing: string[] = [];
    let issue: SyncIssue | null = null;
    let busyCount = 0;
    for (const link of links) {
      if (!remoteIds.includes(link.workspaceId) && (await this.wasUploaded(link.workspaceId))) {
        // Ordner in der Cloud gelöscht: nicht weiter abgleichen (sonst entstünde dort ein
        // unvollständiger Stand), sondern erklären. Lokale Daten und Outbox bleiben erhalten.
        missing.push(link.workspaceId);
        issue ??= { kind: 'remote-missing', detail: '', workspaceId: link.workspaceId };
        continue;
      }
      const engine = this.createEngine(provider, link.workspaceId);
      const result = await engine.sync();
      if (result.status === 'busy') {
        busyCount += 1;
        continue;
      }
      run.workspaces += 1;
      this.count(run, result);
      if (result.error) {
        issue ??= {
          kind: result.error.kind,
          detail: result.error.message,
          workspaceId: link.workspaceId,
        };
        continue;
      }
      // Inhalte nach den Metadaten: Fotos hoch- und herunterladen (wiederaufnehmbar).
      this.update({ progress: null });
      const transfer = await engine.transferAttachments();
      this.update({ transferProgress: null });
      this.countTransfer(run, transfer);
      if (transfer.error) {
        issue ??= {
          kind: transfer.error.kind,
          detail: transfer.error.message,
          workspaceId: link.workspaceId,
        };
        continue;
      }
      this.update({ progress: { step: 'snapshot' } });
      await this.autoSnapshot(engine, link, result);
    }
    this.update({ remoteMissing: missing, issue });
    if (issue) return finish('error');
    return finish(busyCount > 0 && run.workspaces === 0 ? 'busy' : 'ok');
  }

  /** Snapshot eines verknüpften Arbeitsbereichs manuell schreiben (Diagnose). */
  async writeSnapshot(workspaceId: string): Promise<SnapshotOutcome | 'error' | null> {
    const provider = this.provider;
    if (!provider || !this.isOnline()) return null;
    try {
      const outcome = await this.createEngine(provider, workspaceId).writeSnapshot();
      this.update({ lastSnapshot: { workspaceId, at: this.now(), outcome } });
      return outcome;
    } catch (error) {
      this.update({ lastSnapshot: { workspaceId, at: this.now(), outcome: 'error' } });
      this.reportError(error, workspaceId);
      return 'error';
    }
  }

  /**
   * Browser-Auslöser (D4: unabhängig von der Seite): wieder online, Fenster sichtbar, Intervall
   * und neue lokale Änderungen (entprellt). Liefert eine Abmeldefunktion.
   */
  attach(target: Window = window, intervalMs = 60_000, debounceMs = 2_000): () => void {
    const trigger = () => void this.syncNow();
    const onVisible = () => {
      if (target.document.visibilityState === 'visible') trigger();
    };
    target.addEventListener('online', trigger);
    target.document.addEventListener('visibilitychange', onVisible);
    const interval = target.setInterval(trigger, intervalMs);
    let timer: number | undefined;
    let lastPending: number | null = null;
    const db = this.repository.db;
    const subscription = liveQuery(() =>
      db.outbox.where('status').equals('pending').count(),
    ).subscribe({
      next: (pending) => {
        const grew = lastPending !== null && pending > lastPending;
        lastPending = pending;
        if (!grew) return;
        target.clearTimeout(timer);
        timer = target.setTimeout(trigger, debounceMs);
      },
    });
    return () => {
      target.removeEventListener('online', trigger);
      target.document.removeEventListener('visibilitychange', onVisible);
      target.clearInterval(interval);
      target.clearTimeout(timer);
      subscription.unsubscribe();
    };
  }

  /** Anmeldefehler der Sitzung anzeigen (z. B. Zugriff entzogen); lokale Daten bleiben. */
  reportSessionError(code: string): void {
    this.update({ issue: { kind: 'session', detail: code, workspaceId: null } });
  }

  // ---------- intern ----------

  private createEngine(provider: SyncProvider, workspaceId: string): SyncEngine {
    return new SyncEngine({
      db: this.repository.db,
      provider,
      workspaceId,
      ...(this.options.registry ? { registry: this.options.registry } : {}),
      now: this.now,
      onProgress: (progress) =>
        isAttachmentProgress(progress)
          ? this.update({ progress: null, transferProgress: { ...progress, workspaceId } })
          : this.update({ progress: { ...progress, workspaceId } }),
      ...this.options.engine,
    });
  }

  private async writeLink(workspaceId: string, account: string): Promise<void> {
    const db = this.repository.db;
    await db.transaction('rw', db.syncState, async () => {
      const existing = await db.syncState.get(workspaceId);
      await db.syncState.put({
        workspaceId,
        account,
        linkedAt: this.now(),
        // Cursor eines früheren Abgleichs bleiben gültig (Anwenden ist idempotent).
        cursors: existing?.cursors ?? {},
        lastSyncAt: existing?.lastSyncAt ?? null,
        lastError: null,
        lastSnapshotAt: existing?.lastSnapshotAt ?? null,
      });
    });
  }

  private async activeWorkspaceId(): Promise<string | null> {
    const workspaces = await this.repository.listWorkspaces();
    const selected = this.options.activeWorkspace.get();
    return (workspaces.find((ws) => ws.id === selected) ?? workspaces[0])?.id ?? null;
  }

  private async wasUploaded(workspaceId: string): Promise<boolean> {
    const db = this.repository.db;
    // Bricht beim ersten Treffer ab, statt alle hochgeladenen Einträge zu zählen.
    const uploaded = await db.outbox
      .where('status')
      .equals('uploaded')
      .and((entry) => entry.workspaceId === workspaceId)
      .first();
    if (uploaded) return true;
    return (await db.appliedOps.where('workspaceId').equals(workspaceId).count()) > 0;
  }

  private mergeRemoteIds(ids: string[]): void {
    const known = new Map((this.state.remote ?? []).map((entry) => [entry.id, entry]));
    this.update({
      remote: ids.filter(isWorkspaceId).map((id) => known.get(id) ?? { id, name: null }),
    });
  }

  private async describeRemote(provider: SyncProvider, id: string): Promise<RemoteWorkspace> {
    try {
      const file = await provider.read(snapshotPath(id));
      if (!file) return { id, name: null };
      const snapshot = parseSnapshot(file.content, id, this.registryForNames());
      const workspace = snapshot.entities.workspace?.[0];
      return { id, name: typeof workspace?.name === 'string' ? workspace.name : null };
    } catch {
      return { id, name: null };
    }
  }

  private registryForNames(): EntityRegistry {
    return this.options.registry ?? this.repository.entities;
  }

  private count(run: SyncRun, result: SyncResult): void {
    run.uploaded += result.uploadedOperations;
    run.downloaded += result.downloadedOperations;
    run.applied += result.appliedOperations;
    run.conflicts += result.conflicts.length;
    run.quarantined += result.quarantined.length;
  }

  private countTransfer(run: SyncRun, transfer: TransferResult): void {
    run.attachmentsUploaded += transfer.uploaded;
    run.attachmentsDownloaded += transfer.downloaded;
    run.attachmentsWaiting += transfer.waiting;
    run.attachmentsRejected += transfer.rejected.length;
  }

  private async autoSnapshot(engine: SyncEngine, link: SyncState, result: SyncResult) {
    if (result.uploadedOperations + result.appliedOperations === 0) return;
    const last = link.lastSnapshotAt ?? 0;
    if (last > 0 && this.now() - last < this.snapshotIntervalMs) return;
    try {
      const outcome = await engine.writeSnapshot();
      this.update({ lastSnapshot: { workspaceId: engine.workspaceId, at: this.now(), outcome } });
    } catch {
      // Snapshot ist nur eine Beschleunigung; der nächste Lauf versucht es erneut.
    }
  }

  private reportError(error: unknown, workspaceId: string | null): void {
    const { kind, message } = describeSyncError(error);
    this.update({ issue: { kind, detail: message, workspaceId } });
  }

  private update(changes: Partial<SyncControllerState>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}

function isAttachmentProgress(progress: SyncProgress): progress is AttachmentProgress {
  return progress.step === 'attachment-upload' || progress.step === 'attachment-download';
}

function isWorkspaceId(name: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(name);
}
