import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  addPointByCoords,
  chooseDrawingTool,
  chooseWalkthroughAction,
  clickScene,
  dragScene,
  findPointSpot,
  nextFrames,
  pointCentres,
  openWorkPanel,
  waitForScene,
  waitForStoredWork,
} from './helpers';

/**
 * The teacher's own solution, end to end (D-104): written in the problem column on a drawing with no filled
 * task, opened on the ordinary card with the unchecked label, revealed step by step with its objects lit and
 * its constructions appearing, kept when a point is moved, and still there after a reload.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const editor = (page: Page): Locator => page.getByTestId('teacher-solution-editor');
const card = (page: Page): Locator => page.getByTestId('walkthrough');
const stepAt = (page: Page, index: number): Locator => editor(page).getByTestId('teacher-step').nth(index);
const pointLabels = (page: Page): Locator => page.locator('.viewport-labels .scene-label__name');

/** Two steps with formulas and objects, the second bringing in a point the drawing does not have yet. */
async function writeTwoSteps(page: Page): Promise<void> {
  // Found before the capture starts: looking for a point changes the tool, and a tool ends a capture.
  const [pointA] = await pointCentres(page, ['A']);
  await addPointByCoords(page, '1', '1', '1');
  await openWorkPanel(page, 'problem');
  await page.getByRole('button', { name: 'Написать решение', exact: true }).click();
  await expect(editor(page)).toBeVisible();

  await editor(page).getByRole('button', { name: 'Добавить шаг', exact: true }).click();
  await page.getByLabel('Заголовок шага 1', { exact: true }).fill('Проведём диагональ грани');
  await stepAt(page, 0).getByRole('button', { name: 'Добавить строку', exact: true }).click();
  await page.getByLabel('Формула 1 шага 1', { exact: true }).fill('AC=a\\sqrt{2}');
  await expect(stepAt(page, 0).getByTestId('teacher-line-preview').locator('.katex')).toBeVisible();

  // A capture the teacher starts: a press on the drawing adds the point, "Stop picking" ends it.
  const show = stepAt(page, 0).getByTestId('teacher-objects-show');
  await show.getByRole('button', { name: 'Добавить с чертежа', exact: true }).click();
  await clickScene(page, pointA);
  await expect(show).toContainText('точка A');
  await show.getByRole('button', { name: 'Остановить выбор', exact: true }).click();

  await editor(page).getByRole('button', { name: 'Добавить шаг', exact: true }).click();
  await page.getByLabel('Заголовок шага 2', { exact: true }).fill('Ответ');
  const second = stepAt(page, 1);
  // What cannot be pressed is named: the picker of what appears offers constructions only.
  await second.getByTestId('teacher-objects-appears').getByRole('button', { name: 'По имени', exact: true }).click();
  const choices = second.getByTestId('teacher-objects-appears').locator('.construction-operand-picker__options button');
  await expect(choices).toHaveCount(1);
  await choices.first().click();
  await expect(second.getByTestId('teacher-objects-appears').locator('.teacher-objects__list li')).toHaveCount(1);

  await page.getByLabel('Ответ учителя: формула', { exact: true }).fill('90^\\circ');
  await page.getByLabel('Ответ учителя: слова', { exact: true }).fill('прямой угол');
}

test('a teacher writes three steps with no task, shows them one by one, and the answer waits for the deliberate press', async ({
  page,
}) => {
  const before = await pointLabels(page).count();
  await writeTwoSteps(page);
  await editor(page).getByRole('button', { name: 'Показать моё решение', exact: true }).click();

  await expect(card(page)).toBeVisible();
  await expect(page.getByTestId('teacher-solution-label')).toHaveText('Решение учителя · площадка его не проверяла');
  await expect(card(page)).toContainText('Шагов: 2');
  // The point step 2 brings in is not on the drawing until that step is shown.
  await expect.poll(() => pointLabels(page).count()).toBe(before);
  await expect(card(page).getByTestId('walkthrough-answer')).toContainText('Ответ учителя');
  await expect(card(page).locator('.answer__value')).toHaveCount(0);

  await card(page)
    .getByRole('button', { name: /Показать первый шаг/ })
    .click();
  await expect(card(page).locator('.walkthrough__counter')).toHaveText('Шаг 1 из 2');
  await expect(card(page).getByTestId('walkthrough-step')).toContainText('AC');
  await expect(page.locator('[data-solution-cues]')).not.toHaveAttribute('data-solution-cues', '0');
  await expect.poll(() => pointLabels(page).count()).toBe(before);

  await card(page)
    .getByRole('button', { name: /Следующий шаг/ })
    .click();
  await expect(card(page).locator('.walkthrough__counter')).toHaveText('Шаг 2 из 2');
  await expect.poll(() => pointLabels(page).count()).toBe(before + 1);

  await card(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(card(page).locator('.answer__value')).toContainText('прямой угол');

  // With the card folded away the step stands over the drawing as a caption.
  await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
  await expect(page.getByTestId('step-caption')).toContainText('2/2');
});

test('the steps, the objects and the answer are still there after a reload, and the reveal starts again', async ({ page }) => {
  await writeTwoSteps(page);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openWorkPanel(page, 'problem');
  await expect(page.getByRole('button', { name: 'Изменить решение', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Показать моё решение', exact: true }).click();
  await expect(card(page)).toContainText('Шагов: 2');
  await expect(card(page).getByRole('button', { name: /Показать первый шаг/ })).toBeVisible();
  await expect(page.getByTestId('teacher-solution-label')).toBeVisible();
});

test('moving a point keeps the open step', { tag: '@mouse' }, async ({ page }) => {
  await writeTwoSteps(page);
  await editor(page).getByRole('button', { name: 'Показать моё решение', exact: true }).click();
  await card(page)
    .getByRole('button', { name: /Показать первый шаг/ })
    .click();
  await expect(card(page).locator('.walkthrough__counter')).toHaveText('Шаг 1 из 2');
  // The caption over the drawing stands once the card is folded away.
  await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
  await expect(page.getByTestId('step-caption')).toContainText('1/2');
  await chooseDrawingTool(page, 'Двигать точки');
  const spot = await findPointSpot(page, 'B');
  await dragScene(page, spot, [spot[0] + 0.05, spot[1] + 0.03]);
  await nextFrames(page, 3);
  await expect(page.getByTestId('step-caption')).toContainText('1/2');
  await expect(card(page).locator('.answer__value')).toHaveCount(0);
});

test('an object a later step brings in is listed with the step that does, until that step is shown', async ({ page }) => {
  await writeTwoSteps(page);
  await editor(page).getByRole('button', { name: 'Показать моё решение', exact: true }).click();
  await expect(card(page)).toBeVisible();
  await openWorkPanel(page, 'construction');
  await expect(page.locator('.object-row__hidden').filter({ hasText: 'появится на шаге 2' })).toHaveCount(1);
  await openWorkPanel(page, 'solution');
  await card(page)
    .getByRole('button', { name: /Показать первый шаг/ })
    .click();
  await card(page)
    .getByRole('button', { name: /Следующий шаг/ })
    .click();
  await openWorkPanel(page, 'construction');
  await expect(page.locator('.object-row__hidden').filter({ hasText: 'появится на шаге' })).toHaveCount(0);
});

test('a teacher deletes the whole solution from the entry, and undo brings it back', async ({ page }) => {
  await writeTwoSteps(page);
  await editor(page).getByRole('button', { name: '‹ К задаче', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить решение', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Написать решение', exact: true })).toBeVisible();
  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Изменить решение', exact: true })).toBeVisible();
});
