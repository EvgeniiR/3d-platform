import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import {
  chooseCameraView,
  chooseMethod,
  dragScene,
  nextFrames,
  openTaskbookTask,
  openWalkthrough,
  stepRows,
  useCoarsePointer,
  waitForScene,
  walkthroughEntry,
} from './helpers';
async function openTask(page: Page, title: string, figure: string) {
  await openTaskbookTask(page, title, { figure });
  await expect(walkthroughEntry(page)).toBeVisible();
}

/**
 * Where a vertex stands on screen, once the camera has stopped moving.
 *
 * The orbit is damped, so the camera keeps easing for a while after the teacher lets go:
 * a reading taken a fixed number of frames later is a reading of that tail, and comparing
 * two of them measures the damping rather than the rule. Here the sample is taken twice
 * and accepted only when it repeats. The wait is generous because the tail is longer on
 * the board profile, where every frame carries twice the pixels.
 */
async function restingLabel(page: Page, name: string): Promise<[number, number]> {
  const read = () => page.locator(`[data-point-label="${name}"]`).evaluate((node) => (node as HTMLElement).style.transform);
  let last = '';
  await expect
    .poll(
      async () => {
        const now = await read();
        const same = now !== '' && now === last;
        last = now;
        return same;
      },
      { timeout: 20000, intervals: [120, 120, 250, 250, 500] },
    )
    .toBe(true);
  const at = /translate\((-?[\d.]+)px, *(-?[\d.]+)px\)\s*$/.exec(last);
  if (!at) throw new Error(`could not parse the label position: «${last}»`);
  return [Number(at[1]), Number(at[2])];
}

/**
 * How far the drawing moved, in screen pixels.
 *
 * The camera is damped, so «осталось на месте» is a distance and not an equality: a rest
 * reached from two directions differs in the third decimal of a pixel, which no one can
 * see and which an exact comparison would call a moved camera.
 */
const moved = (one: readonly [number, number], two: readonly [number, number]): number => Math.hypot(one[0] - two[0], one[1] - two[1]);

for (const profile of ['desktop', 'touch-board'] as const)
  test.describe(profile, () => {
    test.use({
      viewport: { width: 1920, height: 1080 },
      hasTouch: profile === 'touch-board',
      deviceScaleFactor: profile === 'touch-board' ? 2 : 1,
    });
    test('selecting a real vertex without orbit still prepares the first solution frame', async ({ page }) => {
      if (profile === 'touch-board') await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      await openTask(page, 'Треугольная призма: диагональ грани и противоположное ребро', 'triangular-prism');
      await chooseMethod(page, 'synthetic');
      const canvas = page.locator('.viewport canvas'),
        box = await canvas.boundingBox(),
        label = await page.locator('[data-point-label="A1"]').boundingBox();
      if (!box || !label) throw new Error('Missing vertex anchor');
      const x = label.x + label.width / 2,
        y = label.y + label.height / 2,
        dx = box.x + box.width / 2 - x,
        dy = box.y + box.height / 2 - y,
        length = Math.hypot(dx, dy);
      let selected = false;
      for (let shift = 0; shift <= 48; shift += 4) {
        const px = x + (dx / length) * shift,
          py = y + (dy / length) * shift;
        await page.mouse.move(px, py);
        await nextFrames(page);
        const readout = page.locator('.scene-readout__name');
        if ((await readout.count()) && (await readout.first().textContent()) === 'A₁') {
          if (profile === 'touch-board') await page.touchscreen.tap(px, py);
          else await page.mouse.click(px, py);
          selected = true;
          break;
        }
      }
      expect(selected).toBe(true);
      await nextFrames(page, 30);
      await openWalkthrough(page);
      await nextFrames(page, 30);
      /*
       * Choosing an object is not a camera instruction, so the solution still prepares its
       * own frame — and the drawing is therefore already fitted: «вписать» right after it
       * moves nothing. Comparing the camera before and after «Разбор решения» would not say this:
       * a prepared frame that happens to equal the one on screen is a correct outcome, and
       * for this task it is the usual one. The other half of the rule — that an orbit does
       * win — is the test below.
       */
      const prepared = await restingLabel(page, 'A1');
      await chooseCameraView(page, 'вписать');
      expect(moved(await restingLabel(page, 'A1'), prepared)).toBeLessThan(1);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      await page.locator('.step').last().click();
      const evidence = '.runs/walkthrough/2026-09-13-school-notation-framing';
      mkdirSync(evidence, { recursive: true });
      await page.waitForSelector('.viewport canvas');
      await nextFrames(page, 30);
      await expect(page.locator('.katex-error')).toHaveCount(0);
      await expect
        .poll(() =>
          page
            .locator('.walkthrough__lines .formula--block')
            .evaluateAll((nodes) => nodes.every((node) => node.scrollWidth <= node.clientWidth + 1)),
        )
        .toBe(true);
      await page.screenshot({ path: `${evidence}/${profile}-synthetic-default.png` });
      await chooseCameraView(page, 'вписать');
      await nextFrames(page, 30);
      await page.screenshot({ path: `${evidence}/${profile}-synthetic-fit.png` });
    });
    /**
     * The other half of the same rule: a camera the teacher turned is theirs. Solving does
     * not take it back, and the drawing is then no longer fitted — so «вписать» has
     * somewhere to move it, which is exactly what it must not have in the test above.
     */
    test('a camera the teacher turned survives the solution', async ({ page }) => {
      if (profile === 'touch-board') await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      await openTask(page, 'Треугольная призма: диагональ грани и противоположное ребро', 'triangular-prism');
      await chooseMethod(page, 'synthetic');
      await dragScene(page, [0.7, 0.3], [0.45, 0.55]);
      const centredAnchor = async (): Promise<[number, number]> => {
        const anchor = await restingLabel(page, 'A1');
        const frame = await page.locator('.viewport canvas').boundingBox();
        if (!frame) throw new Error('Missing scene canvas');
        // Label transforms are canvas-local: a wider Solution panel moves the canvas centre.
        return [anchor[0] - frame.width / 2, anchor[1] - frame.height / 2];
      };
      const turned = await centredAnchor();
      await openWalkthrough(page);
      await nextFrames(page, 30);
      // At this landscape size the vertical field of view still limits the reach. Removing
      // only the changed canvas origin preserves the same tight camera/zoom/pan comparison.
      expect(moved(await centredAnchor(), turned)).toBeLessThan(4);
      await chooseCameraView(page, 'вписать');
      expect(moved(await centredAnchor(), turned)).toBeGreaterThan(20);
    });

    test('the grouped coordinate norm is readable as complete squared-component lines', async ({ page }) => {
      if (profile === 'touch-board') await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      await openTask(page, 'Треугольная призма: диагональ грани и противоположное ребро', 'triangular-prism');
      await chooseMethod(page, 'coordinate');
      await openWalkthrough(page);
      await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      const step = stepRows(page, /^Длины векторов$/);
      await step.locator('button.step').click();
      await expect
        .poll(async () => (await step.locator('annotation').allTextContents()).join(' '))
        .toContain('\\left(3\\sqrt{3}\\right)^2');
      await expect
        .poll(() => step.locator('.formula--block').evaluateAll((nodes) => nodes.every((node) => node.scrollWidth <= node.clientWidth + 1)))
        .toBe(true);
      await page.waitForSelector('.viewport canvas');
      await nextFrames(page, 30);
      await expect(page.locator('.katex-error')).toHaveCount(0);
      const evidence = '.runs/walkthrough/2026-09-13-school-notation-framing';
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/${profile}-grouped-norm.png` });
      await step.screenshot({ path: `${evidence}/${profile}-grouped-norm-detail.png` });
    });
    test('the Heron formula and evaluated result remain entirely readable', async ({ page }) => {
      if (profile === 'touch-board') await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      await openTask(page, 'Прямоугольный параллелепипед: плоскость через концы трёх рёбер', 'box');
      await chooseMethod(page, 'volume');
      await openWalkthrough(page);
      await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      const step = stepRows(page, /^площадь треугольника BDA₁$/i).last();
      await step.locator('button.step').click();
      // Heron's formula in the form 16S² = 2xy + 2yz + 2zx − x² − y² − z², evaluated to S² = 936 (= 36 · 26), which the
      // distance step then uses squared.
      await expect.poll(async () => (await step.locator('annotation').allTextContents()).join(' ')).toContain('=14976');
      await expect
        .poll(async () => (await step.locator('annotation').allTextContents()).join(' '))
        .toContain('16\\cdot \\left(S_{BDA_{1}}\\right)^2=2\\cdot');
      await expect
        .poll(async () => (await step.locator('annotation').allTextContents()).join(' '))
        .toMatch(/S_\{BDA_\{1\}\}.*(?:\^2|\^\{2\}).*=14976:16=936/);
      await expect
        .poll(() =>
          page
            .locator('.walkthrough__lines .formula--block')
            .evaluateAll((nodes) => nodes.every((node) => node.scrollWidth <= node.clientWidth + 1)),
        )
        .toBe(true);
      await page.waitForSelector('.viewport canvas');
      await nextFrames(page, 30);
      await expect(page.locator('.katex-error')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      const evidence = '.runs/walkthrough/2026-09-13-school-notation-framing';
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/${profile}-heron.png` });
      await step.screenshot({ path: `${evidence}/${profile}-heron-detail.png` });
    });
  });
