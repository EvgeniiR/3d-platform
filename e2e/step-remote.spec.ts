import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { nextFrames, openTaskFields, waitForScene } from './helpers';

/**
 * The step remote in the presentation strip (G1): with the task drawer closed, the bottom
 * strip drives the steps and the answer by the panel's own actions, and a caption over the
 * drawing names the step in focus without taking a press.
 */

const strip = (page: Page): Locator => page.locator('.center-status');
const remote = (page: Page): Locator => page.locator('.step-remote');
const caption = (page: Page): Locator => page.getByTestId('step-caption');
const drawer = (page: Page): Locator => page.locator('.column--right');

async function solveAngleLines(page: Page): Promise<void> {
  await openTaskFields(page);
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();
}

async function present(page: Page): Promise<void> {
  await solveAngleLines(page);
  await page.getByRole('button', { name: 'Режим показа' }).click();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  await nextFrames(page);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the strip steps through the solution and shows the answer with the drawer closed', async ({ page }) => {
  await present(page);
  await expect(drawer(page)).not.toBeInViewport();

  // Nothing revealed yet: no caption, and the answer is not in the strip.
  await expect(caption(page)).toHaveCount(0);
  await expect(remote(page).getByText(/^шаг 0 из \d+$/)).toBeVisible();
  await expect(page.getByTestId('strip-answer')).toHaveCount(0);

  await remote(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(remote(page).getByText(/^шаг 1 из \d+$/)).toBeVisible();
  await expect(caption(page)).toContainText(/^1\/\d+/);
  const first = (await caption(page).locator('.step-caption__title').textContent()) ?? '';
  expect(first.length).toBeGreaterThan(0);

  await remote(page).getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  await expect(remote(page).getByText(/^шаг 2 из \d+$/)).toBeVisible();
  await expect(caption(page)).toContainText(/^2\/\d+/);

  // The answer is written in the strip itself, and the same button takes it back.
  await remote(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(page.getByTestId('strip-answer')).toBeVisible();
  await remote(page).getByRole('button', { name: 'Скрыть ответ', exact: true }).click();
  await expect(page.getByTestId('strip-answer')).toHaveCount(0);

  // The same state the panel reads: its counter agrees.
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(drawer(page).locator('.steps-controls__counter')).toHaveText(/^шаг 2 из \d+$/);
});

test('the step caption takes no presses and keeps clear of the view buttons and the notes', async ({ page }) => {
  await present(page);
  await remote(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(caption(page)).toBeVisible();

  expect(await caption(page).evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('none');

  const box = await caption(page).boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;

  // elementFromPoint skips an inert element: over the whole caption, the press lands on
  // the drawing (or its overlay), never on the caption or anything inside it.
  const hits = await page.evaluate(({ x, y, width, height }) => {
    const out: boolean[] = [];
    for (const fx of [0.05, 0.5, 0.95]) {
      for (const fy of [0.2, 0.5, 0.8]) {
        const hit = document.elementFromPoint(x + width * fx, y + height * fy);
        out.push(Boolean(hit?.closest('.step-caption')));
      }
    }
    return out;
  }, box);
  expect(hits.every((inside) => !inside)).toBe(true);

  // It overlaps neither the “Annotations” button nor the camera view buttons.
  const others = await page.evaluate(() => {
    const boxes: { label: string; left: number; top: number; right: number; bottom: number }[] = [];
    for (const element of Array.from(document.querySelectorAll<HTMLElement>('.scene-ink-launch .btn, .center-tabs .btn, .center-tabs select, .center-tabs .segmented__item'))) {
      const r = element.getBoundingClientRect();
      if (r.width > 0) boxes.push({ label: element.textContent ?? '', left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
    return boxes;
  });
  expect(others.length).toBeGreaterThan(0);
  for (const other of others) {
    const apart = other.right <= box.x || other.left >= box.x + box.width || other.bottom <= box.y || other.top >= box.y + box.height;
    expect(apart, `overlaps «${other.label}»`).toBe(true);
  }
});

test('the strip controls are at least 40 px and the caption is large', async ({ page }) => {
  await present(page);
  await remote(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  for (const button of await remote(page).getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(39.5);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(39.5);
  }
  const size = await caption(page).evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(size).toBeGreaterThanOrEqual(28);
});

test('with the drawer open the strip and the panel go back to their own controls', async ({ page }) => {
  await present(page);
  await remote(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(caption(page)).toBeVisible();

  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(drawer(page)).toBeInViewport();
  await expect(remote(page)).toHaveCount(0);
  await expect(caption(page)).toHaveCount(0);
  await expect(strip(page)).toContainText('Задача решена');
  await expect(drawer(page).getByRole('button', { name: 'Следующий шаг', exact: true })).toBeVisible();

  // Closing the drawer hands the steps back to the strip, at the step where they stood.
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(drawer(page)).not.toBeInViewport();
  await expect(remote(page).getByText(/^шаг 1 из \d+$/)).toBeVisible();
  await expect(caption(page)).toBeVisible();
});

test('outside presentation the strip carries no step remote', async ({ page }) => {
  await solveAngleLines(page);
  await expect(remote(page)).toHaveCount(0);
  await expect(caption(page)).toHaveCount(0);
});
