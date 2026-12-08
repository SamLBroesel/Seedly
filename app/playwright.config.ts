import { defineConfig, devices } from '@playwright/test';

const base = process.env.SEEDLY_BASE ?? '/Seedly/';
const port = 4173;

// Lokal wird das installierte Chrome genutzt, in CI das von Playwright installierte Chromium.
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Lokal begrenzt: Mehr parallele Chrome-Instanzen führten zu Zeitüberschreitungen beim Seitenaufbau.
  ...(process.env.CI ? {} : { workers: 2 }),
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}${base}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], ...(process.env.CI ? {} : { channel: 'chrome' }) },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], ...(process.env.CI ? {} : { channel: 'chrome' }) },
    },
  ],
  // Testet den fertigen Build (npm run build vorher), nicht den Dev-Server.
  webServer: {
    command: `npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}${base}`,
    reuseExistingServer: !process.env.CI,
  },
});
