import { chromium, type FullConfig } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { cpus, homedir } from 'node:os';
import { join } from 'node:path';

/**
 * What draws the scene for the browser checks, and how many browsers that allows at once; both
 * Playwright configurations ask the same question, so it is answered here once. Software WebGL
 * costs about four cores per browser, a render node a fifteenth of that. The measurements and
 * the reasoning are in docs/testing/automation.md ("How many browsers, and what draws them").
 *
 * Without a render node (every CI runner) it is software WebGL and one browser at a time;
 * E2E_GPU=0 forces that locally to reproduce a runner's failure, E2E_GPU=1 demands hardware.
 */
const renderNode = ['/dev/dri/renderD128', '/dev/dri/renderD129'].some((path) => existsSync(path));

export const hardwareGl = process.env.E2E_GPU ? process.env.E2E_GPU !== '0' : !process.env.CI && renderNode;

export const glArgs = hardwareGl ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] : [];

/**
 * Playwright's own headless shell, when it has been downloaded (`playwright install`): the browser
 * CI runs, and a lighter one than the system Chrome (about 520 MB against 880 MB per browser).
 */
function headlessShell(): string | undefined {
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.PLAYWRIGHT_BROWSERS_PATH !== '0'
      ? process.env.PLAYWRIGHT_BROWSERS_PATH
      : [join(homedir(), '.cache', 'ms-playwright'), join(homedir(), 'Library', 'Caches', 'ms-playwright')].find((path) =>
          existsSync(path),
        );
  if (!cache || !existsSync(cache)) return undefined;
  const binary = process.platform === 'win32' ? 'chrome-headless-shell.exe' : 'chrome-headless-shell';
  const revisions = readdirSync(cache)
    .filter((name) => name.startsWith('chromium_headless_shell-'))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const revision of revisions) {
    for (const folder of readdirSync(join(cache, revision)).filter((name) => name.startsWith('chrome-headless-shell'))) {
      const path = join(cache, revision, folder, binary);
      if (existsSync(path)) return path;
    }
  }
  return undefined;
}

/**
 * Which browser runs the suite.
 *
 * In CI the answer is Playwright's own Chromium — `undefined` — because a browser that
 * arrives with the runner image changes underneath the checks without anyone deciding to
 * change it. On a developer machine it is PLAYWRIGHT_CHROMIUM if set, else the downloaded
 * headless shell, else the system Chrome standing next to the sandbox.
 */
const systemChromium = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => existsSync(path));
const shell = process.env.CI ? undefined : headlessShell();
export const executablePath: string | undefined =
  process.env.PLAYWRIGHT_CHROMIUM || (process.env.CI ? undefined : (shell ?? systemChromium));
const lightBrowser = !process.env.PLAYWRIGHT_CHROMIUM && !!shell;

/**
 * How many browsers at once: memory bounds the count, not the processor. One browser per two
 * cores for the headless shell (at most six), per four for the system Chrome (at most four); one
 * without hardware drawing. E2E_WORKERS and `--workers` override it. Why: docs/testing/automation.md.
 */
export const browsersAtOnce =
  Number(process.env.E2E_WORKERS) ||
  (hardwareGl ? Math.max(1, lightBrowser ? Math.min(6, Math.floor(cpus().length / 2)) : Math.min(4, Math.floor(cpus().length / 4))) : 1);

/**
 * Say which of the two the run chose, once: a suite that is suddenly six times slower otherwise
 * leaves no trace of the render node having gone missing. Workers load the configuration too, and
 * only the process that starts the run has no worker index.
 */
function noteDrawing(browsers: number): void {
  if (process.env.CI || process.env.TEST_WORKER_INDEX) return;
  console.log(
    hardwareGl
      ? `WebGL is drawn by the graphics card; ${browsers} browser(s) at once.`
      : 'WebGL is computed on the processor (no render node, or E2E_GPU=0); one browser at a time.',
  );
}

/**
 * Check that the card really is drawing, before a run is built on the assumption: a render node
 * is a promise, not a fact, and several browsers on software WebGL starve each other of frames.
 * Playwright runs this as `globalSetup`, and only where more than one browser is about to start.
 */
export default async function verifyDrawing(config: FullConfig): Promise<void> {
  noteDrawing(config.workers);
  if (!hardwareGl || config.workers < 2) return;
  const { launchOptions } = config.projects[0].use;
  const browser = await chromium.launch(launchOptions);
  try {
    const renderer = await (
      await browser.newPage()
    ).evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return 'no WebGL at all';
      const names = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    });
    if (/swiftshader|llvmpipe|software|no WebGL/i.test(renderer)) {
      throw new Error(
        `A render node was found, but Chrome draws with «${renderer}» — on the processor.\n` +
          `${config.workers} browsers at once are only safe where the card draws them: they would take\n` +
          'frames from each other and fail the checks that measure a gesture in frames.\n' +
          'Run with E2E_GPU=0 for the software suite (one browser at a time), or fix the driver.',
      );
    }
  } finally {
    await browser.close();
  }
}
