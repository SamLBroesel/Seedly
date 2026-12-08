import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { buildInfo } from './buildInfo';
import { startDatabase } from './data/instance';
import { startDeviceLog } from './deviceLog';
import { captureDropboxRedirect } from './dropbox/redirect';
import { startPwa } from './pwa';
import './branding/theme.css';
import './styles.css';

// Rücksprung von der Dropbox-Anmeldung (?code=…) vor dem Hash-Routing übernehmen.
captureDropboxRedirect();
// Geräteprotokoll für P16 (Start, Hintergrund, Netz) vor allem anderen.
startDeviceLog();
startPwa();
// Lokale Datenbank früh öffnen: eine nötige Migration (mit Sicherung) läuft vor der ersten Nutzung.
startDatabase(buildInfo.version);

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Element #root fehlt in index.html');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
