import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import {
  addPointByCoords,
  chooseMethod,
  expectMethod,
  nextFrames,
  openStep,
  openTaskbookTask,
  openWalkthrough,
  stepRows,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';
const evidence = '.runs/walkthrough/2026-09-13-school-kernel6';
async function snapshot(page: Page, file: string) {
  await expect(page.locator('.katex-error')).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator('.walkthrough__lines .formula--block')
        .evaluateAll((nodes) => nodes.every((node) => node.scrollWidth <= node.clientWidth + 1)),
    )
    .toBe(true);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
  mkdirSync(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/${file}.png` });
}
for (const profile of ['desktop', 'touch-board'] as const)
  test.describe(profile, () => {
    test.setTimeout(90000);
    test.use({
      viewport: { width: 1920, height: 1080 },
      hasTouch: profile === 'touch-board',
      deviceScaleFactor: profile === 'touch-board' ? 2 : 1,
    });
    for (const [title, figure, stepTitle, label, file] of [
      ['Треугольная призма: диагональ грани и противоположное ребро', 'triangular-prism', 'Косинус угла', 'CB', 'line-angle'],
      ['Параллелепипед: наклон плоскости через ребро', 'box', 'Косинус угла между плоскостями', '−n₂', 'plane-angle'],
    ])
      test(`coordinate ${file} comparison draws the correct rays and resets disclosure`, async ({ page }) => {
        if (profile === 'touch-board') await useCoarsePointer(page);
        await page.goto('/');
        await waitForScene(page);
        await openTaskbookTask(page, title, { figure });
        await chooseMethod(page, 'coordinate');
        await openWalkthrough(page);
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        const step = await openStep(page, new RegExp(`^${stepTitle}$`));
        await expect(step).toContainText('противоположн');
        await expect(page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${label}$`) })).toBeVisible();
        await expect(page.locator('.scene-label--cue').filter({ hasText: 'φ' })).toBeVisible();
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await snapshot(page, `${profile}-coordinate-${file}`);
        await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
        const answer = await page.locator('.answer__value').textContent();
        await chooseMethod(page, 'synthetic');
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
        expect(await page.locator('.answer__value').textContent()).toBe(answer);
        await chooseMethod(page, 'coordinate');
        await waitForStoredWork(page);
        await page.reload();
        await page.waitForSelector('.viewport canvas');
        // The walkthrough returns once the saved progress is validated, and the task panel under it
        // is replaced at that moment: nothing is pressed before the card is there.
        await expect(walkthroughCard(page)).toBeVisible();
        await expectMethod(page, 'coordinate');
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      });
    /*
     * A step is addressed by its base title, with the distinguishing suffix optional.
     *
     * When one solution states the same theorem about two objects, `distinguishRepeatedTitles`
     * appends the object each step produces — «Высота равнобедренного треугольника — C₁H₁» beside
     * «— AH₁» — so an anchored match on the bare title finds nothing the moment a second step
     * joins it. Matching `base` or `base — object` holds either way, and every step under one base
     * title is checked instead of whichever happens to come first.
     */
    for (const [title, figure, names, frames, file] of [
      [
        'Куб: угол между плоскостями ABC и BDC₁',
        'cube',
        ['H'],
        [
          ['Середина отрезка BD', ['H₁']],
          ['Длины отрезков CH₁', ['H₁']],
        ],
        'cube-namespace',
      ],
      [
        'Тетраэдр: высота правильного тетраэдра',
        'tetrahedron',
        ['H', 'O'],
        [
          ['Середина отрезка BC', ['H₁']],
          ['Перпендикулярные направления DO₁ и AO₁', ['O₁', 'H₁']],
        ],
        'tetrahedron-namespace',
      ],
    ] as const)
      test(`school ${file} keeps user names distinct on the shared drawing`, async ({ page }) => {
        if (profile === 'touch-board') await useCoarsePointer(page);
        await page.goto('/');
        await waitForScene(page);
        await openTaskbookTask(page, title, { figure });
        for (const name of names) {
          await addPointByCoords(page, String([...names].indexOf(name) + 1), '1', '1');
          await page.getByTestId('point-row').last().click();
          const field = page.getByRole('textbox', { name: /^Имя точки / });
          await field.fill(name);
          await field.blur();
        }
        await chooseMethod(page, 'synthetic');
        await openWalkthrough(page);
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        const cue = (name: string) => page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${name}$`) });
        const titled = (base: string) => stepRows(page, new RegExp(`^${base}(?: — .+)?$`));
        for (const [stepTitle, generated] of frames) {
          const step = titled(stepTitle);
          await expect(step.first()).toBeVisible();
          for (let index = 0; index < (await step.count()); index++) {
            await step.nth(index).locator('button.step').click();
            // The teacher's own names stay on the drawing, and no cue of the proof wears one of them.
            for (const name of names) {
              await expect(page.locator('.viewport-labels .scene-label__name').getByText(name, { exact: true })).toBeVisible();
              await expect(cue(name)).toHaveCount(0);
            }
            for (const name of generated) await expect(cue(name)).toBeVisible();
          }
        }
        await titled(frames[0][0]).first().locator('button.step').click();
        for (const name of frames[0][1]) await expect(cue(name)).toBeVisible();
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await snapshot(page, `${profile}-${file}`);
        await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        for (const name of names)
          await expect(page.locator('.viewport-labels .scene-label__name').getByText(name, { exact: true })).toBeVisible();
      });
  });
