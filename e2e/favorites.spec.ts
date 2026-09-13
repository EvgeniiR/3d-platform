import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { waitForScene } from './helpers';

const tasks = (page: Page) => page.getByRole('dialog', { name: 'Библиотека', exact: true });
const cards = (page: Page) => tasks(page).locator('.library-item');

async function openTaskbook(page: Page) {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await tasks(page).getByRole('tab', { name: 'Задачник', exact: true }).click();
  await tasks(page).getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  return tasks(page);
}
async function closeTaskbook(page: Page) {
  await tasks(page).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(tasks(page)).not.toBeVisible();
}
/** The card of one exercise, with its own mark beside it. */
function card(page: Page, title: string) {
  return tasks(page).locator('.tasks-publication-card').filter({ hasText: title });
}
const titles = (page: Page) => cards(page).locator('.library-item__title').allInnerTexts();

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('marked exercises lead the taskbook, keep their mark through a reload, and let it go', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const dialog = await openTaskbook(page);
  const order = await titles(page);
  const [first, second] = [order[3], order[7]];
  for (const title of [first, second]) {
    await card(page, title).getByRole('button', { name: 'Избранное', exact: true }).click();
  }
  // The list does not reorder under the hand that is marking it: the star answers now,
  // the order answers the next opening.
  expect(await titles(page)).toEqual(order);
  await expect(card(page, second).locator('.tasks-result')).toHaveClass(/is-favorite/);

  await closeTaskbook(page);
  await openTaskbook(page);
  await expect(dialog.getByRole('heading', { name: 'Избранное · 2', exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Остальные задачи', exact: true })).toBeVisible();
  expect((await titles(page)).slice(0, 2)).toEqual([second, first]);

  await page.reload();
  await waitForScene(page);
  await openTaskbook(page);
  expect((await titles(page)).slice(0, 2)).toEqual([second, first]);
  await card(page, second).getByRole('button', { name: 'Избранное', exact: true }).click();
  await expect(card(page, second).locator('.tasks-result')).not.toHaveClass(/is-favorite/);
  await closeTaskbook(page);
  await openTaskbook(page);
  await expect(dialog.getByRole('heading', { name: 'Избранное · 1', exact: true })).toBeVisible();
  expect((await titles(page))[0]).toBe(first);
});

test('the filter shows only marked exercises, obeys the other filters and teaches itself when empty', async ({ page }) => {
  const dialog = await openTaskbook(page);
  const onlyMarked = dialog.getByRole('button', { name: 'Только избранные', exact: true });
  await onlyMarked.click();
  await expect(dialog.getByRole('heading', { name: 'Избранных задач здесь нет', exact: true })).toBeVisible();
  await expect(dialog.getByText('Избранных готовых задач: 0', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Показать все задачи', exact: true }).click();
  await expect(onlyMarked).toHaveAttribute('aria-pressed', 'false');

  await dialog.getByLabel('Фигура в задачнике', { exact: true }).selectOption('cube');
  const cube = (await titles(page))[0];
  await card(page, cube).getByRole('button', { name: 'Избранное', exact: true }).click();
  await dialog.getByLabel('Фигура в задачнике', { exact: true }).selectOption('round');
  const round = (await titles(page))[0];
  await card(page, round).getByRole('button', { name: 'Избранное', exact: true }).click();

  // A mark leads the list the teacher asked for; it does not smuggle other figures into it.
  await dialog.getByLabel('Фигура в задачнике', { exact: true }).selectOption('cube');
  await onlyMarked.click();
  expect(await titles(page)).toEqual([cube]);
  await dialog.getByLabel('Фигура в задачнике', { exact: true }).selectOption('');
  expect(await titles(page)).toEqual([round, cube]);
  await expect(dialog.getByText('Избранных готовых задач: 2', { exact: true })).toBeVisible();

  // One reset clears the whole narrowing, the mark filter included.
  await dialog.getByRole('button', { name: 'Сбросить отбор', exact: true }).click();
  await expect(onlyMarked).toHaveAttribute('aria-pressed', 'false');
  await expect(dialog.getByRole('heading', { name: 'Избранное · 2', exact: true })).toBeVisible();
});

test('the mark is reachable from the task description and from a narrow board', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const dialog = await openTaskbook(page);
  const title = (await titles(page))[0];
  const mark = card(page, title).getByRole('button', { name: 'Избранное', exact: true });
  expect((await mark.boundingBox())?.height).toBeGreaterThanOrEqual(40);
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);

  await cards(page).first().click();
  const preview = dialog.getByRole('complementary', { name: 'Просмотр задачи' });
  const previewMark = preview.getByRole('button', { name: 'Избранное', exact: true });
  await expect(previewMark).toBeInViewport({ ratio: 1 });
  expect((await previewMark.boundingBox())?.height).toBeGreaterThanOrEqual(40);
  await previewMark.click();
  await expect(previewMark).toHaveAttribute('aria-pressed', 'true');
  await expect(preview.getByRole('button', { name: 'Открыть задачу', exact: true })).toBeInViewport({ ratio: 1 });
});
