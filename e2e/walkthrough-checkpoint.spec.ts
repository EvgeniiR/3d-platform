import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  clickScene,
  faceSpot,
  exitWalkthrough,
  expectOpenedTask,
  nextFrames,
  openObjectCatalog,
  openWalkthrough,
  pointCentres,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';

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
const rail = (page: Page): Locator => page.locator('.toolrail');

async function openTask(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Все задачи' }).click();
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await library.locator('.library-item').filter({ hasText: title }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expectOpenedTask(page, title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

/** The walkthrough of the prism task opened at the given step; the answer stays hidden. */
async function walkTo(page: Page, step: number): Promise<void> {
  await openTask(page, PRISM);
  await openWalkthrough(page);
  await card(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  for (let at = 1; at < step; at += 1) await card(page).getByRole('button', { name: /^Следующий шаг/ }).click();
  await expect(counter(page)).toHaveText(new RegExp(`^Шаг ${step} из`));
}

/** The segment A₁B, drawn with the tool of the rail: a face diagonal the statement does not name. */
async function drawDiagonal(page: Page): Promise<void> {
  // The spots are asked of the scene as it stands now: the card narrowed the canvas and the camera was fitted again.
  const spots = await pointCentres(page, ['A1', 'B']);
  await rail(page).getByRole('button', { name: /^Построить отрезок/ }).click();
  await clickScene(page, spots[0]);
  await clickScene(page, spots[1]);
  await rail(page).getByRole('button', { name: /^Выбрать/ }).click();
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

test('a segment drawn at step 3 leaves the step and the hidden answer, and the card names it', async ({ page }) => {
  await walkTo(page, 3);
  await expect(changes(page)).toHaveCount(0);
  await drawDiagonal(page);

  await expect(changes(page)).toBeVisible();
  await expect(changes(page)).toContainText('Изменено во время разбора');
  await expect(changes(page)).toContainText(/Добавлено: отрезок/);
  // The class is where it was: step 3, the answer closed, the three rows still there.
  await expect(counter(page)).toHaveText(/^Шаг 3 из/);
  await expect(card(page).locator('.steps > li')).toHaveCount(3);
  await expect(card(page).locator('.answer__hidden')).toBeVisible();

  // Pressing on goes on from step 3, not from the start.
  await card(page).getByRole('button', { name: /^Следующий шаг/ }).click();
  await expect(counter(page)).toHaveText(/^Шаг 4 из/);
});

test('a point the task names restarts the steps, and the way back returns them with the drawing, undoably', async ({ page }) => {
  await page.clock.install();
  await walkTo(page, 3);
  await drawDiagonal(page);
  await expect(counter(page)).toHaveText(/^Шаг 3 из/);

  await moveM(page);
  // M is a point of the question: the steps begin again, the answer is closed, and the card says what moved.
  await expect(counter(page)).toHaveText(/^Шагов: \d+$/);
  await expect(card(page).locator('.steps')).toHaveCount(0);
  await expect(changes(page)).toContainText('Сдвинуто: точка M');
  await expect(changes(page)).toContainText('Добавлено: отрезок');

  await card(page).getByRole('button', { name: 'Вернуть чертёж к началу разбора', exact: true }).click();
  await expect(changes(page)).toHaveCount(0);
  // Drawing and progress are back: the segment is gone, M stands where it stood, step 3 is open.
  await expect(counter(page)).toHaveText(/^Шаг 3 из/);
  await expect(card(page).locator('.steps > li')).toHaveCount(3);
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
  await rail(page).getByRole('button', { name: /^Поставить точку/ }).click();
  await clickScene(page, await faceSpot(page));
  await rail(page).getByRole('button', { name: /^Выбрать/ }).click();
  await expect(changes(page)).toContainText(/Добавлено: точка/);
  await expect(counter(page)).toHaveText(/^Шаг 2 из/);
  await expect(card(page).locator('.answer__hidden')).toBeVisible();
});

test('leaving with something built offers to remove it or keep it', async ({ page }) => {
  await walkTo(page, 3);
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
  await expect(page.getByTestId('walkthrough-hint')).toContainText('Разбор продолжится с шага 3 из');
});

test('keeping what was built ends the offer and leaves the drawing as it is', async ({ page }) => {
  await walkTo(page, 3);
  await drawDiagonal(page);
  await exitWalkthrough(page);
  await expect(offer(page)).toBeVisible();

  await strip(page).getByRole('button', { name: 'Оставить', exact: true }).click();
  await expect(offer(page)).toHaveCount(0);
  await openObjectCatalog(page);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
  // The question as read outside the walkthrough changed with the segment: the next walkthrough
  // starts afresh, and the column says it was the drawing, not the task, that changed.
  await expect(page.getByTestId('walkthrough-hint')).toContainText('Чертёж изменился — разбор начнётся с первого шага.');
});

test('an unchanged drawing leaves no row on the card and no offer on the strip', async ({ page }) => {
  await walkTo(page, 2);
  await expect(changes(page)).toHaveCount(0);
  // A look at the figure and a switch of the view change nothing of the lesson.
  await rail(page).getByRole('button', { name: /^Поставить точку/ }).click();
  await rail(page).getByRole('button', { name: /^Выбрать/ }).click();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(changes(page)).toHaveCount(0);
  await exitWalkthrough(page);
  await expect(offer(page)).toHaveCount(0);
  await expect(strip(page).getByRole('button', { name: 'Убрать', exact: true })).toHaveCount(0);
});

test('a reload leaves neither the row nor the offer: the start of a walkthrough is not saved', async ({ page }) => {
  await walkTo(page, 3);
  await drawDiagonal(page);
  await expect(changes(page)).toBeVisible();
  await waitForStoredWork(page);
  await page.reload();
  await page.waitForSelector('.viewport canvas');
  await expectOpenedTask(page, PRISM);
  await expect(card(page)).toHaveCount(0);
  await expect(offer(page)).toHaveCount(0);
  await expect(page.getByTestId('walkthrough-hint')).toBeVisible();
  // The segment itself is saved with the drawing, like any other.
  await openObjectCatalog(page);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
});
