import { DropboxClient } from '../dropbox/api';
import { DropboxSession, type DropboxAuthEvent } from '../dropbox/auth';
import { takeDropboxRedirect } from '../dropbox/redirect';
import type { Repository } from '../data/repository';
import { getDeviceLog } from '../deviceLog';
import { SyncController } from './controller';
import { DropboxProvider } from './dropboxProvider';

// Eine Sitzung und ein Controller je App-Instanz (Tab). Ohne App-Key bleibt der Abgleich aus;
// die lokale Arbeit ist davon unabhängig.

export interface SyncServices {
  session: DropboxSession | null;
  controller: SyncController;
  ready: Promise<void>;
}

let services: SyncServices | null = null;

/** P16: Abgleiche im Geräteprotokoll (nur Zahlen und Fehlerart, keine Inhalte). */
function logSyncResults(controller: SyncController): void {
  const log = getDeviceLog();
  log.add('sync', 'Abgleich-Dienst gestartet');
  let lastResult = controller.getState().lastResult;
  let lastError = controller.getState().lastError;
  controller.subscribe(() => {
    const state = controller.getState();
    if (state.lastResult && state.lastResult !== lastResult) {
      const result = state.lastResult;
      log.add(
        result.status === 'ok' ? 'sync' : 'sync-error',
        `${result.status}, hoch=${result.uploadedOperations}, runter=${result.downloadedOperations}, angewandt=${result.appliedOperations}, ${state.lastDurationMs ?? '?'} ms`,
      );
    }
    if (state.lastError && state.lastError !== lastError) log.add('sync-error', state.lastError);
    lastResult = state.lastResult;
    lastError = state.lastError;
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

export function getSyncServices(
  repository: Repository,
  defaultWorkspaceName: string,
): SyncServices {
  if (services) return services;
  const appKey = import.meta.env.VITE_DROPBOX_APP_KEY?.trim() ?? '';
  const session = appKey
    ? new DropboxSession(appKey, `${window.location.origin}${import.meta.env.BASE_URL}`)
    : null;
  const controller = new SyncController({ repository, defaultWorkspaceName });
  const connect = async () => {
    const state = session?.getState();
    if (session && state?.status === 'connected') {
      const provider = new DropboxProvider(new DropboxClient(session));
      await controller.setConnection(state.accountId, provider);
    } else if (state?.status !== 'connecting') {
      await controller.setConnection(null, null);
    }
  };
  session?.onAuthEvent((event) => {
    if (event.type === 'error') controller.reportError(`auth: ${event.code}`);
    logAuthEvent(event);
  });
  logSyncResults(controller);
  const ready = (async () => {
    await controller.start();
    // Rücksprung von der Dropbox-Anmeldung (nur wenn sie von dieser Seite gestartet wurde).
    const redirect = session ? takeDropboxRedirect() : null;
    if (session && redirect) await session.completeLogin(redirect);
    await connect();
    let previous = session?.getState().status;
    session?.subscribe(() => {
      const status = session.getState().status;
      if (status === previous) return;
      previous = status;
      void connect();
    });
  })();
  services = { session, controller, ready };
  return services;
}
