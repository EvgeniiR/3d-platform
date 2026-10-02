import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
import { browsersAtOnce, glArgs, noteDrawing } from './playwright.drawing';

/*
 * Which browser runs the suite.
 *
 * In CI the answer is Playwright's own Chromium — `undefined` executablePath — because
 * a browser that arrives with the runner image changes underneath the checks without
 * anyone deciding to change it, and the download the workflow already caches would then
 * never be used. On a developer machine that download is usually absent, and the system
 * Chrome standing next to the sandbox is what makes the suite runnable at all;
 * PLAYWRIGHT_CHROMIUM overrides both.
 */
const systemChromium = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => existsSync(path));
const executablePath = process.env.PLAYWRIGHT_CHROMIUM || (process.env.CI ? undefined : systemChromium);

/*
 * Where this run builds, serves and writes — so that two runs can share one working tree.
 *
 * A second run in the same checkout collides three times over: it cannot bind the preview
 * port, it overwrites the other run's `dist` while that run is still testing it, and both
 * write failure artifacts into the same folder. The build directory is the dangerous one:
 * a clobbered bundle fails nothing, it just means the suite checked something other than
 * what it built. E2E_PORT, E2E_BUILD_DIR and E2E_OUTPUT_DIR move all three at once.
 *
 * The defaults are what the suite used before these variables existed, so a plain
 * `npm exec playwright test` still builds `dist` and serves it on 4173. Parallel runs pass
 * all three, e.g. `E2E_PORT=4207 E2E_BUILD_DIR=dist-e2e-sketch E2E_OUTPUT_DIR=test-results-sketch`.
 */
const previewPort = process.env.E2E_PORT || '4173';
const buildDir = process.env.E2E_BUILD_DIR || 'dist';
const outputDir = process.env.E2E_OUTPUT_DIR || 'test-results';
// The explicit IPv4 loopback works in an isolated environment too; `localhost` could resolve
// to ::1 and made every run ask for an escalation.
const baseURL = `http://127.0.0.1:${previewPort}`;

/*
 * A test's budget is a measure of the machine, and four browsers make a slower machine.
 *
 * Thirty seconds was measured on a laptop running one; on a runner the same scenario takes
 * four times as long, and half the suite used to end on whatever line the budget
 * interrupted. A run that shares the processor between four browsers is in the same
 * position, so it is given the runner's budget. It gives nothing away if a test genuinely
 * hangs — that still fails, only later — and it keeps «the machine was busy» out of the
 * failure list, which is the one kind of red that stops people believing the suite.
 */
const loaded = !!process.env.CI || browsersAtOnce > 1;

noteDrawing(browsersAtOnce);

/**
 * Browser checks of what a module cannot check: a ray hitting a face, the drawing of the
 * scene and the full circle "built — saved — opened by link".
 *
 * Screenshots and traces are kept only on failure: a green run's output is a few lines, and
 * there are no pictures to sift through.
 */
export default defineConfig({
  testDir: 'e2e',
  // The cloud UI is checked by a separate build, `playwright.cloud.config.ts`.
  // The ordinary offline build deliberately has no cloud, so this spec must not accidentally
  // turn the full standard regression run into a false failure.
  testIgnore: ['cloud.spec.ts', 'tasks.spec.ts'],
  // Checks that the card named below is the one actually drawing — see `verifyDrawing`.
  globalSetup: './playwright.drawing.ts',
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'line',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // A test rescued by a retry is a test nobody looked at. The suite is green or it is
  // not; a second attempt is there to name what was flaky, not to hide it.
  failOnFlakyTests: !!process.env.CI,
  // Here it matters not how long a scenario took but whether it passed; the wall time is
  // watched by the browsers running side by side, by the shards in CI, and by there being
  // no fixed pauses in e2e/. See `loaded` above for what widens these two budgets and why.
  timeout: loaded ? 90_000 : 30_000,
  // The same reason widens a single wait: the write to disk that `expect` watches does not
  // always fit into five seconds on a machine that is driving four browsers.
  expect: { timeout: loaded ? 15_000 : 5_000 },
  /*
   * As many browsers as the machine can draw at once — see `playwright.drawing.ts`.
   *
   * A red test that means «the machine was busy» is worse than a slow run: it has to be
   * re-run and argued about before anyone can believe the suite at all. That is why
   * several browsers were once forbidden outright, and why they are allowed back only
   * together with the card that draws them and with the runner's budgets. In CI the
   * number stays one: parallelism there is the shards, and a second browser on a runner
   * would take frames away from the first with nothing to draw them.
   *
   * Whole spec files run side by side, never the tests inside one file: one spec brings
   * up its own host in `beforeAll` and hands it to its tests, and splitting files would
   * buy nothing anyway — the longest of them is a minute and a half against the seven
   * minutes of a full run, so the files already balance across the workers by themselves.
   */
  workers: browsersAtOnce,
  fullyParallel: false,
  outputDir,
  use: {
    baseURL,
    locale: 'ru-RU',
    screenshot: 'only-on-failure',
    // The trace is written on a retry: a failure in CI always has a retry, while on the first
    // attempt it doubled the uploaded archive — and it stopped being downloadable.
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // A teacher's PC workplace: the centre has enough width for the figure and a flat
        // drawing beside it. Behaviour on narrow screens is checked by e2e/layout.spec.ts,
        // which sets the window size it needs itself.
        viewport: { width: 1680, height: 1000 },
        launchOptions: { executablePath, args: glArgs },
      },
    },
    {
      /*
       * An interactive whiteboard and a tablet: a coarse pointer, touch and a narrow frame —
       * exactly the combination in which targets, gestures and layout used to break.
       *
       * hasTouch alone does not make `(pointer: coarse)` match, so the media query is
       * emulated through CDP in `useCoarsePointer` (see e2e/helpers.ts).
       * isMobile is unsuitable for this: it changes the layout viewport and distorts the
       * layout checks.
       */
      name: 'board',
      // Anchored at the file name: `parallel-projection.spec.ts` is not `projection.spec.ts`.
      testMatch: /(^|[\\/])(board|targets|layout|net|projection|front-face|section-picking|sketch|drag|scene-ink)\.spec\.ts$/,
      // A whiteboard has no hover; mouse preview/drag checks stay in desktop, while here the
      // coarse-pointer and touch scenarios are checked.
      grepInvert: /@mouse/,
      use: {
        ...devices['Desktop Chrome'],
        // The window is the same as the desktop project's: the only difference between them is
        // touch and a coarse pointer, and a failure here means exactly that, not shifted scene
        // geometry. Narrow layouts are set by layout.spec.ts itself.
        viewport: { width: 1680, height: 1000 },
        hasTouch: true,
        launchOptions: { executablePath, args: glArgs },
      },
    },
  ],
  // The built bundle is checked, not the dev server: inlining everything into one file can
  // itself break something, and that has to be caught here.
  webServer: {
    /*
     * The build for the checks is made with the cloud switched off — regardless of whether
     * the developer has an .env.local. Otherwise the same run would mean different things on
     * different machines: with the flag, sign-in and the synchronization line appear; without
     * it, they do not.
     * What is checked here is the default behaviour: a self-contained offline platform.
     * The cloud layer is checked at module level, with a fake backend (src/app/cloud.test.ts).
     */
    command:
      `VITE_CLOUD_ENABLED= E2E_BUILD_DIR=${buildDir} npm run build` +
      ` && npm run preview -- --host 127.0.0.1 --port ${previewPort} --strictPort --outDir ${buildDir}`,
    url: baseURL,
    // A preview built with `.env.local` must not be reused: the offline suite would then
    // quietly start checking a different product mode. For the same reason it stays `false`
    // for parallel runs too: each has its own port, and a foreign server serves a foreign
    // build. `--strictPort` stops vite from silently moving to a neighbouring port and leaving
    // the suite looking at who knows what.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
