import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { closeDisplayMenu, displaySwitch, dragScene, exitWalkthrough, findPointSpot, nextFrames, openObjectCatalog, openWalkthrough, waitForScene, waitForStoredWork, expectOpenedTask, walkthroughCard } from './helpers';

/**
 * Two changes to the way a solution is revealed, each reached as a teacher reaches it.
 *
 * “Update answer as you edit”: over a shown answer, moving a point keeps the answer on the board
 * and recomputes it exactly; any other change of the task hides it as before (D-024).
 *
 * “Reveal steps in two taps”: a step opens its question first — title and cues — and its
 * computation on the next press. The option is saved with the lesson; the progress is not.
 */

/** “Triangular prism: point one quarter of the way along a lateral edge”: M divides CC₁ as 1 : 3. */
const PRISM = 'Треугольная призма: точка на четверти бокового ребра';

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

const taskColumn = walkthroughCard;
const answerValue = (page: Page): Locator => taskColumn(page).locator('.answer__value');
/** The switch is drawn over a hidden checkbox; its label takes the press. */
const followSwitch = (page: Page): Locator => taskColumn(page).locator('label.switch').filter({ hasText: 'Следить за ответом' });

/** Open the walkthrough of the opened task, open its first step and show the answer. */
async function showAnswer(page: Page): Promise<void> {
  await openWalkthrough(page);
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
  await expect(followSwitch(page).locator('input')).toBeChecked();
  // The point moved along its edge: the card says so in words, and the answer is still there.
  await expect(taskColumn(page).getByTestId('lesson-changes')).toContainText('Сдвинуто: точка M');
  await expect(taskColumn(page).locator('.statement--linked-view')).toContainText('1 : 1');
  await expect(taskColumn(page).locator('.statement--linked-view')).not.toContainText('1 : 3');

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

  // Renaming the point is a change of structure: the answer and the steps go, as always, and
  // the walkthrough prepares the new solution hidden.
  await page.getByRole('textbox', { name: 'Имя точки M', exact: true }).fill('K');
  await expect(answerValue(page)).toHaveCount(0);
  await expect(taskColumn(page).locator('.steps .step')).toHaveCount(0);
  await expect(taskColumn(page).locator('.answer__hidden')).toBeVisible();
  await expect(followSwitch(page)).toHaveCount(0);
  await expect(taskColumn(page).getByTestId('lesson-changes')).toContainText('Изменено: точка K');
});

test('a changed library ratio updates the premise through undo and reload', async ({ page }) => {
  await openTask(page, PRISM);
  const statement = page.getByRole('textbox', { name: 'Условие, связанное с фигурой', exact: true });
  await expect(statement).toContainText('1 : 3');
  await openObjectCatalog(page);
  await page.getByTestId('point-row').filter({ hasText: /^M/ }).first().click();
  const ratio = page.getByLabel('Первая часть отношения для точки M', { exact: true });
  await ratio.fill('2');
  await expect(statement).toContainText('2 : 3 от C');
  await expect(statement).not.toContainText('1 : 3');
  const history = page.getByLabel('История изменений');
  await history.getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(statement).toContainText('1 : 3');
  await history.getByRole('button', { name: 'Вернуть', exact: true }).click();
  await expect(statement).toContainText('2 : 3 от C');
  await waitForStoredWork(page);
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await expect(statement).toContainText('2 : 3 от C');
  await expect(statement).not.toContainText('1 : 3');
});

test('in the walkthrough the followed answer follows a drag of “Move point”, and without following the drag hides it', async ({ page }) => {
  await openTask(page, PRISM);
  await showAnswer(page);
  await followSwitch(page).click();
  const before = await answerValue(page).textContent();

  // The whole rail is there: nothing in the walkthrough is read-only.
  const move = page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' });
  await expect(move).toBeVisible();
  await move.click();

  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0], spot[1] - 0.1]);
  await expect(answerValue(page)).toBeVisible();
  await expect.poll(() => answerValue(page).textContent()).not.toBe(before);
  await expect(taskColumn(page).locator('.steps .step')).toHaveCount(1);

  // Switching the following off keeps the answer, and the tool: a drag is then an edit of the
  // question like any other, and hides the answer.
  await followSwitch(page).click();
  await expect(move).toBeVisible();
  await expect(answerValue(page)).toBeVisible();
  const moved = await findPointSpot(page, 'M');
  await dragScene(page, moved, [moved[0], moved[1] + 0.08]);
  await expect(answerValue(page)).toHaveCount(0);
  await expect(taskColumn(page).locator('.steps .step')).toHaveCount(0);
});

test('“Reveal steps in two taps” opens the question, then the computation, and is kept with the lesson', async ({ page }) => {
  await openTask(page, PRISM);
  const option = await displaySwitch(page, 'Шаг в два касания');
  await option.click();
  await expect(option.locator('input')).toBeChecked();
  await closeDisplayMenu(page);

  const column = await openWalkthrough(page);
  const steps = column.locator('.steps .step');
  const detail = column.getByTestId('walkthrough-step');

  await column.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(steps).toHaveCount(1);
  await expect(steps.first().locator('.step__title')).not.toBeEmpty();
  await expect(detail.locator('.walkthrough__lines')).toHaveCount(0);
  await expect(detail.locator('.step__closed')).toBeVisible();
  await expect(steps.first()).toHaveAttribute('aria-pressed', 'true');

  await column.getByRole('button', { name: /^Показать вычисление/ }).click();
  await expect(detail.locator('.walkthrough__lines .formula').first()).toBeVisible();
  await expect(detail.locator('.step__closed')).toHaveCount(0);

  await column.getByRole('button', { name: /^Следующий шаг/ }).click();
  await expect(steps).toHaveCount(2);
  await expect(detail.locator('.step__closed')).toBeVisible();
  await expect(column.getByRole('button', { name: /^Показать вычисление/ })).toBeVisible();

  await column.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(column.locator('.step__closed')).toHaveCount(0);

  // The option is part of the lesson; how far the class got is not.
  await exitWalkthrough(page);
  await waitForStoredWork(page);
  await page.reload();
  // The reopened lesson is the prism — six vertices and M — not the cube `waitForScene` counts.
  await expectOpenedTask(page, PRISM);
  await expect.poll(() => page.locator('.viewport-labels .scene-label__name').count()).toBe(7);
  const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
  if (await welcome.isVisible()) await welcome.getByRole('button', { name: 'Пропустить', exact: true }).click();
  await expect(taskColumn(page).locator('.steps .step')).toHaveCount(0);
  await expect((await displaySwitch(page, 'Шаг в два касания')).locator('input')).toBeChecked();
});
