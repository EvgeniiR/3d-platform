import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures';
import {
  chooseMethod,
  expectMethod,
  expectOpenedTask,
  libraryButton,
  libraryDialog,
  nextFrames,
  openWalkthrough,
  stepRows,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
} from './helpers';

const evidence = '.runs/walkthrough/2026-09-13-school-kernel4';
for (const profile of ['desktop', 'touch-board'] as const) {
  test.describe(profile, () => {
    test.use({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: profile === 'touch-board' ? 2 : 1,
      hasTouch: profile === 'touch-board',
    });
    test('the isosceles area argument displays its midpoint and auxiliary altitude only with the relevant step', async ({ page }) => {
      if (profile === 'touch-board') await useCoarsePointer(page);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('/');
      await waitForScene(page);
      await libraryButton(page).click();
      const library = libraryDialog(page);
      await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
      await library.getByRole('button', { name: 'Все задачи' }).click();
      await library.getByLabel('Фигура в задачнике', { exact: true }).selectOption('triangular-prism');
      await library.locator('.library-item').filter({ hasText: 'расстояние до диагонали боковой грани' }).click();
      await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
      // The method the task carries lands with the task, and overwrites one chosen earlier
      // (see e2e/school-angles.spec.ts): wait for the name before answering the panel.
      await expectOpenedTask(page, /расстояние до диагонали боковой грани/);
      await chooseMethod(page, 'synthetic');
      await openWalkthrough(page);
      await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      const altitude = stepRows(page, 'Высота через площадь равнобедренного треугольника');
      await altitude.locator('button.step').click();
      await expect(page.locator('.scene-label--cue').filter({ hasText: /^M$/ })).toBeVisible();
      await expect(page.locator('.scene-label--cue').filter({ hasText: 'C₁M' })).toBeVisible();
      await expect(altitude.locator('.katex-error')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await page.waitForSelector('.viewport canvas');
      await nextFrames(page);
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/${profile}-isosceles-altitude-hidden-answer.png` });
      await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
      await expect(page.locator('.answer__value')).toBeVisible();
      await nextFrames(page);
      await page.screenshot({ path: `${evidence}/${profile}-isosceles-altitude-answer.png` });
      await page.locator('.step').first().click();
      await expect(page.locator('.scene-label--cue').filter({ hasText: /^M$/ })).toHaveCount(0);
      await altitude.locator('button.step').click();
      await expect(page.locator('.scene-label--cue').filter({ hasText: /^M$/ })).toBeVisible();
      await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await chooseMethod(page, 'coordinate');
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await chooseMethod(page, 'synthetic');
      await waitForStoredWork(page);
      await page.reload();
      await page.waitForSelector('.viewport canvas');
      await expectMethod(page, 'synthetic');
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });
}
