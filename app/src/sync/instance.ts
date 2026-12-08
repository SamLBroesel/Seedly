import { useSyncExternalStore } from 'react';
import type { Repository } from '../data/repository';
import { DropboxClient } from '../dropbox/api';
import { DropboxSession, type DropboxAuthEvent } from '../dropbox/auth';
import { takeDropboxRedirect } from '../dropbox/redirect';
import { getDeviceLog } from '../deviceLog';
import { translate } from '../i18n';
import { getSettingsStore } from '../settings';
import { activeWorkspaceStore } from '../workspace';
import { SyncController, type SyncControllerState } from './controller';
import { DropboxProvider } from './dropboxProvider';

// Eine Sitzung und ein Controller je Fenster. Start beim Öffnen der App, unabhängig von der Seite
// (D4). Ohne App-Key im Build bleibt der Abgleich aus; die lokale Arbeit ist davon unabhängig.

export interface SyncServices {
  session: DropboxSession | null;
  controller: SyncController;
}

let services: SyncServices | null = null;
const listeners = new Set<() => void>();

export const syncServicesStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: (): SyncServices | null => services,
};

/** Geräteprotokoll: Abgleiche nur mit Zahlen und Fehlerart, nie Inhalte oder Kontokennungen. */
function logSyncRuns(controller: SyncController): void {
  const log = getDeviceLog();
  let { lastRun, issue } = controller.getState();
  controller.subscribe(() => {
    const state = controller.getState();
    if (state.lastRun && state.lastRun !== lastRun) {
      const run = state.lastRun;
      log.add(
        run.status === 'ok' ? 'sync' : 'sync-error',
        `${run.status}, Bereiche=${run.workspaces}, hoch=${run.uploaded}, runter=${run.downloaded}, angewandt=${run.applied}, Konflikte=${run.conflicts}, ${run.durationMs} ms`,
      );
    }
    if (state.issue && state.issue !== issue) log.add('sync-error', state.issue.kind);
    lastRun = state.lastRun;
    issue = state.issue;
  });
}

function logAuthEvent(event: DropboxAuthEvent): void {
  const log = getDeviceLog();
  switch (event.type) {
    case 'connected':
      log.add('auth', `verbunden, Token gültig ${Math.round(event.expiresInSeconds / 60)} min`);
      break;
    case 'refreshed':
      log.add(
        'auth',
        `Token erneuert (${event.reason}), gültig ${Math.round(event.expiresInSeconds / 60)} min`,
      );
      break;
    case 'error':
      log.add('auth', `Fehler ${event.code}`);
      break;
    case 'expiry-simulated':
      log.add('auth', 'Ablauf simuliert');
      break;
    case 'disconnected':
      log.add('auth', event.revoked ? 'getrennt (widerrufen)' : 'getrennt');
      break;
  }
}

/** Einmal je Fenster, sobald die Datenbank bereit ist. */
export function startSync(repository: Repository): SyncServices {
  if (services) return services;
  const appKey = dropboxAppKey();
  const session = appKey
    ? new DropboxSession(appKey, `${window.location.origin}${import.meta.env.BASE_URL}`)
    : null;
  const controller = new SyncController({
    repository,
    activeWorkspace: activeWorkspaceStore,
    defaultWorkspaceName: () =>
      translate(getSettingsStore().get().locale, 'workspaces.defaultName'),
    available: session !== null,
  });
  services = { session, controller };
  for (const listener of listeners) listener();
  logSyncRuns(controller);
  if (!session) return services;

  getDeviceLog().add('sync', 'Abgleich-Dienst gestartet');
  const connect = async () => {
    const state = session.getState();
    if (state.status === 'connected') {
      const client = new DropboxClient(session, undefined, (summary) =>
        getDeviceLog().add('auth', `HTTP 401, erneuere Token (${summary.slice(0, 60)})`),
      );
      await controller.setConnection(state.accountId, new DropboxProvider(client));
    } else if (state.status === 'disconnected') {
      await controller.setConnection(null, null);
    }
  };
  session.onAuthEvent((event) => {
    if (event.type === 'error') controller.reportSessionError(event.code);
    logAuthEvent(event);
  });
  void (async () => {
    // Rücksprung von der Dropbox-Anmeldung (vor dem Rendern gesichert, siehe main.tsx).
    const redirect = takeDropboxRedirect();
    if (redirect) await session.completeLogin(redirect);
    await connect();
    let previous = session.getState().status;
    session.subscribe(() => {
      const status = session.getState().status;
      if (status === previous) return;
      previous = status;
      void connect();
    });
    controller.attach(window);
  })();
  return services;
}

const idleState: SyncControllerState | null = null;

/** Dienste und Zustand für die Oberfläche; null, solange die Datenbank nicht bereit ist. */
export function useSync(): { services: SyncServices | null; state: SyncControllerState | null } {
  const current = useSyncExternalStore(syncServicesStore.subscribe, syncServicesStore.get);
  const state = useSyncExternalStore(
    current?.controller.subscribe ?? noopSubscribe,
    current?.controller.getState ?? (() => idleState),
  );
  return { services: current, state };
}

function noopSubscribe() {
  return () => undefined;
}

function dropboxAppKey(): string {
  return import.meta.env.VITE_DROPBOX_APP_KEY?.trim() ?? '';
}

/** Enthält dieser Build einen App-Key? Vor dem Start der Dienste (Datenbank öffnet noch) wichtig. */
export function syncConfigured(): boolean {
  return dropboxAppKey() !== '';
}
