import { defineConfig } from '@playwright/test';
import { desktopChromium, previewServer, suiteBase } from './playwright.base';

/*
 * Browser run of the cloud UI without a real server. The build enables the fake only through the
 * mode + flag pair (`build:cloud-e2e`); `playwright.config.ts` builds the offline variant.
 * One browser at a time. See docs/testing/automation.md.
 */
const { config, port, buildDir, baseURL } = suiteBase('-cloud', '4175', 1);

export default defineConfig({
  ...config,
  testMatch: ['analytics.spec.ts', 'cloud.spec.ts', 'tasks.spec.ts'],
  projects: [{ name: 'cloud-chromium', use: desktopChromium() }],
  webServer: previewServer(`E2E_BUILD_DIR=${buildDir} npm run build:cloud-e2e`, buildDir, port, baseURL),
});
