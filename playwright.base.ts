import { devices, type PlaywrightTestConfig } from '@playwright/test';
import { executablePath, glArgs } from './playwright.drawing';
import { runPaths } from './playwright.run';

/*
 * What the ordinary and the cloud browser suites share; the reasons for the numbers are in
 * docs/testing/automation.md ("Running the browser suite", "How many browsers").
 */

/**
 * @param suffix names the suite inside the run folder (`''` or `'-cloud'`), see `playwright.run.ts`.
 * @param defaultPort the preview port of the unnamed run.
 * @param browsers how many browsers run side by side.
 */
export function suiteBase(suffix: string, defaultPort: string, browsers: number) {
  const { port, buildDir, outputDir } = runPaths(suffix, defaultPort);
  // A shared processor makes a slower machine: CI, or several browsers at once, get the runner's budgets.
  const loaded = !!process.env.CI || browsers > 1;
  // The explicit IPv4 loopback also works in an isolated environment; `localhost` could resolve to ::1.
  const baseURL = `http://127.0.0.1:${port}`;
  const config = {
    testDir: 'e2e',
    globalSetup: './playwright.drawing.ts',
    reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'line',
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    // A test rescued by a retry is a test nobody looked at: a retry names what was flaky, it does not hide it.
    failOnFlakyTests: !!process.env.CI,
    timeout: loaded ? 90_000 : 30_000,
    expect: { timeout: loaded ? 15_000 : 5_000 },
    workers: browsers,
    // Whole spec files run side by side, never the tests inside one file: a spec brings up its own host in `beforeAll`.
    fullyParallel: false,
    outputDir,
    use: {
      baseURL,
      locale: 'ru-RU',
      screenshot: 'only-on-failure',
      // On a retry only: a failure in CI always has one, and a trace of every first attempt doubled the uploaded archive.
      trace: 'on-first-retry',
    },
  } satisfies PlaywrightTestConfig;
  return { config, port, buildDir, baseURL };
}

/** A Chromium project at the teacher's PC window size; narrow layouts are set by `e2e/layout.spec.ts` itself. */
export function desktopChromium(extra: { hasTouch?: boolean } = {}) {
  return {
    ...devices['Desktop Chrome'],
    viewport: { width: 1680, height: 1000 },
    ...extra,
    launchOptions: { executablePath, args: glArgs },
  };
}

/** The built bundle is served by `vite preview`, never the dev server: chunking and minification can themselves break something. */
export function previewServer(buildCommand: string, buildDir: string, port: string, baseURL: string) {
  return {
    command: `${buildCommand} && npm run preview -- --host 127.0.0.1 --port ${port} --strictPort --outDir ${buildDir}`,
    url: baseURL,
    // Never reuse a server: a foreign one serves a foreign build (another mode, another run). `--strictPort`
    // stops vite from moving to a neighbouring port and leaving the suite looking at who knows what.
    reuseExistingServer: false,
    timeout: 180_000,
  };
}
