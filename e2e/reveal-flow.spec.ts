import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  closeDisplayMenu,
  displaySwitch,
  dragScene,
  findPointSpot,
  nextFrames,
  openObjectCatalog,
  waitForScene,
  waitForStoredWork,
} from './helpers';

/**
 * Two changes to the way a solution is revealed, each reached as a teacher reaches it.
 *
 * «Следить за ответом»: over a shown answer, moving a point keeps the answer on the board
 * and recomputes it exactly; any other change of the task hides it as before (D-024).
 *
 * «Шаг в два касания»: a step opens its question first — title and cues — and its
 * computation on the next press. The option is saved with the lesson; the progress is not.
 */

/** «Треугольная призма: точка на четверти бокового ребра»: M divides CC₁ as 1 : 3. */
const PRISM = 'Треугольная призма: точка на четверти бокового ребра';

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
const answerValue = (page: Page): Locator => taskColumn(page).locator('.answer__value');
/** The switch is drawn over a hidden checkbox; its label takes the press. */
const followSwitch = (page: Page): Locator => taskColumn(page).locator('label.switch').filter({ hasText: 'Следить за ответом' });

/** Solve the opened task, open its first step and show the answer. */
async function showAnswer(page: Page): Promise<void> {
  const solve = page.getByRole('button', { name: 'Решить', exact: true });
  if (await solve.isVisible()) await solve.click();
  await taskColumn(page).getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  // Following is offered over a shown answer only.
  await expect(followSwitch(page)).toHaveCount(0);
  await taskColumn(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(answerValue(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the answer follows a typed ratio, and a change of structure hides it as before', async ({ page }) => {
  await openTask(page, PRISM);
  await showAnswer(page);
  const before = await answerValue(page).textContent();

  await followSwitch(page).click();
  await expect(followSwitch(page).locator('input')).toBeChecked();
  const box = await followSwitch(page).boundingBox();
  expect(box?.height ?? 0, 'the switch is a full-size target').toBeGreaterThanOrEqual(40);

  // M moves from a quarter of CC₁ to its middle: CM : MC₁ = 1 : 1.
  await openObjectCatalog(page);
  await page.getByTestId('point-row').filter({ hasText: /^M/ }).first().click();
  await page.getByLabel('Вторая часть отношения для точки M', { exact: true }).fill('1');

  await expect.poll(() => answerValue(page).textContent()).not.toBe(before);
  await expect(answerValue(page)).toBeVisible();
  await expect(taskColumn(page).locator('.steps .step')).toHaveCount(1);
  await expect(taskColumn(page).getByText('Задача изменилась — решите заново.')).toHaveCount(0);
  await expect(followSwitch(page).locator('input')).toBeChecked();

  // A ratio the solver cannot read takes the answer's place; reading it again brings the answer back.
  const ratio = page.getByLabel('Вторая часть отношения для точки M', { exact: true });
  await ratio.fill('1/');
  // It names the point whose ratio cannot be read, not the count of the points left, and
  // says so once: the method field does not repeat it.
  await expect(taskColumn(page).getByTestId('answer-refusal')).toHaveText(/^Точка M: /);
  await expect(taskColumn(page).getByText(/Не заполнено/)).toHaveCount(0);
  await expect(taskColumn(page).locator('.solution-method__reason')).toHaveCount(0);
  await expect(answerValue(page)).toHaveCount(0);
  await ratio.fill('1');
  await expect(answerValue(page)).toBeVisible();
  await expect(taskColumn(page).locator('.steps .step')).toHaveCount(1);

  // Renaming the point is a change of structure: the answer and the steps go, as always.
  await page.getByRole('textbox', { name: 'Имя точки M', exact: true }).fill('K');
  await expect(answerValue(page)).toHaveCount(0);
  await expect(taskColumn(page).locator('.steps .step')).toHaveCount(0);
  await expect(taskColumn(page).getByText('Задача изменилась — решите заново.')).toBeVisible();
  await expect(followSwitch(page)).toHaveCount(0);
});

test('in presentation the followed answer keeps «Перенести точку» on the rail and follows a drag', async ({ page }) => {
  await openTask(page, PRISM);
  await showAnswer(page);
  await followSwitch(page).click();
  const before = await answerValue(page).textContent();

  await page.getByRole('button', { name: 'Режим показа' }).click();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  const rail = page.locator('.toolrail');
  const move = rail.getByRole('button', { name: 'Двигать точки' });
  await expect(move).toBeVisible();
  await move.click();

  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0], spot[1] - 0.1]);

  const drawer = page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true });
  await drawer.click();
  await expect(answerValue(page)).toBeVisible();
  await expect.poll(() => answerValue(page).textContent()).not.toBe(before);

  // Switching the following off takes the tool away with it.
  await followSwitch(page).click();
  await expect(move).toHaveCount(0);
  await expect(answerValue(page)).toBeVisible();
});

test('«Шаг в два касания» opens the question, then the computation, and is kept with the lesson', async ({ page }) => {
  await openTask(page, PRISM);
  const option = await displaySwitch(page, 'Шаг в два касания');
  await option.click();
  await expect(option.locator('input')).toBeChecked();
  await closeDisplayMenu(page);

  await page.getByRole('button', { name: 'Режим показа' }).click();
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  const column = taskColumn(page);
  const steps = column.locator('.steps .step');

  await column.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(steps).toHaveCount(1);
  await expect(steps.first().locator('.step__title')).not.toBeEmpty();
  await expect(steps.first().locator('.step__lines')).toHaveCount(0);
  await expect(steps.first().locator('.step__closed')).toBeVisible();
  await expect(steps.first()).toHaveAttribute('aria-pressed', 'true');

  await column.getByRole('button', { name: 'Показать вычисление', exact: true }).click();
  await expect(steps.first().locator('.step__lines .formula').first()).toBeVisible();
  await expect(steps.first().locator('.step__closed')).toHaveCount(0);

  await column.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  await expect(steps).toHaveCount(2);
  await expect(steps.nth(1).locator('.step__closed')).toBeVisible();
  await expect(column.getByRole('button', { name: 'Показать вычисление', exact: true })).toBeVisible();

  await column.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(column.locator('.step__closed')).toHaveCount(0);

  // The option is part of the lesson; how far the class got is not.
  await page.getByRole('button', { name: 'Завершить показ' }).click();
  await waitForStoredWork(page);
  await page.reload();
  // The reopened lesson is the prism — six vertices and M — not the cube `waitForScene` counts.
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue(PRISM);
  await expect.poll(() => page.locator('.viewport-labels .scene-label__name').count()).toBe(7);
  const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
  if (await welcome.isVisible()) await welcome.getByRole('button', { name: 'Пропустить', exact: true }).click();
  await expect(taskColumn(page).locator('.steps .step')).toHaveCount(0);
  await expect((await displaySwitch(page, 'Шаг в два касания')).locator('input')).toBeChecked();
});
