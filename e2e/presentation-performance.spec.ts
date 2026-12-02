import { chromium, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The cost of a frame of a presentation, sampled on a running page at 1080p: how long the browser
 * takes from one frame to the next while the air, the copper and the sheet are all on screen, with
 * the frame rate uncapped, since behind vsync every frame reads as the refresh of the display.
 * Measured, not judged: a number of this machine says little about a school laptop, so it goes to
 * the report, and only a page that stops producing frames fails. Run through
 * `playwright.performance.config.ts`.
 */

/** From the press into the step `shadow` to where the light is on the cube, and how long to sample there. */
const LIGHT_ARRIVED_MS = 6000;
const SAMPLE_MS = 3000;
const UNCAPPED = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];
const CARD = ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'];
const SOFTWARE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

interface Cost {
  readonly renderer: string;
  /** The sustained cost: the browser queues frames in bursts, so a single gap tells less than the whole window. */
  readonly mean: number;
  readonly median: number;
  readonly p95: number;
  readonly frames: number;
}

async function costOf(page: Page, query: string): Promise<Cost> {
  await page.goto(`/${query}#presentation=projection`);
  await expect(page.locator('.present__title')).toHaveAttribute('data-rest', 'true');
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  return page.evaluate(
    ({ after, during }) =>
      new Promise<Cost>((done) => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        const renderer = info ? String(gl?.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
        const times: number[] = [];
        const tick = (now: number) => {
          times.push(now);
          if (now - times[0] < during) {
            requestAnimationFrame(tick);
            return;
          }
          const gaps = times
            .slice(1)
            .map((time, i) => time - times[i])
            .sort((a, b) => a - b);
          done({
            renderer,
            mean: (times[times.length - 1] - times[0]) / gaps.length,
            median: gaps[Math.floor(gaps.length / 2)],
            p95: gaps[Math.floor(gaps.length * 0.95)],
            frames: gaps.length,
          });
        };
        setTimeout(() => requestAnimationFrame(tick), after);
      }),
    { after: LIGHT_ARRIVED_MS, during: SAMPLE_MS },
  );
}

for (const [where, args] of [
  ['on a card', CARD],
  ['in software', SOFTWARE],
] as const) {
  for (const [tier, query] of [
    ['full', '?low=0'],
    ['cheap', '?low=1'],
  ] as const) {
    test(`the ${tier} tier ${where}`, async ({ baseURL }) => {
      test.setTimeout(120_000);
      // Launch options force a worker of their own, so this browser is opened here rather than by `use`.
      const browser = await chromium.launch({ args: [...args, ...UNCAPPED] });
      const page = await browser.newPage({ baseURL, viewport: { width: 1920, height: 1080 } });
      const cost = await costOf(page, query);
      await browser.close();
      console.log(`frame cost, ${tier} tier ${where}: ${JSON.stringify(cost)}`);
      expect(cost.frames).toBeGreaterThan(1);
    });
  }
}
