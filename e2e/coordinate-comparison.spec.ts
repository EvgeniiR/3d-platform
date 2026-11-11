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
  openWorkPanel,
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
      ['Прямоугольный параллелепипед: наклон плоскости через ребро', 'box', 'Косинус угла между плоскостями', '−n₂', 'plane-angle'],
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
    // Follow the actual checked point introductions through every displayed paragraph;
    // teacher-authored names and generated auxiliary names remain distinct after reload.
    for (const [title, figure, names, file] of [
      ['Куб: угол между плоскостями ABC и BDC₁', 'cube', ['H'], 'cube-namespace'],
      ['Тетраэдр: высота правильного тетраэдра', 'tetrahedron', ['H', 'O'], 'tetrahedron-namespace'],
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
        const originalNames = new Set(await page.locator('.viewport-labels .scene-label__name').allTextContents());
        await chooseMethod(page, 'synthetic');
        await openWalkthrough(page);
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        const rows = stepRows(page);
        const titles = await rows.locator('.step__title').allTextContents();
        const introductions: { index: number; name: string }[] = [];
        const observedLabels: string[][] = [];
        for (let index = 0; index < titles.length; index++) {
          await rows.nth(index).locator('button.step').click();
          await nextFrames(page);
          const note = await walkthroughCard(page).getByTestId('walkthrough-step').locator('.step__note').innerText();
          for (const match of note.matchAll(
            /(?:Пусть ([A-Z][₀-₉]*) — середина отрезка [A-Z][₀-₉]*[A-Z][₀-₉]*|Отметим точку ([A-Z][₀-₉]*) на отрезке [A-Z][₀-₉]*[A-Z][₀-₉]*)/g,
          )) {
            const name = match[1] ?? match[2];
            if (!originalNames.has(name)) introductions.push({ index, name });
          }
          observedLabels.push(await page.locator('.scene-label--cue').allTextContents());
        }
        for (const point of introductions)
          for (const earlier of observedLabels.slice(0, point.index)) expect(earlier).not.toContain(point.name);
        expect(introductions.length, 'the checked school proof introduces an actual auxiliary point').toBeGreaterThan(0);
        expect(new Set(introductions.map((point) => point.name)).size).toBe(introductions.length);
        for (const point of introductions) expect(names as readonly string[]).not.toContain(point.name);
        const cue = (name: string) => page.locator('.scene-label--cue').getByText(name, { exact: true });
        const assertAuthoredNames = async () => {
          for (const name of names) {
            await expect(page.locator('.viewport-labels .scene-label__name').getByText(name, { exact: true })).toBeVisible();
            await expect(cue(name)).toHaveCount(0);
          }
        };
        for (let index = 0; index < titles.length; index++) {
          await rows.nth(index).locator('button.step').click();
          await assertAuthoredNames();
          for (const point of introductions.filter((point) => point.index === index)) await expect(cue(point.name)).toBeVisible();
        }
        const first = introductions[0];
        await rows.nth(first.index).locator('button.step').click();
        await expect(cue(first.name)).toBeVisible();
        await waitForStoredWork(page);
        await page.reload();
        await waitForScene(page, true, [...originalNames]);
        await openWorkPanel(page, 'solution');
        await expect(walkthroughCard(page)).toBeVisible();
        await expect.poll(() => stepRows(page).locator('.step__title').allTextContents()).toEqual(titles);
        await stepRows(page).nth(first.index).locator('button.step').click();
        await assertAuthoredNames();
        await expect(cue(first.name)).toBeVisible();
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await snapshot(page, `${profile}-${file}`);
        await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        for (const name of names)
          await expect(page.locator('.viewport-labels .scene-label__name').getByText(name, { exact: true })).toBeVisible();
      });
  });
