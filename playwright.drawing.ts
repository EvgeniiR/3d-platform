import { chromium, type FullConfig } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { cpus, homedir } from 'node:os';
import { join } from 'node:path';

/**
 * What draws the scene for the browser checks, and how many browsers that allows at once.
 *
 * Both Playwright configurations ask the same question, so it is answered here once.
 *
 * Playwright starts Chrome with `--use-angle=swiftshader-webgl`: WebGL is computed on the
 * processor, and sixty frames of this scene cost about 6.8 s of processor time there —
 * four cores' worth, for one browser. Since D-094 the scene draws only what changed, which
 * takes the waiting out of that bill: one spec file measured here fell from 550 s of
 * browser processor time to 176 s, about four and a half cores to two. What a moving scene
 * costs is unchanged, though, and the checks are made of moving scenes. That is the whole
 * reason a second worker used to cost more than it bought: the frames the touch profile
 * measures its gestures in arrived late, and a dozen tests per run failed for the machine
 * rather than for the product. The count below therefore stays as it was; it is the load
 * on the machine that changed, not the arithmetic behind the count.
 *
 * A graphics card changes that arithmetic instead of arguing with it. Handed the render
 * node, the same sixty frames cost 0.45 s — a fifteenth — and four browsers then fit on a
 * developer machine with room left over for the desktop it is also drawing. Nothing in the
 * suite looks at pixels: hit testing is ray casting in JavaScript, and label positions are
 * projected there too, so which code fills the triangles changes what a check costs and not
 * what it means.
 *
 * Where there is no render node — every CI runner — everything stays as it was: software
 * WebGL, one browser at a time. E2E_GPU=0 forces that here too, which is how a failure seen
 * on a runner is reproduced on a laptop; E2E_GPU=1 demands hardware from a machine that
 * keeps its render node somewhere else.
 */
const renderNode = ['/dev/dri/renderD128', '/dev/dri/renderD129'].some((path) => existsSync(path));

export const hardwareGl = process.env.E2E_GPU
  ? process.env.E2E_GPU !== '0'
  : !process.env.CI && renderNode;

export const glArgs = hardwareGl
  ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist']
  : [];

/**
 * Playwright's own headless shell, when it has been downloaded (`playwright install`).
 *
 * It is the browser CI already runs, and it is the lighter one: the same four spec files
 * measured 164 s of processor time and 880 MB of resident memory per browser on the
 * system Chrome against 116 s and 520 MB on the shell, with the same graphics card
 * drawing — the system Chrome in new headless mode is a whole browser, with a window
 * stack nobody looks at. The shell is looked for in Playwright's own cache directory; a
 * machine without it keeps the system Chrome.
 */
function headlessShell(): string | undefined {
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.PLAYWRIGHT_BROWSERS_PATH !== '0'
    ? process.env.PLAYWRIGHT_BROWSERS_PATH
    : [join(homedir(), '.cache', 'ms-playwright'), join(homedir(), 'Library', 'Caches', 'ms-playwright')].find((path) => existsSync(path));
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
  process.env.PLAYWRIGHT_CHROMIUM || (process.env.CI ? undefined : shell ?? systemChromium);
const lightBrowser = !process.env.PLAYWRIGHT_CHROMIUM && !!shell;

/**
 * How many browsers at once.
 *
 * Measured on this suite, a browser is not what loads the processor: four workers kept
 * about a core and a half busy on sixteen, because a test mostly waits — for frames, for
 * a draft to reach the disk, for the next round trip. Memory is what limits the count.
 * The system Chrome costs ~880 MB a browser and stops at four; the headless shell costs
 * ~520 MB, so six fit into the same ceiling: the full suite ran in 9 minutes against about
 * 12 with four system browsers. The count also follows the machine at one browser per two cores for the shell and per four for the
 * system Chrome, so a small laptop is not asked to run what it cannot draw. Without
 * hardware drawing the count is one, for the reason above — the parallelism is allowed by
 * the very thing that makes it safe. E2E_WORKERS overrides all of this, and so does
 * `--workers` on the command line.
 */
export const browsersAtOnce = Number(process.env.E2E_WORKERS)
  || (hardwareGl
    ? Math.max(1, lightBrowser
      ? Math.min(6, Math.floor(cpus().length / 2))
      : Math.min(4, Math.floor(cpus().length / 4)))
    : 1);

/**
 * Say which of the two the run chose, once, to the person watching it.
 *
 * A suite that is suddenly six times slower otherwise leaves no trace of the render node
 * having gone missing — and «it got slow» is exactly the kind of change nobody reports.
 * Workers load the configuration too, and only the process that starts the run has no
 * worker index of its own.
 */
export function noteDrawing(browsers: number): void {
  if (process.env.CI || process.env.TEST_WORKER_INDEX) return;
  console.log(hardwareGl
    ? `WebGL is drawn by the graphics card; ${browsers} browser(s) at once.`
    : 'WebGL is computed on the processor (no render node, or E2E_GPU=0); one browser at a time.');
}

/**
 * Check that the card really is drawing, before a run is built on the assumption.
 *
 * A render node under `/dev/dri` is a promise, not a fact: a machine can have one and still
 * hand Chrome back to SwiftShader — an unusable driver, a browser without the Vulkan bits,
 * a container that sees the device but cannot open it. The run would then be the one
 * combination that was never safe here: software drawing with four browsers taking frames
 * from each other, announced as hardware. Nobody would read that off a failure list; they
 * would read «the touch tests are flaky again».
 *
 * So the claim is verified once per run, by the browser the projects are configured with,
 * and only where something rides on the answer — where more than one browser is about to
 * be started. Playwright runs this as `globalSetup`, before the first spec.
 */
export default async function verifyDrawing(config: FullConfig): Promise<void> {
  if (!hardwareGl || browsersAtOnce < 2) return;
  const { launchOptions } = config.projects[0].use;
  const browser = await chromium.launch(launchOptions);
  try {
    const renderer = await (await browser.newPage()).evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return 'no WebGL at all';
      const names = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    });
    if (/swiftshader|llvmpipe|software|no WebGL/i.test(renderer)) {
      throw new Error(
        `A render node was found, but Chrome draws with «${renderer}» — on the processor.\n`
        + `${browsersAtOnce} browsers at once are only safe where the card draws them: they would take\n`
        + 'frames from each other and fail the checks that measure a gesture in frames.\n'
        + 'Run with E2E_GPU=0 for the software suite (one browser at a time), or fix the driver.',
      );
    }
  } finally {
    await browser.close();
  }
}
