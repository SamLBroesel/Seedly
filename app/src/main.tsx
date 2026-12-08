import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { buildInfo } from './buildInfo';
import { databaseStore, startDatabase } from './data/instance';
import { captureDropboxRedirect } from './dropbox/redirect';
import { startDeviceLog } from './deviceLog';
import { startPwa } from './pwa';
import { startSync } from './sync/instance';
import './branding/theme.css';
import './styles.css';

// Geräteprotokoll (Start, Hintergrund, Netz) vor allem anderen.
startDeviceLog();
startPwa();
// Lokale Datenbank früh öffnen: eine nötige Migration (mit Sicherung) läuft vor der ersten Nutzung.
startDatabase(buildInfo.version);
// Rücksprung von der Dropbox-Anmeldung (?code=…) vor dem Hash-Routing übernehmen.
captureDropboxRedirect();
// Abgleich beim Öffnen der App, unabhängig von der Seite (D4), sobald die Datenbank bereit ist.
function startSyncWhenReady(): boolean {
  const state = databaseStore.getState();
  if (state.status === 'ready') startSync(state.repository);
  return state.status === 'ready';
}
if (!startSyncWhenReady()) {
  const stopWaiting = databaseStore.subscribe(() => {
    if (startSyncWhenReady()) stopWaiting();
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Element #root fehlt in index.html');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
