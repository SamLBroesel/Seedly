import { registerSW } from 'virtual:pwa-register';

export interface PwaState {
  supported: boolean;
  registered: boolean;
  offlineReady: boolean;
  needRefresh: boolean;
  error: string | null;
}

let state: PwaState = {
  supported: 'serviceWorker' in navigator,
  registered: false,
  offlineReady: false,
  needRefresh: false,
  error: null,
};
const listeners = new Set<() => void>();
let updateServiceWorker: ((reloadPage?: boolean) => Promise<void>) | null = null;

function setState(patch: Partial<PwaState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

/** Registriert den Service Worker (nur im Build; im Dev-Server ist er deaktiviert). */
export function startPwa(): void {
  if (!state.supported) return;
  updateServiceWorker = registerSW({
    immediate: true,
    onRegisteredSW: () => setState({ registered: true }),
    onOfflineReady: () => setState({ offlineReady: true }),
    onNeedRefresh: () => setState({ needRefresh: true }),
    onRegisterError: (error: unknown) =>
      setState({ error: error instanceof Error ? error.message : String(error) }),
  });
}

export const pwaStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getState: () => state,
};

/** Aktiviert die wartende neue Version und lädt die Seite neu. */
export async function applyUpdate(): Promise<void> {
  await updateServiceWorker?.(true);
}

export function dismissOfflineReady(): void {
  setState({ offlineReady: false });
}

export function dismissUpdate(): void {
  setState({ needRefresh: false });
}
