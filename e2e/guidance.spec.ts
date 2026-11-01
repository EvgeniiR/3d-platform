import {
  chooseDrawingTool,
  chooseTaughtValue,
  nextFrames,
  waitForScene,
  useCoarsePointer,
  touchDrag,
} from './helpers';
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { buildSection } from './practiceRoute';

const cue = (page: Page) => page.locator('.practice-callout');
async function begin(page: Page) {
  await page.goto('/');
  await waitForScene(page, false);
  await page.getByRole('button', { name: 'Начать знакомство', exact: true }).click();
  await page.getByRole('button', { name: 'Изменить фигуру', exact: true }).click();
  await chooseTaughtValue(page, 'Заготовка фигуры', 'box');
  await chooseDrawingTool(page, /^Построить отрезок/);
  await expect(cue(page)).toHaveAttribute('data-subaction', '1:endpoint:');
}
async function safe(page: Page) {
  await nextFrames(page, 3);
  const report = await cue(page).evaluate((element) => {
    const a = element.getBoundingClientRect();
    const overlaps = (b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        '.practice-target,.practice-point-target,.center-tabs__camera,[data-practice-target="cancel-segment"]',
      ),
    ].filter((el) => el.getClientRects().length && !el.hidden && !el.closest('[inert]'));
    const coach = element.closest('.practice-guide')!.getBoundingClientRect();
    const progress = document.querySelector('.practice-guide__progress')!.getBoundingClientRect();
    const restart = document.querySelector('.practice-guide__footer button')!.getBoundingClientRect();
    return {
      left: a.left,
      right: a.right,
      bottom: a.bottom,
      top: a.top,
      canvas: overlaps(document.querySelector('.viewport canvas')!.getBoundingClientRect()),
      controls: controls.filter((el) => overlaps(el.getBoundingClientRect())).map((el) => el.className),
      width: innerWidth,
      height: innerHeight,
      clipped: a.bottom > coach.bottom || a.top < coach.top,
      restartOverlapsProgress:
        restart.left < progress.right && restart.right > progress.left && restart.top < progress.bottom && restart.bottom > progress.top,
    };
  });
  expect(report.left).toBeGreaterThanOrEqual(0);
  expect(report.right).toBeLessThanOrEqual(report.width);
  expect(report.top).toBeGreaterThanOrEqual(0);
  expect(report.bottom).toBeLessThanOrEqual(report.height);
  expect(report.canvas).toBe(false);
  expect(report.controls).toEqual([]);
  expect(report.clipped).toBe(false);
  expect(report.restartOverlapsProgress).toBe(false);
}

test('one stable instruction survives help, reverse endpoints and cancellation', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await begin(page);
  await expect(cue(page)).toContainText('Чтобы повернуть фигуру');
  const before = await page.locator('.viewport canvas').boundingBox();
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(cue(page)).toHaveCount(1);
  expect(await page.locator('.viewport canvas').boundingBox()).toEqual(before);
  const label = (await page.locator('[data-point-label="B1"]').boundingBox())!;
  let found = false;
  for (const dx of [-16, -8, 0, 8, 16]) {
    for (const dy of [-16, -8, 0, 8, 16]) {
      const x = label.x + label.width / 2 + dx,
        y = label.y + label.height / 2 + dy;
      await page.mouse.move(x, y);
      await nextFrames(page, 1);
      if ((await page.locator('.scene-readout__name').count()) > 0 && (await page.locator('.scene-readout__name').textContent()) === 'B₁') {
        await page.mouse.click(x, y);
        found = true;
        break;
      }
    }
    if (found) break;
  }
  expect(found).toBe(true);
  await expect(cue(page)).toHaveAttribute('data-subaction', '1:endpoint:B1');
  await expect(cue(page)).toContainText('Теперь нажмите A');
  await page.getByRole('button', { name: 'Отменить отрезок', exact: true }).click();
  await expect(cue(page)).toHaveAttribute('data-subaction', '1:endpoint:');
  await safe(page);
});

test.describe('coarse guidance layout', () => {
  test.use({ hasTouch: true });
  test('flat-result instructions leave the actual view and zoom controls free across laptop sizes', async ({ page }) => {
    await useCoarsePointer(page);
    await page.setViewportSize({ width: 1024, height: 768 });
    await begin(page);
    for (let end = 0; end < 2; end++) {
      const marker = (await page.locator('.practice-point-target').boundingBox())!;
      await page.touchscreen.tap(marker.x + marker.width / 2, marker.y + marker.height / 2);
      await nextFrames(page, 2);
    }
    await buildSection(page, true);
    await page.getByRole('button', { name: 'Развёртка', exact: true }).tap();
    for (const width of [768, 1024, 1280, 1400, 1401, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await safe(page);
      await expect(cue(page)).toContainText('кнопка «+» над ним');
      const height = (await page.locator('.viewport canvas').boundingBox())!.height;
      const svg = page.locator('.net-panel svg');
      const before = await svg.getAttribute('viewBox');
      await page.getByRole('button', { name: 'Приблизить развёртку', exact: true }).tap();
      await expect(svg).not.toHaveAttribute('viewBox', before!);
      await expect(cue(page)).toHaveAttribute('data-subaction', '11:projection-tab:');
      expect((await page.locator('.viewport canvas').boundingBox())!.height).toBe(height);
    }
    await page.getByRole('button', { name: 'Проекция', exact: true }).tap();
    await chooseTaughtValue(page, 'Относительно чего строить чертёж', 'v:A');
    await expect(cue(page)).toContainText('Проекции A и C₁ совпали');
    await safe(page);
    await page.getByRole('button', { name: 'Приблизить чертёж', exact: true }).tap();
    await expect(cue(page)).toHaveAttribute('data-subaction', '13:projection-base:');
  });
  test('camera and width sweeps preserve one readable instruction without covering the canvas', async ({ page }) => {
    test.setTimeout(90_000);
    await useCoarsePointer(page);
    await begin(page);
    for (const width of [768, 900, 1024, 1280, 1366, 1400, 1401, 1920]) {
      await page.setViewportSize({ width, height: width <= 1366 ? 768 : 1080 });
      await expect(cue(page)).toHaveCount(1);
      await safe(page);
      const before = (await page.locator('.viewport canvas').boundingBox())!;
      await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await page.mouse.wheel(0, -180);
      await safe(page);
      await page.mouse.wheel(0, 180);
      await safe(page);
      for (const [dx, dy] of [
        [50, 20],
        [-40, 35],
        [0, -45],
      ]) {
        const marker = (await page.locator('.practice-point-target').boundingBox())!;
        await touchDrag(page, { x: marker.x + marker.width / 2, y: marker.y + marker.height / 2 }, dx, dy);
        await safe(page);
        expect((await page.locator('.viewport canvas').boundingBox())!.height).toBe(before.height);
      }
    }
  });
});
