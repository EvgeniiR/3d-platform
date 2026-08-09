import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

const systemChromium = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => existsSync(path));

/**
 * Отдельный browser/integration прогон облачного UI без production Firebase.
 * Сборка включает fake только через пару mode+flag; обычный playwright.config.ts
 * по-прежнему собирает самодостаточный offline-вариант.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: 'cloud.spec.ts',
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'line',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4175',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{
    name: 'cloud-chromium',
    use: {
      ...devices['Desktop Chrome'],
      viewport: { width: 1680, height: 1000 },
      launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || systemChromium },
    },
  }],
  webServer: {
    command: 'npm run build:cloud-e2e && npm run preview -- --outDir dist-cloud-e2e --host 127.0.0.1 --port 4175',
    url: 'http://127.0.0.1:4175',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
