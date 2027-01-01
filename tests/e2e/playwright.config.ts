import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173';

/** `E2E_FIREFOX=1` nutzt ein installiertes Firefox, ohne einen Testbrowser herunterzuladen. */
const firefox = process.env.E2E_FIREFOX === '1';

// Prüft den fertigen Build, nicht den Entwicklungsserver. Vorher `pnpm build` ausführen.
export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  use: {
    ...(firefox
      ? { ...devices['Desktop Firefox'], channel: 'moz-firefox' }
      : devices['Desktop Chrome']),
    viewport: { width: 1280, height: 800 },
    locale: 'de-DE',
    baseURL: url,
  },
  webServer: {
    command: 'pnpm --filter @interior-studio/web preview',
    url,
    reuseExistingServer: !process.env.CI,
  },
});
