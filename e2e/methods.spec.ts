import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseScale, nextFrames, openFigureEditor, waitForScene, waitForStoredWork } from './helpers';

async function openTask(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  // The collection is paged: found by name rather than by being near the top of it.
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await library.locator('.library-item').filter({ hasText: title }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue(title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

const method = (page: Page) => page.getByLabel('Метод решения', { exact: true });

async function showSolution(page: Page): Promise<void> {
  const solve = page.getByRole('button', { name: 'Решить', exact: true });
  if (await solve.isVisible()) await solve.click();
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('switching explanations preserves the question and camera while hiding the answer and every cue', async ({ page }) => {
  await openTask(page, 'Куб: угол между AB₁ и BC₁');
  await method(page).selectOption('coordinate');
  await showSolution(page);
  const question = await page.locator('.solution__question').textContent();
  const answer = await page.locator('.answer__value').textContent();
  const coordinates = await page.locator('.viewport canvas').boundingBox();
  const marker = page.locator('.viewport-labels .scene-label').filter({ hasText: /^A$/ }).first();
  const vertex = await marker.boundingBox();

  for (const choice of ['synthetic', 'coordinate', 'synthetic']) {
    await method(page).selectOption(choice);
    await expect(page.locator('.solution__question')).toHaveText(question!);
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await expect(page.locator('.step')).toHaveCount(0);
    await expect(page.locator('.scene-label--cue')).toHaveCount(0);
    await expect(page.getByText('Задача изменилась — решите заново.', { exact: true })).toHaveCount(0);
    await nextFrames(page);
    expect(await page.locator('.viewport canvas').boundingBox()).toEqual(coordinates);
    expect(await marker.boundingBox()).toEqual(vertex);
    await showSolution(page);
    expect(await page.locator('.answer__value').textContent()).toBe(answer);
  }
});

test('the chosen volume proof survives storage and reload while class progress resets', async ({ page }) => {
  await openTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  await method(page).selectOption('volume');
  await showSolution(page);
  await expect(page.locator('.steps')).not.toContainText('Смешанное произведение');
  const title = await page.getByLabel('Название задачи', { exact: true }).inputValue();
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue(title);
  await expect(method(page)).toHaveValue('volume');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.step')).toHaveCount(0);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Решить', exact: true })).toBeEnabled();
  await showSolution(page);
  await expect(page.locator('.answer__value')).toBeVisible();
});

test('an unsupported method explains its boundary and changes only by explicit choice', async ({ page }) => {
  await openTask(page, 'Куб: уравнение плоскости BDC₁');
  await method(page).selectOption('synthetic');
  await expect(method(page)).toHaveValue('synthetic');
  await expect(page.locator('.solution-method__reason')).not.toBeEmpty();
  await expect(page.locator('.center-status')).toContainText('Выберите доступный метод');
  await expect(page.locator('.center-status')).not.toContainText('Задача решена');
  await expect(page.getByRole('button', { name: 'Решить', exact: true })).toBeDisabled();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.scene-label--cue')).toHaveCount(0);
  await page.getByRole('button', { name: 'Выбрать: Координатно-векторный', exact: true }).click();
  await expect(method(page)).toHaveValue('coordinate');
  await showSolution(page);
  await expect(page.locator('.answer__value')).toBeVisible();
});

test('changing a scale preserves the selected explanation and the steps already discussed', async ({ page }) => {
  await openTask(page, 'Куб: угол между AB₁ и BC₁');
  await method(page).selectOption('synthetic');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  const first = await page.locator('.step__title').allTextContents();
  await chooseScale(page, 'масштаб a');
  await expect(method(page)).toHaveValue('synthetic');
  const after = await page.locator('.step__title').allTextContents();
  expect(after).toEqual(['Нормировка масштаба', ...first]);
  await expect(page.locator('.answer__value')).toHaveCount(0);
});


test('an unavailable reopened lesson can recover its explanation inside presentation', async ({ page }) => {
  await openTask(page, 'Куб: уравнение плоскости BDC₁');
  await method(page).selectOption('synthetic');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await page.getByRole('button', { name: 'Режим показа', exact: true }).click();
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(page.locator('.solution-method__reason')).not.toBeEmpty();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await page.getByRole('button', { name: 'Выбрать: Координатно-векторный', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.step')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(page.locator('.step')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Завершить показ', exact: true })).toBeVisible();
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
    await expect(method(page)).toHaveValue('synthetic');
    await expect(method(page).locator('option', { hasText: 'Геометрический' })).not.toContainText('недоступен');
    await showSolution(page);
    const geometric = await page.locator('.answer__value').textContent();
    expect(geometric).toBeTruthy();
    await expect(page.locator('.step').first()).toContainText(/призм|пирамид/);

    await method(page).selectOption('coordinate');
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await showSolution(page);
    expect(await page.locator('.answer__value').textContent()).toBe(geometric);
  });
}

/*
 * An octahedron is neither a prism nor a pyramid. The geometric method stays visible and
 * greyed out with the reason, and the coordinate one still answers (D-069).
 */
test('an octahedron measurement explains why the geometric argument is unavailable', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Шаблон многогранника').selectOption('octahedron');
  await page.getByLabel('Что найти').selectOption('solid-volume');
  await method(page).selectOption('coordinate');
  await expect(method(page).locator('option', { hasText: 'Геометрический' })).toContainText('недоступен');
  await page.getByText('Выбрать и сравнить методы', { exact: true }).click();
  // «Метод объёмов» also names the geometric one in its own reason, so anchor the match.
  await expect(page.locator('.solution-method__options li').filter({ hasText: /^Геометрический/ }))
    .toContainText('не призма и не пирамида');
  await showSolution(page);
  await expect(page.locator('.answer__value')).toBeVisible();
});

for (const title of ['Цилиндр: объём по радиусу и высоте', 'Конус: площадь полной поверхности', 'Шар: объём по радиусу', 'Цилиндр: поперечное сечение']) {
  test(`a formula-only task names its method without an unavailable comparison: ${title}`, async ({ page }) => {
    await openTask(page, title);
    await expect(page.locator('.solution-method__name')).toHaveText('По формулам тела');
    await expect(method(page)).toHaveCount(0);
    await expect(page.getByText('Выбрать и сравнить методы', { exact: true })).toHaveCount(0);
    await waitForStoredWork(page);
    await page.reload();
    await page.waitForSelector('.viewport canvas');
    await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue(title);
    await nextFrames(page);
    await page.getByRole('button', { name: 'Режим показа', exact: true }).click();
    await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
    await expect(page.locator('.solution-method__name')).toHaveText('По формулам тела');
    await expect(page.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
    await expect(page.locator('.answer__value')).toBeVisible();
  });
}
