import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

// Unterpfad auf GitHub Pages; bei Kontowechsel über SEEDLY_BASE anpassbar.
const base = process.env.SEEDLY_BASE ?? '/Seedly/';

function resolveCommit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'unbekannt';
  }
}

// Restriktive CSP nur im Build: Pages erlaubt keine eigenen Header, daher <meta>.
// Google-Ausnahmen für Identity Services (Anmeldung), Picker und Drive API (Schritt 1b);
// Dropbox-API für den Provider-Vergleich (Anmeldung per Weiterleitung, keine CSP-Ausnahme nötig).
// Verstöße protokolliert die Drive-Testseite, damit fehlende Ausnahmen sichtbar werden.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client https://apis.google.com https://www.gstatic.com",
  // Picker und GIS setzen Inline-Styles; ohne eigene Header ist keine Nonce-Lösung möglich.
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://*.gstatic.com https://*.google.com",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https://www.googleapis.com https://accounts.google.com/gsi/ https://content.googleapis.com https://api.dropboxapi.com https://content.dropboxapi.com",
  'frame-src https://accounts.google.com https://docs.google.com https://drive.google.com https://content.googleapis.com',
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function contentSecurityPolicyPlugin(): Plugin {
  return {
    name: 'seedly-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  base,
  plugins: [react(), contentSecurityPolicyPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
    __BUILD_COMMIT__: JSON.stringify(resolveCommit()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  build: { sourcemap: true },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
