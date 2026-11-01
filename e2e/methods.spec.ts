import { openWorkPanel } from './helpers';
import { openTaskFields } from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseMethod,
  chooseScale,
  exitWalkthrough,
  expectMethod,
  expectMethodAvailable,
  expectOpenedTask,
  nextFrames,
  openFigureEditor,
  openLibraryTaskWithMethod,
  openTaskbookTask,
  openWalkthrough,
  showAllSteps,
  showAnswer,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
  walkthroughEntry,
} from './helpers';

/** The walkthrough opened (if it is not yet), every step and the answer shown. */
async function showSolution(page: Page): Promise<void> {
  if (await walkthroughEntry(page).isVisible()) await openWalkthrough(page);
  await showAllSteps(page);
  await showAnswer(page);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('switching explanations preserves the question and camera while hiding the answer and every cue', async ({ page }) => {
  await openTaskbookTask(page, 'Куб: угол между AB₁ и BC₁');
  await chooseMethod(page, 'coordinate');
  await showSolution(page);
  const question = await page.locator('.solution__question').textContent();
  const answer = await page.locator('.answer__value').textContent();
  const coordinates = await page.locator('.viewport canvas').boundingBox();
  const marker = page.locator('.viewport-labels .scene-label').filter({ hasText: /^A$/ }).first();
  const vertex = await marker.boundingBox();

  for (const choice of ['synthetic', 'coordinate', 'synthetic']) {
    await chooseMethod(page, choice);
    await expect(page.locator('.solution__question')).toHaveText(question!);
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await expect(page.locator('.step')).toHaveCount(0);
    await expect(page.locator('.scene-label--cue')).toHaveCount(0);
    await nextFrames(page);
    expect(await page.locator('.viewport canvas').boundingBox()).toEqual(coordinates);
    expect(await marker.boundingBox()).toEqual(vertex);
    await showSolution(page);
    expect(await page.locator('.answer__value').textContent()).toBe(answer);
  }
});

test('the chosen volume proof and its deliberate disclosure survive storage and reload', async ({ page }) => {
  await openTaskbookTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  await chooseMethod(page, 'volume');
  await showSolution(page);
  await expect(page.locator('.steps')).not.toContainText('Смешанное произведение');
  const titles = await page.locator('.step__title').allTextContents();
  const answer = await page.locator('.answer__value').textContent();
  const title = (await page.getByLabel('Название задачи', { exact: true }).getAttribute('placeholder')) ?? '';
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expectOpenedTask(page, title);
  // The matching saved disclosure returns once the proof is validated afresh: the same walkthrough,
  // open at the same steps and showing the same answer.
  await expect(walkthroughCard(page)).toBeVisible();
  await expectMethod(page, 'volume');
  await expect(page.locator('.step__title')).toHaveText(titles);
  await expect(page.locator('.answer__value')).toHaveText(answer!);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await exitWalkthrough(page);
  await expect(walkthroughEntry(page)).toBeEnabled();
  // A fresh open of the same task starts with its answer hidden.
  await openTaskbookTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  await chooseMethod(page, 'volume');
  await openWalkthrough(page);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.step')).toHaveCount(0);
});

test('an unsupported method explains its boundary and changes only by explicit choice', async ({ page }) => {
  // The list offers a method that cannot answer the task only as a disabled radio, so the lesson
  // arrives with it saved — as a file or an old edit would bring it.
  await openLibraryTaskWithMethod(page, 'Куб: уравнение плоскости BDC₁', 'synthetic');
  await expectMethodAvailable(page, 'synthetic', false);
  await expectMethod(page, 'synthetic');
  await expect(page.locator('.solution-method__reason')).not.toBeEmpty();
  await expect(page.locator('.center-status')).toContainText('Выберите доступный метод');
  await expect(page.locator('.center-status')).not.toContainText('Решение готово');
  await expect(walkthroughEntry(page)).toBeDisabled();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.scene-label--cue')).toHaveCount(0);
  await page.getByRole('button', { name: 'Выбрать: Координатно-векторный', exact: true }).click();
  await expectMethod(page, 'coordinate');
  await showSolution(page);
  await expect(page.locator('.answer__value')).toBeVisible();
});

test('changing a scale preserves the selected explanation and the steps already discussed', async ({ page }) => {
  await openTaskbookTask(page, 'Куб: угол между AB₁ и BC₁');
  await chooseMethod(page, 'synthetic');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  const first = await page.locator('.step__title').allTextContents();
  await chooseScale(page, 'масштаб a');
  await expectMethod(page, 'synthetic');
  // The solution is rebuilt for the new scale, so the steps come back with the scale step in front.
  await expect(page.locator('.step__title')).toHaveText(['Нормировка масштаба', ...first]);
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

test('an unavailable reopened lesson recovers its explanation from the problem column and opens the walkthrough', async ({ page }) => {
  await openLibraryTaskWithMethod(page, 'Куб: уравнение плоскости BDC₁', 'synthetic');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openWorkPanel(page, 'problem');
  await expect(page.locator('.solution-method__reason')).not.toBeEmpty();
  await expect(walkthroughEntry(page)).toBeDisabled();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await page.getByRole('button', { name: 'Выбрать: Координатно-векторный', exact: true }).click();
  const card = await openWalkthrough(page);
  await expect(card.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.step')).toHaveCount(0);
  await card.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(page.locator('.step')).toHaveCount(1);
});

/*
 * The same two task kinds over a polyhedron are not formula-only (D-091): the class can
 * be shown V = S·h or the coordinate decomposition, so the ordinary control and its
 * comparison must be on screen — and the two arguments must reach the same answer.
 */
for (const [title, closing] of [
  ['Правильная четырёхугольная пирамида: объём', 'Объём пирамиды SABCD'],
  ['Правильная шестиугольная призма: полная поверхность', 'Площадь полной поверхности'],
] as const) {
  test(`a polyhedron volume or surface task compares both arguments: ${title}`, async ({ page }) => {
    await openTaskbookTask(page, title);
    await expect(page.locator('.solution-method__name')).toHaveCount(0);
    // The task book prepares the argument a teacher teaches from.
    await expectMethod(page, 'synthetic');
    await expectMethodAvailable(page, 'synthetic', true);
    await showSolution(page);
    const geometric = await page.locator('.answer__value').textContent();
    expect(geometric).toBeTruthy();
    // The geometric argument is the polyhedron's own: its last step is the formula of the solid.
    await expect(page.locator('.step__title').last()).toHaveText(closing);

    await chooseMethod(page, 'coordinate');
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await showSolution(page);
    expect(await page.locator('.answer__value').textContent()).toBe(geometric);
  });
}

/*
 * A regular octahedron is two equal square pyramids, so the geometric method answers its volume
 * (src/solve/regularOctahedronSchool.ts) and agrees with the coordinate one.
 */
test('an octahedron volume is available to the geometric argument and agrees with the coordinate one', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('octahedron');
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('solid-volume');
  await chooseMethod(page, 'coordinate');
  await expectMethodAvailable(page, 'synthetic', true);
  await showSolution(page);
  const coordinate = await page.locator('.answer__value').textContent();
  expect(coordinate).toBeTruthy();

  await chooseMethod(page, 'synthetic');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await showSolution(page);
  // A regular octahedron is two pyramids: the proof finds both heights.
  await expect(page.locator('.step__title').filter({ hasText: 'Высоты двух пирамид' })).toHaveCount(1);
  expect(await page.locator('.answer__value').textContent()).toBe(coordinate);
});

for (const title of [
  'Цилиндр: объём по радиусу и высоте',
  'Конус: площадь полной поверхности',
  'Шар: объём по радиусу',
  'Цилиндр: поперечное сечение',
]) {
  test(`a formula-only task names its method without an unavailable comparison: ${title}`, async ({ page }) => {
    await openTaskbookTask(page, title);
    await expect(page.locator('.solution-method__name')).toHaveText('По формулам тела');
    await expect(page.getByRole('button', { name: /^Метод решения:/ })).toHaveCount(0);
    await waitForStoredWork(page);
    await page.reload();
    await page.waitForSelector('.viewport canvas');
    await expectOpenedTask(page, title);
    await nextFrames(page);
    const card = await openWalkthrough(page);
    await expect(card.locator('.solution-method__name')).toHaveText('По формулам тела');
    await expect(card.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await card.getByRole('button', { name: 'Показать ответ', exact: true }).click();
    await expect(page.locator('.answer__value')).toBeVisible();
  });
}
