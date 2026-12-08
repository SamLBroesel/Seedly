import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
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
// Keine Fremdskripte; Dropbox nur als API-Ziel (Anmeldung per Weiterleitung, keine Ausnahme nötig).
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self' https://api.dropboxapi.com https://content.dropboxapi.com",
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
  plugins: [
    react(),
    contentSecurityPolicyPlugin(),
    // P02: App-Shell vorab cachen, damit Seedly nach dem ersten Laden offline startet.
    // Updates werden nicht automatisch aktiviert, sondern in der App angeboten (registerType 'prompt').
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: false, // eigenes public/manifest.webmanifest mit relativen Pfaden
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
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
