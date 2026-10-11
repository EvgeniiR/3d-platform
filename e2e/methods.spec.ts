import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseMethod, chooseScale, focusStep, expectMethod, expectMethodAvailable, nextFrames, openFigureEditor, showAllSteps, showAnswer, waitForScene, waitForStoredWork, expectOpenedTask, openLibraryTaskWithMethod, openWalkthrough, walkthroughEntry } from './helpers';

async function openTask(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Все задачи' }).click();
  // The collection is paged: found by name rather than by being near the top of it.
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await library.locator('.library-item').filter({ hasText: title }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expectOpenedTask(page, title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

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
  await openTask(page, 'Куб: угол между AB₁ и BC₁');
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

test('the chosen volume proof survives storage and reload while class progress resets', async ({ page }) => {
  await openTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  await chooseMethod(page, 'volume');
  await showSolution(page);
  await expect(page.locator('.steps')).not.toContainText('Смешанное произведение');
  const title = (await page.getByLabel('Название задачи', { exact: true }).getAttribute('placeholder')) ?? '';
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expectOpenedTask(page, title);
  await expectMethod(page, 'volume');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.step')).toHaveCount(0);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(walkthroughEntry(page)).toBeEnabled();
  await showSolution(page);
  await expect(page.locator('.answer__value')).toBeVisible();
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
  await openTask(page, 'Куб: угол между AB₁ и BC₁');
  await chooseMethod(page, 'synthetic');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  const first = await page.locator('.step__title').allTextContents();
  await chooseScale(page, 'масштаб a');
  await expectMethod(page, 'synthetic');
  const after = await page.locator('.step__title').allTextContents();
  expect(after).toEqual(['Нормировка масштаба', ...first]);
  await expect(page.locator('.answer__value')).toHaveCount(0);
});


test('an unavailable reopened lesson recovers its explanation from the problem column and opens the walkthrough', async ({ page }) => {
  await openLibraryTaskWithMethod(page, 'Куб: уравнение плоскости BDC₁', 'synthetic');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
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
for (const title of ['Правильная четырёхугольная пирамида: объём', 'Правильная шестиугольная призма: полная поверхность']) {
  test(`a polyhedron volume or surface task compares both arguments: ${title}`, async ({ page }) => {
    await openTask(page, title);
    await expect(page.locator('.solution-method__name')).toHaveCount(0);
    // The task book prepares the argument a teacher teaches from.
    await expectMethod(page, 'synthetic');
    await expectMethodAvailable(page, 'synthetic', true);
    await showSolution(page);
    const geometric = await page.locator('.answer__value').textContent();
    expect(geometric).toBeTruthy();
    await expect(await focusStep(page, 1)).toContainText(/призм|пирамид/);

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
  await page.getByLabel('Что найти').selectOption('solid-volume');
  await chooseMethod(page, 'coordinate');
  await expectMethodAvailable(page, 'synthetic', true);
  await showSolution(page);
  const coordinate = await page.locator('.answer__value').textContent();
  expect(coordinate).toBeTruthy();

  await chooseMethod(page, 'synthetic');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await showSolution(page);
  await expect(await focusStep(page, 1)).toContainText(/пирамид/);
  expect(await page.locator('.answer__value').textContent()).toBe(coordinate);
});

for (const title of ['Цилиндр: объём по радиусу и высоте', 'Конус: площадь полной поверхности', 'Шар: объём по радиусу', 'Цилиндр: поперечное сечение']) {
  test(`a formula-only task names its method without an unavailable comparison: ${title}`, async ({ page }) => {
    await openTask(page, title);
    await expect(page.locator('.solution-method__name')).toHaveText('По формулам тела');
    await expect(page.getByRole('button', { name: /^Сменить/ })).toHaveCount(0);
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
