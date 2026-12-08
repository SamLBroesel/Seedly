import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startDeviceLog } from './deviceLog';
import { startPwa } from './pwa';
import './branding/theme.css';
import './styles.css';

// Geräteprotokoll (Start, Hintergrund, Netz) vor allem anderen.
startDeviceLog();
startPwa();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Element #root fehlt in index.html');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
