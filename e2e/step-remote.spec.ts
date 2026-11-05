import {
  chooseWalkthroughAction,
  openWorkPanel,
  fillTaskField,
  exitWalkthrough,
  nextFrames,
  openTaskFields,
  openWalkthrough,
  walkthroughCard,
  waitForScene,
} from './helpers';
import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The step remote of the folded walkthrough (G1): with the card put away, the bottom strip
 * drives the steps and the answer by the card's own actions, and a caption over the drawing
 * names the step in focus without taking a press.
 */

const strip = (page: Page): Locator => page.locator('.center-status');
const remote = (page: Page): Locator => page.locator('.step-remote');
const caption = (page: Page): Locator => page.getByTestId('step-caption');

async function fillAngleLines(page: Page): Promise<void> {
  await openTaskFields(page);
  // Two lines of a face have a one-step angle; the remote needs a next step to go to.
  await fillTaskField(page, 'Первая прямая', ['A', 'C']);
  await fillTaskField(page, 'Вторая прямая', ['B', 'C1']);
}

/** The walkthrough opened over the solved task and the card folded: the remote is in the strip. */
async function fold(page: Page): Promise<void> {
  await fillAngleLines(page);
  await openWalkthrough(page);
  await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
  await expect(walkthroughCard(page)).toBeHidden();
  await expect(remote(page)).toBeVisible();
  await nextFrames(page);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the strip steps through the solution and opens Solution for deliberate answer disclosure', async ({ page }) => {
  await fold(page);

  // Nothing revealed yet: no caption, and the answer is not in the strip.
  await expect(caption(page)).toHaveCount(0);
  await expect(remote(page).getByText(/^шаг 0 из \d+$/)).toBeVisible();
  await expect(page.getByTestId('strip-answer')).toHaveCount(0);
  await expect(remote(page).getByRole('button', { name: /Шаг назад/ })).toBeDisabled();

  await remote(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(remote(page).getByText(/^шаг 1 из \d+$/)).toBeVisible();
  await expect(caption(page)).toContainText(/^1\/\d+/);
  const first = (await caption(page).locator('.step-caption__title').textContent()) ?? '';
  expect(first.length).toBeGreaterThan(0);

  await remote(page).getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  await expect(remote(page).getByText(/^шаг 2 из \d+$/)).toBeVisible();
  await expect(caption(page)).toContainText(/^2\/\d+/);

  // One step back is the exact inverse of the step forward.
  await remote(page)
    .getByRole('button', { name: /Шаг назад/ })
    .click();
  await expect(remote(page).getByText(/^шаг 1 из \d+$/)).toBeVisible();
  await expect(caption(page).locator('.step-caption__title')).toHaveText(first);
  await remote(page).getByRole('button', { name: 'Следующий шаг', exact: true }).click();

  // The compact remote never discloses an answer; the named return opens its full-size controls.
  await expect(remote(page).getByRole('button', { name: 'Показать ответ', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('strip-answer')).toHaveCount(0);
  await remote(page).getByRole('button', { name: 'Развернуть разбор', exact: true }).click();
  await walkthroughCard(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(walkthroughCard(page).locator('.answer__value')).toBeVisible();
  await openWorkPanel(page, 'construction');
  await expect(page.getByTestId('strip-answer')).toHaveCount(0);
  await remote(page).getByRole('button', { name: 'Развернуть разбор', exact: true }).click();
  await expect(walkthroughCard(page).locator('.answer__value')).toBeVisible();
  await walkthroughCard(page).getByRole('button', { name: 'Скрыть ответ', exact: true }).click();
  await expect(walkthroughCard(page).locator('.answer__value')).toHaveCount(0);
  await expect(walkthroughCard(page).locator('.walkthrough__counter')).toHaveText(/^Шаг 2 из \d+$/);
});

test('the step caption takes no presses and keeps clear of the view buttons and the notes', async ({ page }) => {
  await fold(page);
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
    for (const element of Array.from(
      document.querySelectorAll<HTMLElement>(
        '.scene-ink-launch .btn, .center-tabs .btn, .center-tabs select, .center-tabs .segmented__item',
      ),
    )) {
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
  await fold(page);
  await remote(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  for (const button of await remote(page).getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(39.5);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(39.5);
  }
  const size = await caption(page).evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(size).toBeGreaterThanOrEqual(28);
});

test('the remote returns to Solution and its visible exit returns to Problem', async ({ page }) => {
  await fold(page);
  await remote(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(caption(page)).toBeVisible();

  await remote(page).getByRole('button', { name: 'Развернуть разбор', exact: true }).click();
  await expect(walkthroughCard(page)).toBeVisible();
  await expect(remote(page)).toHaveCount(0);
  await expect(caption(page)).toHaveCount(0);

  // Folded again and left from the strip: the problem column is back, the steps stay where they stood.
  await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
  await exitWalkthrough(page);
  await expect(remote(page)).toHaveCount(0);
  await expect(caption(page)).toHaveCount(0);
  await expect(page.locator('.column--right')).toBeInViewport();
  await expect(page.getByTestId('walkthrough-hint')).toContainText('Разбор продолжится с шага 1 из');
});

test('outside the walkthrough the strip carries no step remote', async ({ page }) => {
  await fillAngleLines(page);
  await expect(remote(page)).toHaveCount(0);
  await expect(caption(page)).toHaveCount(0);
  await expect(strip(page)).toBeVisible();
});
