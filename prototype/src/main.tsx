import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { captureDropboxRedirect } from './dropbox/redirect';
import { startPwa } from './pwa';
import './branding/theme.css';
import './styles.css';

// Rücksprung von der Dropbox-Anmeldung (?code=…) vor dem Hash-Routing übernehmen.
captureDropboxRedirect();
startPwa();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Element #root fehlt in index.html');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
