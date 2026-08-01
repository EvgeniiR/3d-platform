import { expect, test, type Page } from '@playwright/test';
import { clickScene, SPOT, sceneSwitch, waitForScene } from './helpers';

/**
 * Оформление линий. Проверяется на развёртке: в SVG цвет и толщина видны прямо
 * в разметке, а в WebGL-сцене их из браузерного теста не разобрать — за неё
 * отвечают модульные тесты правила видимости.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Проводит диагональ грани и раскрывает оформление её фишки. */
async function drawAndOpenStyle(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, SPOT.faceFree);
  await clickScene(page, SPOT.faceFreeOther);
  await expect(page.getByTestId('segment-style')).toHaveCount(0);

  // Последняя фишка в группе «Построенные» — только что проведённый отрезок.
  await page.locator('.segment-group').first().locator('.chip__style').last().click();
  await expect(page.getByTestId('segment-style')).toHaveCount(1);
}

test('цвет и жирность отрезка доходят до развёртки', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет красный/ }).click();
  await page.getByRole('button', { name: 'жирный', exact: true }).click();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const line = page.locator('.net-drawn').first();
  await expect(line).toHaveAttribute('stroke', '#dc2626');
  await expect(line).toHaveAttribute('stroke-width', '4.5');
});

test('вектор рисует стрелку на конце', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('flat-arrow')).toHaveCount(0);

  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await page.getByRole('button', { name: 'вектор', exact: true }).click();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('flat-arrow').first()).toBeVisible();
});

test('оформление одинаково на развёртке и на выносном чертеже', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет зелёный/ }).click();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.locator('.net-drawn').first()).toHaveAttribute('stroke', '#15803d');

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  // Смотрим из вершины: при взгляде на основание боковая грань видна с ребра,
  // и лежащий на ней отрезок вырождается в точку — показывать было бы нечего.
  await page.getByLabel('Относительно чего строить чертёж').selectOption({ label: 'A' });
  await expect(page.locator('.proj-drawn').first()).toHaveAttribute('stroke', '#15803d');
});

test('оформление переживает ссылку на задачу', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет синий/ }).click();
  await page.getByRole('button', { name: 'жирный', exact: true }).click();

  await page.getByRole('button', { name: 'Ссылка' }).click();
  const url = page.url();
  expect(url).toContain('#');

  await page.goto(url);
  await waitForScene(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const line = page.locator('.net-drawn').first();
  await expect(line).toHaveAttribute('stroke', '#2563eb');
  await expect(line).toHaveAttribute('stroke-width', '4.5');
});

test('переключатель «пунктир» есть под сценой и включается', async ({ page }) => {
  const toggle = sceneSwitch(page, 'пунктир');
  await expect(toggle).toHaveCount(1);
  await expect(toggle.locator('input')).not.toBeChecked();

  await toggle.click();
  await expect(toggle.locator('input')).toBeChecked();
  // Сцена пережила переключение: пересчёт видимости идёт в том же кадре.
  await expect(page.locator('.viewport canvas')).toBeVisible();
});
