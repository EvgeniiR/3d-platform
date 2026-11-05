import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures';
import {
  chooseMethod,
  expectMethod,
  exitWalkthrough,
  expectOpenedTask,
  libraryButton,
  libraryDialog,
  nextFrames,
  openWalkthrough,
  stepRows,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
  walkthroughEntry,
} from './helpers';

const evidence = '.runs/walkthrough/2026-09-13-school-kernel3';
for (const profile of ['desktop', 'touch-board'] as const) {
  test.describe(profile, () => {
    test.use({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: profile === 'touch-board' ? 2 : 1,
      hasTouch: profile === 'touch-board',
    });
    for (const [label, title] of [
      ['acute-planes', 'Куб: угол между плоскостями ABC и BDC₁'],
      ['obtuse-dihedral', 'Октаэдр: тупой внутренний двугранный угол'],
    ])
      test(`the displayed ${label} agrees with the school angle and survives lesson reload`, async ({ page }) => {
        if (profile === 'touch-board') await useCoarsePointer(page);
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto('/');
        await waitForScene(page);
        await libraryButton(page).click();
        const library = libraryDialog(page);
        await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
        await library.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
        if (label === 'obtuse-dihedral') await library.getByLabel('Фигура в задачнике', { exact: true }).selectOption('octahedron');
        await library.locator('.library-item').filter({ hasText: title }).click();
        await library.getByRole('button', { name: 'Открыть копию', exact: true }).click();
        // The task arrives after its own writes to the store, and it brings a solution method
        // with it: a method chosen before it lands is overwritten by the one the task carries,
        // and the steps that follow are then the other method's. The name is the task saying
        // it is on the board.
        await expectOpenedTask(page, title);
        await chooseMethod(page, 'synthetic');
        await openWalkthrough(page);
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        // The step that answers the angle: the angle between the planes of the cube, or the linear angle
        // of the dihedral angle of the octahedron, where the cosine is read from the triangle.
        const goalTitle = label === 'acute-planes' ? /^угол между плоскостями \(ABC\) и \(BDC₁\)$/iu : /^двугранный угол при ребре AB$/iu;
        const angleStep = stepRows(page, goalTitle);
        await expect(angleStep).toHaveCount(1);
        await angleStep.locator('button.step').click();
        await expect(angleStep.locator('button.step')).toHaveAttribute('aria-pressed', 'true');
        await expect(angleStep.locator('button.step')).toHaveAttribute('aria-current', 'step');
        await expect
          .poll(() =>
            angleStep.locator('.formula--block').evaluateAll((nodes) => nodes.every((node) => node.scrollWidth <= node.clientWidth + 1)),
          )
          .toBe(true);
        await expect(angleStep.locator('.katex-error')).toHaveCount(0);
        await expect(page.locator('.answer__value')).toHaveCount(0);
        // The angle the row reads is marked on the drawing by its own rays.
        await expect(page.locator('.scene-label--cue').filter({ hasText: /^∠/ })).toBeVisible();
        await page.waitForSelector('.viewport canvas');
        await nextFrames(page);
        mkdirSync(evidence, { recursive: true });
        await page.screenshot({ path: `${evidence}/${profile}-${label}-hidden-answer.png` });
        await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
        await expect(page.locator('.answer__value')).toBeVisible();
        await nextFrames(page);
        await page.screenshot({ path: `${evidence}/${profile}-${label}-answer.png` });
        await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await chooseMethod(page, 'coordinate');
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await chooseMethod(page, 'synthetic');
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await waitForStoredWork(page);
        await page.reload();
        await page.waitForSelector('.viewport canvas');
        await expect
          .poll(() => page.locator('.viewport-labels .scene-label__name').count())
          .toBeGreaterThanOrEqual(label === 'obtuse-dihedral' ? 6 : 8);
        // The saved walkthrough comes back open at its saved step, its answer still hidden, once the
        // saved progress has been validated; the task panel under it is replaced at that moment, so
        // nothing is pressed before the card is there. Leaving it returns the single entry press.
        await expect(walkthroughCard(page)).toBeVisible();
        await expectMethod(page, 'synthetic');
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await expect(page.locator('.answer__hidden')).toBeVisible();
        await exitWalkthrough(page);
        await expect(walkthroughEntry(page)).toBeEnabled();
        expect(errors).toEqual([]);
      });
  });
}
