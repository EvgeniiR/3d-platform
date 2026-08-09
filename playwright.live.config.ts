import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
import { loadLiveFirebaseEnvironment } from './scripts/live-firebase-env';

const live = loadLiveFirebaseEnvironment();
const systemChromium = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => existsSync(path));

/**
 * Mutation-capable smoke against the real hosted Firebase client.
 * There is deliberately no webServer and no fake seam: the deployed HTTPS app,
 * Firebase Auth, Firestore rules and App Check all participate in the run.
 */
export default defineConfig({
  testDir: 'e2e-live',
  testMatch: 'firebase-live.spec.ts',
  reporter: 'line',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  outputDir: 'test-results/live-firebase',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: live.baseURL,
    viewport: { width: 1680, height: 1000 },
    screenshot: 'off',
    trace: 'off',
    video: 'off',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || systemChromium },
  },
  projects: [{ name: 'live-firebase-chromium' }],
});
