import {
  chooseDrawingTool,
  clickScene,
  exitWalkthrough,
  expectOpenedTask,
  faceSpot,
  openObjectCatalog,
  openWorkPanel,
  openTaskbookTask,
  openWalkthrough,
  pointCentres,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';
import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * What the teacher draws during the solution walkthrough, and the one way back (D-024, D-099).
 *
 * The question is the task, its data and what existed when the walkthrough began. A segment or a
 * point drawn after that and named by nothing is drawing: the steps and the hidden answer stay and
 * the card says in words what was added. Moving a point the task names is another question: the
 * steps begin again. «Вернуть чертёж к началу разбора» is one undoable step that brings the
 * drawing back with the step the class had reached; leaving with something built offers to
 * remove it or keep it.
 */

/** “Triangular prism: point one quarter of the way along a lateral edge”: M divides CC₁ as 1 : 3. */
const PRISM = 'Треугольная призма: точка на четверти бокового ребра';

const card = walkthroughCard;
const counter = (page: Page): Locator => card(page).locator('.walkthrough__counter');
const changes = (page: Page): Locator => card(page).getByTestId('lesson-changes');
const offer = (page: Page): Locator => page.getByTestId('walkthrough-offer');
const strip = (page: Page): Locator => page.locator('.center-status');

/** Open a real proof stage, keeping its current printed grouping out of the checkpoint contract. */
async function walkTo(page: Page, position: number | 'last'): Promise<number> {
  await openTaskbookTask(page, PRISM);
  await openWalkthrough(page);
  await card(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(counter(page)).toHaveText(/^Шаг 1 из \d+$/);
  const total = Number((await counter(page).innerText()).match(/из (\d+)/)![1]);
  expect(total, 'the real prism proof supports progress and a following step').toBeGreaterThanOrEqual(2);
  const step = position === 'last' ? total : position;
  expect(step).toBeLessThanOrEqual(total);
  for (let at = 1; at < step; at += 1)
    await card(page)
      .getByRole('button', { name: /^Следующий шаг/ })
      .click();
  await expect(counter(page)).toHaveText(new RegExp(`^Шаг ${step} из`));
  return step;
}

/** The segment A₁B, drawn with the tool of the rail: a face diagonal the statement does not name. */
async function drawDiagonal(page: Page): Promise<void> {
  // The spots are asked of the scene as it stands now: the card narrowed the canvas and the camera was fitted again.
  const spots = await pointCentres(page, ['A1', 'B']);
  await chooseDrawingTool(page, /^Построить отрезок/);
  await clickScene(page, spots[0]);
  await clickScene(page, spots[1]);
  await chooseDrawingTool(page, /^Выбрать/);
}

/** M moves from a quarter of CC₁ to its middle: a point the task names. */
async function moveM(page: Page): Promise<void> {
  await openObjectCatalog(page);
  await page.getByTestId('point-row').filter({ hasText: /^M/ }).first().click();
  await page.getByLabel('Вторая часть отношения для точки M', { exact: true }).fill('1');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('a segment drawn before the final step preserves progress and the hidden answer, and the card names it', async ({ page }) => {
  await walkTo(page, 1);
  await expect(changes(page)).toHaveCount(0);
  await drawDiagonal(page);

  await expect(changes(page)).toBeVisible();
  await expect(changes(page)).toContainText('Изменено во время разбора');
  await expect(changes(page)).toContainText(/Добавлено: отрезок/);
  // The same non-final stage and its row remain open, with the answer hidden.
  await expect(counter(page)).toHaveText(/^Шаг 1 из/);
  await expect(card(page).locator('.steps > li')).toHaveCount(1);
  await expect(card(page).locator('.answer__hidden')).toBeVisible();

  // The next press advances instead of reopening the first stage.
  await card(page)
    .getByRole('button', { name: /^Следующий шаг/ })
    .click();
  await expect(counter(page)).toHaveText(/^Шаг 2 из/);
});

test('a point the task names restarts the steps, and the way back returns them with the drawing, undoably', async ({ page }) => {
  await page.clock.install();
  const last = await walkTo(page, 'last');
  await drawDiagonal(page);
  await expect(counter(page)).toHaveText(new RegExp(`^Шаг ${last} из`));

  await moveM(page);
  await openWorkPanel(page, 'solution');
  // M is a point of the question: the steps begin again, the answer is closed, and the card says what moved.
  await expect(counter(page)).toHaveText(/^Шагов: \d+$/);
  await expect(card(page).locator('.steps')).toHaveCount(0);
  await expect(changes(page)).toContainText('Сдвинуто: точка M');
  await expect(changes(page)).toContainText('Добавлено: отрезок');

  await card(page).getByRole('button', { name: 'Вернуть чертёж к началу разбора', exact: true }).click();
  await expect(changes(page)).toHaveCount(0);
  // Drawing and progress are back: the segment is gone, M stands where it stood, the same final stage is open.
  await expect(counter(page)).toHaveText(new RegExp(`^Шаг ${last} из`));
  await expect(card(page).locator('.steps > li')).toHaveCount(last);
  await expect(strip(page)).toContainText('Возвращено');
  await expect(strip(page)).toContainText('Чертёж возвращён к началу разбора');

  // The take-back does not run out on a timer: it stays until the lesson changes or the walkthrough is left.
  await page.clock.fastForward(120_000);
  await expect(strip(page)).toContainText('Возвращено');

  // One undo step brings the changes back, as it does for any other edit.
  await strip(page).getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(changes(page)).toBeVisible();
  await expect(changes(page)).toContainText('Сдвинуто: точка M');
  await expect(changes(page)).toContainText('Добавлено: отрезок');
});

test('a point placed on a face at step 2 is drawing as well', async ({ page }) => {
  await walkTo(page, 2);
  await chooseDrawingTool(page, /^Поставить точку/);
  await clickScene(page, await faceSpot(page));
  await chooseDrawingTool(page, /^Выбрать/);
  await expect(changes(page)).toContainText(/Добавлено: точка/);
  await expect(counter(page)).toHaveText(/^Шаг 2 из/);
  await expect(card(page).locator('.answer__hidden')).toBeVisible();
});

test('leaving with something built offers to remove it or keep it', async ({ page }) => {
  const last = await walkTo(page, 'last');
  await drawDiagonal(page);
  await exitWalkthrough(page);

  await expect(offer(page)).toBeVisible();
  await expect(offer(page)).toContainText('Построенное во время разбора осталось на чертеже');
  // The changes follow the sentence directly, without a capitalised label of their own.
  await expect(offer(page)).toContainText(/осталось на чертеже: отрезок/);
  await expect(offer(page)).not.toContainText('Добавлено');
  await expect(strip(page).getByRole('button', { name: 'Убрать', exact: true })).toBeVisible();
  await expect(strip(page).getByRole('button', { name: 'Оставить', exact: true })).toBeVisible();
  // The harmless press comes first, and the two are a gap apart.
  const keep = (await strip(page).getByRole('button', { name: 'Оставить', exact: true }).boundingBox())!;
  const remove = (await strip(page).getByRole('button', { name: 'Убрать', exact: true }).boundingBox())!;
  expect(keep.x).toBeLessThan(remove.x);
  expect(remove.x - (keep.x + keep.width)).toBeGreaterThanOrEqual(8);
  // The segment is on the drawing, in the object list.
  await openObjectCatalog(page);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);

  // Remove: the drawing is back and the progress with it; the column says where the walkthrough goes on.
  await strip(page).getByRole('button', { name: 'Убрать', exact: true }).click();
  await expect(offer(page)).toHaveCount(0);
  await expect(page.locator('[data-catalog-group="drawn"]')).toHaveCount(0);
  await expect(page.getByTestId('walkthrough-hint')).toContainText(`Разбор продолжится с шага ${last} из`);
});

test('keeping what was built ends the offer and leaves the drawing as it is', async ({ page }) => {
  const last = await walkTo(page, 'last');
  await drawDiagonal(page);
  await exitWalkthrough(page);
  await expect(offer(page)).toBeVisible();

  await strip(page).getByRole('button', { name: 'Оставить', exact: true }).click();
  await expect(offer(page)).toHaveCount(0);
  await openObjectCatalog(page);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
  // The segment is a construction the task does not name: the solution stays with the original
  // question (D-024, D-099), so the next walkthrough goes on from the step reached, as after Remove.
  await expect(page.getByTestId('walkthrough-hint')).toContainText(`Разбор продолжится с шага ${last} из`);
  await expect(page.getByTestId('walkthrough-hint')).not.toContainText('Чертёж изменился');
});

test('an unchanged drawing leaves no row on the card and no offer on the strip', async ({ page }) => {
  await walkTo(page, 2);
  await expect(changes(page)).toHaveCount(0);
  // A look at the figure and a switch of the view change nothing of the lesson.
  await chooseDrawingTool(page, /^Поставить точку/);
  await chooseDrawingTool(page, /^Выбрать/);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(changes(page)).toHaveCount(0);
  await exitWalkthrough(page);
  await expect(offer(page)).toHaveCount(0);
  await expect(strip(page).getByRole('button', { name: 'Убрать', exact: true })).toHaveCount(0);
});

test('a reload leaves neither the row nor the offer: the start of a walkthrough is not saved', async ({ page }) => {
  await walkTo(page, 'last');
  await drawDiagonal(page);
  await expect(changes(page)).toBeVisible();
  await waitForStoredWork(page);
  await page.reload();
  await page.waitForSelector('.viewport canvas');
  await expectOpenedTask(page, PRISM);
  await expect(card(page)).toBeVisible();
  await expect(changes(page)).toHaveCount(0);
  await expect(offer(page)).toHaveCount(0);
  // The segment itself is saved with the drawing, like any other.
  await openObjectCatalog(page);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
});
