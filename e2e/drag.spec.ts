import { expect, test } from '@playwright/test';
import {
  ON_FACE_SNAPPED,
  SPOT,
  clickScene,
  dragScene,
  findPointSpot,
  openExtraPoints,
  pointDefs,
  vertexInputs,
  waitForScene,
} from './helpers';

/**
 * Перетаскивание проверяется только здесь: рейкаст по плоскости сноса и захват
 * указателя модульным тестам не видны. Сама арифметика перевода места в определение
 * закрыта тестами в src/model/drag.test.ts, поэтому тут проверяются инварианты —
 * что точка сдвинулась, осталась на узлах сетки и вернулась по отмене.
 */

/** Значения полей таблицы вершин. */
function coordValues(page: import('@playwright/test').Page): Promise<string[]> {
  return vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('точку на грани можно протащить, и она остаётся точкой на грани', async ({ page }) => {
  await openExtraPoints(page);
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, SPOT.faceFree);
  const before = await pointDefs(page).first().textContent();

  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0] + 0.06, spot[1] - 0.08]);

  // Вид определения не меняется — только числа, и те по-прежнему кратны четверти.
  await expect(pointDefs(page).first()).toHaveText(ON_FACE_SNAPPED);
  expect(await pointDefs(page).first().textContent()).not.toBe(before);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('Ctrl+Z возвращает точку на прежнее место одним нажатием', async ({ page }) => {
  await openExtraPoints(page);
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, SPOT.faceFree);
  const before = await pointDefs(page).first().textContent();

  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0] + 0.06, spot[1] - 0.08]);
  expect(await pointDefs(page).first().textContent()).not.toBe(before);

  await page.keyboard.press('Control+z');
  await expect(pointDefs(page).first()).toHaveText(before ?? '');
});

test('вершина едет по узлам сетки, и отмена возвращает её', async ({ page }) => {
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const before = await coordValues(page);

  const spot = await findPointSpot(page, 'A');
  await dragScene(page, spot, [spot[0] + 0.09, spot[1] + 0.05]);

  const after = await coordValues(page);
  const changed = after.filter((value, index) => value !== before[index]);
  expect(changed.length).toBeGreaterThan(0);
  // Точное число зависит от проекции, а вот кратность половине — нет.
  for (const value of changed) expect(value).toMatch(/^-?\d+(\/2)?$/);

  // Правка вершины разводит фигуру с заготовкой, и панель об этом предупреждает.
  // Рядом может стоять предупреждение о неплоской грани — оно про другое.
  await expect(page.locator('.callout--warning').filter({ hasText: 'вручную' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вернуть заготовку' })).toBeVisible();

  // Диагональный перенос вершины куба уводит её из плоскостей боковых граней.
  // Валидатор блокирует такую поверхность и предлагает поддерживаемую выпуклую модель.
  await expect(page.locator('.callout--error').filter({ hasText: 'не является плоской' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Построить выпуклую оболочку' })).toBeVisible();

  await page.getByRole('button', { name: 'Отменить' }).click();
  expect(await coordValues(page)).toEqual(before);
  // Вершина вернулась — ошибка поверхности снялась сама.
  await expect(page.locator('.callout--error').filter({ hasText: 'не является плоской' })).toBeHidden();
});

test('перенос по высоте включается кнопкой, без клавиатуры', async ({ page }) => {
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  await page.getByRole('button', { name: 'вверх и вниз' }).click();
  const before = await coordValues(page);

  const spot = await findPointSpot(page, 'A');
  await dragScene(page, spot, [spot[0], spot[1] - 0.12]);

  const after = await coordValues(page);
  const changed = after.map((value, index) => (value === before[index] ? -1 : index)).filter((index) => index >= 0);
  expect(changed.length).toBeGreaterThan(0);
  // В строке таблицы четыре поля: имя, x, y, z. Меняться должно только последнее.
  for (const index of changed) expect(index % 4).toBe(3);
});

test('вращение сцены с пустого места не двигает точки', async ({ page }) => {
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const before = await coordValues(page);

  // Угол канваса заведомо пуст: там начинается вращение камеры, а не перетаскивание.
  await dragScene(page, [0.06, 0.9], [0.3, 0.7]);

  expect(await coordValues(page)).toEqual(before);
  await expect(page.getByRole('button', { name: 'Отменить' })).toBeDisabled();
});
