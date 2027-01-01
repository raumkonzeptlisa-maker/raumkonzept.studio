import { defineConfig, devices } from '@playwright/test';
import { SERVER_FOLDER } from './server';

const url = 'http://localhost:4173';
const API_PORT = '4181';

/** `E2E_FIREFOX=1` nutzt ein installiertes Firefox, ohne einen Testbrowser herunterzuladen. */
const firefox = process.env.E2E_FIREFOX === '1';

// Prüft den fertigen Build, nicht den Entwicklungsserver. Vorher `pnpm build` ausführen.
export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  // `github` zeigt Fehler direkt am Lauf, auch ohne Anmeldung bei GitHub.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...(firefox
      ? { ...devices['Desktop Firefox'], channel: 'moz-firefox' }
      : devices['Desktop Chrome']),
    viewport: { width: 1280, height: 800 },
    locale: 'de-DE',
    baseURL: url,
  },
  webServer: [
    {
      command: 'pnpm --filter @interior-studio/web preview',
      url,
      env: { API_PORT },
      reuseExistingServer: !process.env.CI,
    },
    {
      // Der echte Server mit eigener Datenbank, getrennt von den Entwicklungsdaten.
      command: 'pnpm --filter @interior-studio/server dev',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { PORT: API_PORT, PUBLIC_URL: url, DEV_FOLDER: SERVER_FOLDER },
      reuseExistingServer: !process.env.CI,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
  ],
});
