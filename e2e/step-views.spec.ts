import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { nextFrames, pointLabelAnchors, waitForScene, waitForStoredWork } from './helpers';

/**
 * A solution step names where it is best read from, and its card carries two presses:
 *
 * «Взглянуть …» flies the camera round until the step's line is seen end-on — the edge of a
 * dihedral angle becomes one point, its faces two rays;
 *
 * «Вынести на плоскость» puts the orthographic drawing beside the figure, standing on the
 * step's own plane, with the step's angle, vectors and letters drawn on it.
 *
 * The flight and the step's plane belong to the running lesson: after a reload the drawing
 * stands on the base the lesson saved, and nothing is revealed.
 */

const CUBE = 'Куб: двугранный угол при ребре AB';
const LOOK = 'Взглянуть вдоль ребра AB';
const FLATTEN = 'Вынести на плоскость: линейный угол при ребре AB';

async function openTask(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await library.locator('.library-item').filter({ hasText: title }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue(title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

const taskColumn = (page: Page): Locator => page.locator('.column--right');
const basePicker = (page: Page): Locator => page.getByLabel('Относительно чего строить чертёж', { exact: true });
const chosenBase = (page: Page): Promise<string> =>
  basePicker(page).evaluate((select) => (select as HTMLSelectElement).selectedOptions[0]?.textContent ?? '');

/** How far apart A and B stand on the screen, between the anchors of their labels. */
async function edgeOnScreen(page: Page): Promise<number> {
  const anchors = await pointLabelAnchors(page);
  const a = anchors.find((anchor) => anchor.id === 'A');
  const b = anchors.find((anchor) => anchor.id === 'B');
  if (!a || !b) throw new Error('A and B are not labelled on the scene');
  return Math.hypot(a.x - b.x, a.y - b.y);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('«Взглянуть вдоль ребра AB» makes the edge a point, «Вынести на плоскость» draws the linear angle beside the figure', async ({ page }) => {
  await openTask(page, CUBE);
  const column = taskColumn(page);
  const solve = page.getByRole('button', { name: 'Решить', exact: true });
  if (await solve.isVisible()) await solve.click();
  await column.getByRole('button', { name: 'Показать все шаги', exact: true }).click();

  const looks = column.getByRole('button', { name: LOOK, exact: true });
  await expect(looks.first()).toBeVisible();
  const target = await looks.last().boundingBox();
  expect(target?.height ?? 0, 'a full-size press').toBeGreaterThanOrEqual(40);

  // From the opening view the edge is a long stroke across the screen.
  expect(await edgeOnScreen(page)).toBeGreaterThan(40);
  await looks.last().click();
  // The camera flies for a moment, and settles with A and B on one spot of the screen.
  await expect.poll(() => edgeOnScreen(page), { message: 'A and B meet on the screen' }).toBeLessThan(2);
  await nextFrames(page, 10);
  expect(await edgeOnScreen(page), 'the flight has ended there').toBeLessThan(2);
  // The step that was looked along is the one drawn.
  await expect(column.locator('.steps > li').last().locator('.step')).toHaveAttribute('aria-pressed', 'true');

  await column.getByRole('button', { name: FLATTEN, exact: true }).last().click();
  await expect(page.getByRole('button', { name: 'Проекция', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const drawing = page.getByTestId('projection');
  await expect(drawing).toBeVisible();
  await expect(page.locator('.viewport canvas'), 'the figure stays beside the drawing').toBeVisible();
  await expect.poll(() => chosenBase(page)).toMatch(/^плоскость шага \d+: линейный угол при ребре AB$/);
  // The step's own drawing on its plane: the angle, the two perpendiculars and their letters.
  await expect(drawing.getByTestId('projection-cue-angle')).toHaveCount(1);
  await expect(drawing.getByTestId('projection-cue-vector')).toHaveCount(2);
  for (const word of ['φ', 'u', 'v']) {
    await expect(drawing.getByTestId('projection-cue-label').filter({ hasText: new RegExp(`^${word}$`) })).toHaveCount(1);
  }

  // The flight and the step's plane are the running lesson's: a reload stands the drawing
  // on the saved base again, and nothing is revealed.
  await waitForStoredWork(page);
  await page.reload();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue(CUBE);
  const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
  if (await welcome.isVisible()) await welcome.getByRole('button', { name: 'Пропустить', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect.poll(() => chosenBase(page)).not.toMatch(/плоскость шага/);
  await expect(basePicker(page).locator('option').filter({ hasText: 'плоскость шага' })).toHaveCount(0);
  await expect(taskColumn(page).locator('.steps .step')).toHaveCount(0);
});

test('another base chosen in the list returns the drawing to the lesson', async ({ page }) => {
  await openTask(page, CUBE);
  const column = taskColumn(page);
  const solve = page.getByRole('button', { name: 'Решить', exact: true });
  if (await solve.isVisible()) await solve.click();
  await column.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await column.getByRole('button', { name: FLATTEN, exact: true }).last().click();
  await expect.poll(() => chosenBase(page)).toMatch(/^плоскость шага/);

  await basePicker(page).selectOption({ label: 'A' });
  await expect.poll(() => chosenBase(page)).toBe('A');
  await expect(basePicker(page).locator('option').filter({ hasText: 'плоскость шага' })).toHaveCount(0);
  // The step's cues stay on the drawing: it still shows what the active step is about.
  await expect(page.getByTestId('projection').getByTestId('projection-cue-angle')).toHaveCount(1);
});

test('in presentation both presses stand on a revealed step and do their work', async ({ page }) => {
  await openTask(page, CUBE);
  await page.getByRole('button', { name: 'Режим показа' }).click();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  const column = taskColumn(page);
  await column.getByRole('button', { name: 'Показать все шаги', exact: true }).click();

  await expect(column.getByRole('button', { name: LOOK, exact: true }).first()).toBeVisible();
  const flatten = column.getByRole('button', { name: FLATTEN, exact: true });
  await expect(flatten.first()).toBeVisible();
  await flatten.last().click();
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect.poll(() => chosenBase(page)).toMatch(/^плоскость шага/);
});
