import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import {
  chooseCameraView,
  chooseMethod,
  expectMethod,
  expectOpenedTask,
  libraryButton,
  nextFrames,
  openTaskbookTask,
  openWalkthrough,
  stepRows,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
  walkthroughEntry,
} from './helpers';
const evidence = '.runs/walkthrough/2026-09-13-school-notation-framing';
async function openTask(page: Page, title: string, figure: string) {
  await openTaskbookTask(page, title, { figure });
  await expect(walkthroughEntry(page)).toBeVisible();
}

const title = 'Треугольная призма: диагональ грани и противоположное ребро';
async function anchors(page: Page) {
  await nextFrames(page, 30);
  return page
    .locator('[data-point-label]')
    .evaluateAll((nodes) =>
      nodes.map((node) => ({ id: (node as HTMLElement).dataset.pointLabel, transform: (node as HTMLElement).style.transform })),
    );
}
function expectSameCamera(actual: Awaited<ReturnType<typeof anchors>>, expected: Awaited<ReturnType<typeof anchors>>, tolerance = 0.05) {
  expect(actual.map((point) => point.id)).toEqual(expected.map((point) => point.id));
  for (let i = 0; i < actual.length; i++) {
    const coordinates = (text: string) => [...text.matchAll(/(-?[\d.]+)px/g)].map((match) => Number(match[1]));
    const before = coordinates(expected[i].transform),
      after = coordinates(actual[i].transform);
    expect(after.length).toBe(before.length);
    // OrbitControls damping can finish by thousandths of a CSS pixel after a gesture.
    for (let j = 0; j < after.length; j++) expect(Math.abs(after[j] - before[j])).toBeLessThan(tolerance);
  }
}
/** Only the canvas origin changes while both frames remain landscape and retain vertical reach. */
function relativeToCanvasCentre(points: Awaited<ReturnType<typeof anchors>>, frame: { width: number; height: number }) {
  // CameraRig.setAspect preserves the limiting frame reach. In this 1920×1080 fixture
  // both canvases are landscape, so vertical FOV remains limiting and its scale is unchanged.
  expect(frame.width, "the camera-origin oracle retains the fixture's landscape reach").toBeGreaterThanOrEqual(frame.height);
  return points.map((point) => {
    const at = [...point.transform.matchAll(/(-?[\d.]+)px/g)].map((match) => Number(match[1]));
    if (at.length !== 2) throw new Error(`Point ${point.id} has no canvas-local projected anchor`);
    return { ...point, transform: `translate(${at[0] - frame.width / 2}px, ${at[1] - frame.height / 2}px)` };
  });
}

async function capture(page: Page, file: string) {
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
  await expect(page.locator('.katex-error')).toHaveCount(0);
  mkdirSync(evidence, { recursive: true });
  const runtime = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    dpr: devicePixelRatio,
    coarse: matchMedia('(pointer: coarse)').matches,
    fine: matchMedia('(pointer: fine)').matches,
    anyCoarse: matchMedia('(any-pointer: coarse)').matches,
    maxTouchPoints: navigator.maxTouchPoints,
  }));
  writeFileSync(`${evidence}/${file}-runtime.json`, JSON.stringify(runtime, null, 2));
  await page.screenshot({ path: `${evidence}/${file}.png` });
}
async function angleStep(page: Page) {
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await stepRows(page, /^Косинус угла$/)
    .locator('button.step')
    .click();
  await expect(page.locator('.scene-label--cue').filter({ hasText: /^CB$/ })).toBeVisible();
}
for (const profile of ['desktop', 'touch-board'] as const)
  test.describe(profile, () => {
    test.setTimeout(90000);
    test.use({
      viewport: { width: 1920, height: 1080 },
      hasTouch: profile === 'touch-board',
      deviceScaleFactor: profile === 'touch-board' ? 2 : 1,
    });
    test('prepared default and explicit fit show the full translated vector without reveal camera jumps', async ({ page, browser }) => {
      if (profile === 'touch-board') await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      await openTask(page, title, 'triangular-prism');
      await chooseMethod(page, 'coordinate');
      const untouched = await anchors(page);
      const initial = await page.locator('.viewport canvas').boundingBox();
      await page.mouse.click(initial!.x + initial!.width * 0.88, initial!.y + initial!.height * 0.18);
      await openWalkthrough(page);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      expect(await anchors(page)).not.toEqual(untouched);
      const prepared = await anchors(page);
      await angleStep(page);
      expectSameCamera(await anchors(page), prepared);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await capture(page, `${profile}-default-vector`);
      const canvas = page.locator('.viewport canvas'),
        box = await canvas.boundingBox();
      expect(box).not.toBeNull();
      for (const [dx, dy] of [
        [23, 28],
        [35, 40],
        [47, 52],
      ]) {
        await chooseCameraView(page, 'вписать');
        await page.mouse.move(box!.x + box!.width * 0.6, box!.y + box!.height * 0.5);
        await page.mouse.down();
        await page.mouse.move(box!.x + box!.width * 0.6 + dx, box!.y + box!.height * 0.5 + dy, { steps: 8 });
        await page.mouse.up();
        await nextFrames(page, 40);
        await capture(page, `${profile}-adjacent-${dx}-${dy}`);
      }
      await chooseCameraView(page, 'вписать');
      await capture(page, `${profile}-fit-vector`);
      const fit = await anchors(page);
      await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
      expectSameCamera(await anchors(page), fit);
      await chooseMethod(page, 'synthetic');
      expectSameCamera(await anchors(page), fit);
      await chooseMethod(page, 'coordinate');
      expectSameCamera(await anchors(page), fit);
      await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      const lengths = stepRows(page, /^Длины векторов$/);
      await lengths.locator('button.step').click();
      await expect
        .poll(async () => (await lengths.locator('annotation').allTextContents()).join(' '))
        .toContain('\\left(3\\sqrt{3}\\right)^2');
      await capture(page, `${profile}-grouped-norm`);
      await waitForStoredWork(page);
      await page.reload();
      await page.waitForSelector('.viewport canvas');
      // The saved step returns after the proof is validated again: the same step in focus with its own
      // cues, and the answer still hidden.
      const restored = stepRows(page, /^Длины векторов$/);
      await expect(restored.locator('button.step')).toHaveAttribute('aria-current', 'step');
      await expect(page.locator('.scene-label--cue').filter({ hasText: /^AB₁$/ })).toBeVisible();
      await expect(page.locator('.scene-label--cue').filter({ hasText: /^BC$/ })).toBeVisible();
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await expect(page.getByTestId('walkthrough').locator('.answer__hidden')).toBeVisible();
      await expectMethod(page, 'coordinate');
      if (profile === 'desktop') {
        await libraryButton(page).click();
        await page.getByRole('button', { name: 'Скачать архив', exact: true }).click();
        const downloadEvent = page.waitForEvent('download');
        await page.getByRole('dialog', { name: 'Экспорт файлом' }).getByRole('button', { name: 'Текущая задача', exact: true }).click();
        const path = await (await downloadEvent).path();
        if (!path) throw new Error('Missing exported lesson');
        const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
        const recipient = await context.newPage();
        await recipient.goto('/');
        await waitForScene(recipient);
        await libraryButton(recipient).click();
        const chooser = recipient.waitForEvent('filechooser');
        await recipient.getByRole('button', { name: 'Открыть файл', exact: true }).click();
        await (await chooser).setFiles(path);
        await expectOpenedTask(recipient, title);
        // The file carries the saved step, not the answer: the same step returns once the proof is validated.
        await expect(stepRows(recipient, /^Длины векторов$/).locator('button.step')).toHaveAttribute('aria-current', 'step');
        await expect(recipient.locator('.scene-label--cue').filter({ hasText: /^AB₁$/ })).toBeVisible();
        await expect(recipient.locator('.answer__value')).toHaveCount(0);
        await expect(recipient.getByTestId('walkthrough').locator('.answer__hidden')).toBeVisible();
        await expectMethod(recipient, 'coordinate');
        await context.close();
      }
    });
    for (const action of ['preset', 'orbit', 'zoom', 'pan'] as const) {
      test(`explicit ${action} before solving preserves teacher camera intent`, async ({ page }) => {
        if (profile === 'touch-board') await useCoarsePointer(page);
        await page.goto('/');
        await waitForScene(page);
        await openTask(page, title, 'triangular-prism');
        await chooseMethod(page, 'coordinate');
        if (action === 'preset') {
          await chooseCameraView(page, 'спереди');
        } else {
          const box = (await page.locator('.viewport canvas').boundingBox())!;
          const x = box.x + box.width * 0.88,
            y = box.y + box.height * 0.18;
          await page.mouse.move(x, y);
          if (action === 'zoom') await page.mouse.wheel(0, 100);
          else {
            const button = action === 'pan' ? 'right' : 'left';
            await page.mouse.down({ button });
            await page.mouse.move(x + 38, y + 25, { steps: 8 });
            await page.mouse.up({ button });
          }
        }
        await nextFrames(page, 60);
        const chosen = await anchors(page);
        const chosenCanvas = await page.locator('.viewport canvas').boundingBox();
        if (!chosenCanvas) throw new Error('Missing scene canvas before the walkthrough');
        await openWalkthrough(page);
        // Compare every projected point in the same camera-centred frame. The wider Solution
        // panel changes the canvas origin, but cannot erase the teacher's orbit, zoom or pan.
        const entered = await anchors(page);
        const enteredCanvas = await page.locator('.viewport canvas').boundingBox();
        if (!enteredCanvas) throw new Error('Missing scene canvas inside the walkthrough');
        expect(enteredCanvas.height).toBe(chosenCanvas.height);
        expectSameCamera(relativeToCanvasCentre(entered, enteredCanvas), relativeToCanvasCentre(chosen, chosenCanvas), 4);
        await angleStep(page);
        // After entry the canvas is unchanged: retain the original tight raw-anchor check.
        expectSameCamera(await anchors(page), entered);
      });
    }
  });
