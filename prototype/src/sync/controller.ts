import { liveQuery } from 'dexie';
import type { Workspace } from '../domain/model';
import type { Repository } from '../data/repository';
import {
  SyncEngine,
  type SyncEngineOptions,
  type SyncProgress,
  type SyncResult,
  type TransferResult,
} from './engine';
import { FaultyProvider, type Fault } from './faults';
import { snapshotPath, snapshotSchema } from './format';
import { ProviderError, type SyncProvider } from './provider';

// Steuerung des Abgleichs für die Oberfläche (Schritt 7).
// Beitrittsregel (Entscheidung 2026-12-07, „Erstes Gerät legt an“):
// - keine entfernten Arbeitsbereiche → der aktive lokale wird verknüpft und hochgeladen,
// - genau einer → diesem beitreten (Snapshot, dann Operationen); der lokale bleibt getrennt,
// - mehrere → der Nutzer wählt. Kein automatisches Zusammenführen.

const workspacesFolder = 'Workspaces/';
const activeKey = 'seedly.workspace.active';
const linkKey = 'seedly.sync.link';
const snapshotKey = 'seedly.sync.snapshotAt';

export interface RemoteWorkspace {
  id: string;
  name: string | null;
}

export type SyncPhase =
  /** Kein Cloud-Konto verbunden: keine Netzaufrufe. */
  | 'disconnected'
  /** Verbunden, aber noch kein Arbeitsbereich verknüpft. */
  | 'unlinked'
  | 'linking'
  | 'choose'
  | 'idle'
  | 'syncing';

export interface SyncControllerState {
  phase: SyncPhase;
  account: string | null;
  activeWorkspace: Workspace | null;
  linkedWorkspaceId: string | null;
  choices: RemoteWorkspace[];
  lastResult: SyncResult | null;
  /** Letzte Übertragung von Anhang-Inhalten (P12). */
  lastTransfer: TransferResult | null;
  lastSyncAt: number | null;
  lastError: string | null;
  lastSnapshot: { at: number; outcome: string } | null;
  /** Ergebnis des letzten Verknüpfens: angelegt oder beigetreten (für die Anzeige). */
  linkOutcome: 'created' | 'joined' | 'resumed' | null;
  /** Laufender Schritt (Diagnose: was dauert). */
  progress: SyncProgress | { step: 'snapshot' } | null;
  lastDurationMs: number | null;
  /** Letzter Versuch fand die Sperre belegt: ein anderes Seedly-Fenster gleicht ab. */
  otherWindow: boolean;
}

export interface SyncControllerOptions {
  repository: Repository;
  defaultWorkspaceName: string;
  storage?: Storage;
  now?: () => number;
  isOnline?: () => boolean;
  /**
   * Nur das sichtbare Fenster gleicht ab. Android friert Fenster im Hintergrund ein; ein
   * eingefrorener Abgleich hielte Sperre und Datenbank fest und blockierte das sichtbare Fenster.
   */
  isVisible?: () => boolean;
  engine?: Partial<Omit<SyncEngineOptions, 'db' | 'provider' | 'workspaceId'>>;
  /** Automatischer Snapshot höchstens in diesem Abstand (Standard 10 min). */
  snapshotIntervalMs?: number;
}

interface StoredLink {
  workspaceId: string;
  account: string;
}

export class SyncController {
  private state: SyncControllerState = {
    phase: 'disconnected',
    account: null,
    activeWorkspace: null,
    linkedWorkspaceId: null,
    choices: [],
    lastResult: null,
    lastTransfer: null,
    lastSyncAt: null,
    lastError: null,
    lastSnapshot: null,
    linkOutcome: null,
    progress: null,
    lastDurationMs: null,
    otherWindow: false,
  };
  private readonly listeners = new Set<() => void>();
  private provider: FaultyProvider | null = null;
  private engine: SyncEngine | null = null;
  private running: Promise<SyncResult | null> | null = null;
  private again = false;
  private suspended = false;
  private readonly repository: Repository;
  private readonly storage: Storage;
  private readonly now: () => number;
  private readonly isOnline: () => boolean;
  private readonly isVisible: () => boolean;
  private readonly snapshotIntervalMs: number;

  constructor(private readonly options: SyncControllerOptions) {
    this.repository = options.repository;
    this.storage = options.storage ?? localStorage;
    this.now = options.now ?? Date.now;
    this.isOnline = options.isOnline ?? (() => navigator.onLine);
    this.isVisible =
      options.isVisible ??
      (() => typeof document === 'undefined' || document.visibilityState === 'visible');
    this.snapshotIntervalMs = options.snapshotIntervalMs ?? 10 * 60_000;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): SyncControllerState => this.state;

  /** Simulierte Fehler für den Gerätetest P15; wirken auf die nächsten passenden Aufrufe. */
  injectFault(fault: Fault): void {
    this.provider?.faults.inject(fault);
  }

  get pendingFaults(): number {
    return this.provider?.faults.size ?? 0;
  }

  /** Lädt den zuletzt gewählten Arbeitsbereich (legt beim ersten Start einen an). */
  async start(): Promise<void> {
    const active = await this.repository.ensureWorkspace(
      this.options.defaultWorkspaceName,
      this.storage.getItem(activeKey),
    );
    this.storage.setItem(activeKey, active.id);
    this.update({ activeWorkspace: active });
    await this.refreshSyncInfo();
  }

  /**
   * Konto verbunden (oder getrennt, `null`). Bei gleichem Konto wird die bestehende
   * Verknüpfung fortgesetzt, sonst nach der Beitrittsregel verknüpft.
   */
  async setConnection(account: string | null, provider: SyncProvider | null): Promise<void> {
    if (!account || !provider) {
      this.provider = null;
      this.engine = null;
      this.update({ phase: 'disconnected', account: null, choices: [], linkOutcome: null });
      return;
    }
    this.provider = new FaultyProvider(provider);
    this.engine = null;
    this.update({ account });
    const link = this.readLink();
    if (link?.account === account && (await this.workspaceExists(link.workspaceId))) {
      this.useLinked(link.workspaceId);
      this.update({ phase: 'idle', linkOutcome: 'resumed' });
      if (await this.remoteMissing(link.workspaceId)) return;
      await this.syncNow();
      return;
    }
    this.update({ phase: 'unlinked' });
    await this.link();
  }

  /** Beitrittsregel anwenden (siehe Dateikopf). */
  async link(): Promise<void> {
    const provider = this.provider;
    const active = this.state.activeWorkspace;
    if (!provider || !active || !this.state.account) return;
    if (!this.isOnline()) {
      this.update({ lastError: 'offline' });
      return;
    }
    this.update({ phase: 'linking', lastError: null });
    let remoteIds: string[];
    try {
      remoteIds = await provider.listChildren(workspacesFolder);
    } catch (error) {
      this.update({ phase: 'unlinked', lastError: describe(error) });
      return;
    }
    if (remoteIds.length === 0 || remoteIds.includes(active.id)) {
      const created = remoteIds.length === 0;
      this.saveLink(active.id);
      this.update({ phase: 'idle', linkOutcome: created ? 'created' : 'resumed' });
      await this.syncNow();
      return;
    }
    if (remoteIds.length === 1 && remoteIds[0]) {
      await this.join(remoteIds[0]);
      return;
    }
    const choices = await Promise.all(remoteIds.map((id) => this.describeRemote(id)));
    this.update({ phase: 'choose', choices });
  }

  /** Einem entfernten Arbeitsbereich beitreten; der bisherige lokale bleibt getrennt erhalten. */
  async join(workspaceId: string): Promise<void> {
    if (!this.provider) return;
    this.update({ phase: 'linking', choices: [], lastError: null });
    const engine = this.createEngine(workspaceId);
    try {
      await engine.bootstrapFromSnapshot();
    } catch (error) {
      this.update({ phase: 'unlinked', lastError: describe(error) });
      return;
    }
    this.saveLink(workspaceId);
    this.update({ phase: 'idle', linkOutcome: 'joined' });
    const result = await this.syncNow();
    if (result?.status === 'ok' && (await this.workspaceExists(workspaceId))) {
      await this.switchWorkspace(workspaceId);
    }
  }

  /** Arbeitsbereich wechseln (lokale Auswahl). */
  async switchWorkspace(workspaceId: string): Promise<void> {
    const workspace = (await this.repository.listWorkspaces()).find((ws) => ws.id === workspaceId);
    if (!workspace) return;
    this.storage.setItem(activeKey, workspace.id);
    this.update({ activeWorkspace: workspace });
  }

  /** Nur lokale Arbeitsbereiche; der Aufrufer legt vorher eine Sicherung an. */
  async deleteLocalWorkspace(workspaceId: string): Promise<void> {
    if (workspaceId === this.state.linkedWorkspaceId) return;
    await this.repository.deleteLocalWorkspace(workspaceId);
    if (this.state.activeWorkspace?.id === workspaceId) {
      const next = await this.repository.ensureWorkspace(
        this.options.defaultWorkspaceName,
        this.state.linkedWorkspaceId,
      );
      await this.switchWorkspace(next.id);
    }
  }

  /**
   * Ein Abgleich des verknüpften Arbeitsbereichs. Läuft bereits einer, wird genau ein weiterer
   * nachgeholt. Offline oder ohne Verbindung: nichts tun (die Outbox bleibt erhalten).
   */
  /**
   * Abgleich anhalten und auf einen laufenden warten (z. B. vor dem Wiederherstellen einer
   * Sicherung). Danach lädt die Seite neu; ein Fortsetzen ist nicht vorgesehen.
   */
  async suspend(): Promise<void> {
    this.suspended = true;
    await this.running?.catch(() => undefined);
  }

  async syncNow(): Promise<SyncResult | null> {
    if (this.suspended) return null;
    if (this.running) {
      this.again = true;
      return this.running;
    }
    const engine = this.engine;
    if (!engine || !this.isOnline() || !this.isVisible()) return null;
    const startedAt = this.now();
    this.update({ phase: 'syncing', progress: null });
    this.running = (async () => {
      let result: SyncResult;
      do {
        this.again = false;
        result = await engine.sync();
        if (result.status === 'ok') {
          // Inhalte nach den Metadaten: Fotos hoch- und herunterladen (wiederaufnehmbar).
          const transfer = await engine.transferAttachments();
          this.update({ lastTransfer: transfer });
          if (transfer.error) {
            result = { ...result, status: 'error', error: transfer.error };
            break;
          }
          this.update({ progress: { step: 'snapshot' } });
          await this.autoSnapshot(engine, result);
        }
      } while (this.again && result.status === 'ok');
      return result;
    })();
    try {
      const result = await this.running;
      if (result) {
        this.update({
          otherWindow: result.status === 'busy',
          lastDurationMs: this.now() - startedAt,
          // Sperre belegt: letztes echtes Ergebnis stehen lassen.
          lastResult: result.status === 'busy' ? this.state.lastResult : result,
          lastError: result.error ? `${result.error.kind}: ${result.error.message}` : null,
        });
      }
      return result;
    } finally {
      this.running = null;
      this.update({ progress: null });
      await this.refreshSyncInfo();
      if (this.state.phase === 'syncing') this.update({ phase: 'idle' });
    }
  }

  /** Snapshot manuell schreiben (nur bei leerer Outbox und ohne Lücken). */
  async writeSnapshot(): Promise<string | null> {
    const engine = this.engine;
    if (!engine || !this.isOnline()) return null;
    try {
      const outcome = await engine.writeSnapshot();
      this.recordSnapshot(engine.workspaceId, outcome);
      return outcome;
    } catch (error) {
      this.update({ lastError: describe(error) });
      return 'error';
    }
  }

  /**
   * Browser-Auslöser: Start, wieder online, Tab sichtbar, Intervall und neue lokale Änderungen
   * (entprellt). Liefert eine Abmeldefunktion.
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
      db.outbox.filter((entry) => entry.status === 'pending').count(),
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
  reportError(message: string): void {
    this.update({ lastError: message });
  }

  // ---------- intern ----------

  /**
   * Seedly-Ordner in der Cloud gelöscht? Dann nicht weiter abgleichen (sonst entstünde ein
   * unvollständiger Bestand), sondern erklären. Lokale Daten und Outbox bleiben erhalten.
   */
  private async remoteMissing(workspaceId: string): Promise<boolean> {
    if (!this.provider || !this.isOnline()) return false;
    const db = this.repository.db;
    const uploaded = await db.outbox
      .filter((entry) => entry.workspaceId === workspaceId && entry.status === 'uploaded')
      .count();
    if (uploaded === 0) return false;
    try {
      const remote = await this.provider.listChildren(workspacesFolder);
      if (remote.includes(workspaceId)) return false;
    } catch {
      return false;
    }
    this.engine = null;
    this.update({ lastError: 'remote-missing' });
    return true;
  }

  private createEngine(workspaceId: string): SyncEngine {
    if (!this.provider) throw new Error('Keine Verbindung');
    return new SyncEngine({
      db: this.repository.db,
      provider: this.provider,
      workspaceId,
      now: this.now,
      onProgress: (progress) => this.update({ progress }),
      ...this.options.engine,
    });
  }

  private useLinked(workspaceId: string): void {
    this.engine = this.createEngine(workspaceId);
    this.update({ linkedWorkspaceId: workspaceId });
  }

  private saveLink(workspaceId: string): void {
    const account = this.state.account;
    if (!account) return;
    const link: StoredLink = { workspaceId, account };
    this.storage.setItem(linkKey, JSON.stringify(link));
    this.useLinked(workspaceId);
  }

  private readLink(): StoredLink | null {
    try {
      const value = JSON.parse(this.storage.getItem(linkKey) ?? 'null') as unknown;
      if (
        value &&
        typeof (value as StoredLink).workspaceId === 'string' &&
        typeof (value as StoredLink).account === 'string'
      ) {
        return value as StoredLink;
      }
    } catch {
      // Ungültiger Eintrag: wie nicht verknüpft behandeln.
    }
    return null;
  }

  private async workspaceExists(workspaceId: string): Promise<boolean> {
    return (await this.repository.db.workspaces.get(workspaceId)) !== undefined;
  }

  private async describeRemote(id: string): Promise<RemoteWorkspace> {
    try {
      const file = await this.provider?.read(snapshotPath(id));
      if (!file) return { id, name: null };
      const snapshot = snapshotSchema.parse(JSON.parse(file.content));
      return { id, name: snapshot.tables.workspaces[0]?.name ?? null };
    } catch {
      return { id, name: null };
    }
  }

  private async autoSnapshot(engine: SyncEngine, result: SyncResult): Promise<void> {
    if (result.uploadedOperations + result.appliedOperations === 0) return;
    const last = Number(this.storage.getItem(`${snapshotKey}:${engine.workspaceId}`) ?? 0);
    if (last > 0 && this.now() - last < this.snapshotIntervalMs) return;
    try {
      this.recordSnapshot(engine.workspaceId, await engine.writeSnapshot());
    } catch {
      // Snapshot ist nur eine Beschleunigung; der nächste Lauf versucht es erneut.
    }
  }

  private recordSnapshot(workspaceId: string, outcome: string): void {
    const at = this.now();
    if (outcome === 'written') this.storage.setItem(`${snapshotKey}:${workspaceId}`, String(at));
    this.update({ lastSnapshot: { at, outcome } });
  }

  private async refreshSyncInfo(): Promise<void> {
    const id = this.state.linkedWorkspaceId;
    const syncState = id ? await this.repository.db.syncState.get(id) : undefined;
    this.update({ lastSyncAt: syncState?.lastSyncAt ?? null });
  }

  private update(changes: Partial<SyncControllerState>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}

function describe(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return error instanceof ProviderError ? `${error.kind}: ${message}` : message;
}
