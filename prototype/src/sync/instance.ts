import { DropboxClient } from '../dropbox/api';
import { DropboxSession } from '../dropbox/auth';
import { takeDropboxRedirect } from '../dropbox/redirect';
import type { Repository } from '../data/repository';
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
  });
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
