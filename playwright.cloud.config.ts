import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
// The same drawing backend as the offline suite, decided in one place for both: hardware
// where the machine has a render node. The two spec files here still run one at a time —
// the gain is in what a browser costs, not in how many of them there are.
import { glArgs, noteDrawing } from './playwright.drawing';

const systemChromium = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => existsSync(path));

noteDrawing(1);

/**
 * A separate browser/integration run of the cloud UI without a real server.
 * The build enables the fake only through the mode+flag pair; the ordinary
 * playwright.config.ts still builds the self-contained offline variant.
 */
const previewPort = process.env.E2E_PORT || '4175';
const buildDir = process.env.E2E_BUILD_DIR || 'dist-cloud-e2e';

export default defineConfig({
  outputDir: process.env.E2E_OUTPUT_DIR || 'test-results-cloud',
  testDir: 'e2e',
  testMatch: ['cloud.spec.ts', 'tasks.spec.ts'],
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'line',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  use: {
    locale: 'ru-RU',
    baseURL: `http://127.0.0.1:${previewPort}`,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{
    name: 'cloud-chromium',
    use: {
      ...devices['Desktop Chrome'],
      viewport: { width: 1680, height: 1000 },
      launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || systemChromium, args: glArgs },
    },
  }],
  webServer: {
    command: `E2E_BUILD_DIR=${buildDir} npm run build:cloud-e2e && npm run preview -- --outDir ${buildDir} --host 127.0.0.1 --port ${previewPort} --strictPort`,
    url: `http://127.0.0.1:${previewPort}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
