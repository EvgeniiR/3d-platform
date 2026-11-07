import { defineConfig } from '@playwright/test';
import { desktopChromium, previewServer, suiteBase } from './playwright.base';

// Repeated native-worker measurements run explicitly, serially and without another test suite.
const { config, port, buildDir, baseURL } = suiteBase('-performance', '4177', 1);
export default defineConfig({
  ...config,
  testMatch: ['solver-runtime.spec.ts', 'presentation-performance.spec.ts'],
  projects: [{ name: 'performance-chromium', use: desktopChromium() }],
  webServer: previewServer(`VITE_CLOUD_ENABLED= E2E_BUILD_DIR=${buildDir} npm run build:assets`, buildDir, port, baseURL),
});
