import { expect, test, type Page } from '@playwright/test';
import { clickScene, openExtraPoints, pointDefs, SPOT, sceneSwitch, waitForScene } from './helpers';

/**
 * Оформление линий. Проверяется на развёртке: в SVG цвет и толщина видны прямо
 * в разметке, а в WebGL-сцене их из браузерного теста не разобрать — за неё
 * отвечают модульные тесты правила видимости.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Проводит диагональ грани и открывает её единый инспектор. */
async function drawAndOpenStyle(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, SPOT.faceFree);
  await clickScene(page, SPOT.faceFreeOther);
  await expect(page.getByTestId('segment-inspector')).toHaveCount(0);

  // Последняя строка в группе «Построенные» — только что проведённый отрезок.
  await page.locator('.segment-group').filter({ hasText: 'Построенные' }).getByTestId('segment-row').last().click();
  await expect(page.getByTestId('segment-inspector')).toHaveCount(1);
}

test('единый инспектор управляет геометрией, вектором и удалением', async ({ page }) => {
  await drawAndOpenStyle(page);
  const inspector = page.getByTestId('segment-inspector');
  const name = inspector.locator('.segment-inspector__head strong');
  const before = (await name.textContent()) ?? '';

  // Все элементы управления пригодны для мыши, касания и интерактивной доски.
  for (const button of await inspector.getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(40);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  }

  await inspector.getByRole('button', { name: 'Продолжить как прямую' }).click();
  await expect(inspector.getByRole('button', { name: 'Продолжить как прямую' })).toHaveAttribute('aria-pressed', 'true');

  // Происхождение линии не является редактируемым оформлением.
  await expect(inspector.getByRole('button', { name: 'Ребро', exact: true })).toHaveCount(0);
  await expect(inspector.getByRole('button', { name: 'Построение', exact: true })).toHaveCount(0);

  await inspector.getByRole('button', { name: /^Вектор .+ → .+$/ }).click();
  await expect(inspector.getByRole('button', { name: 'Продолжить как прямую' })).toHaveAttribute('aria-pressed', 'false');
  await inspector.getByRole('button', { name: /^Обратить вектор:/ }).click();
  await expect(name).not.toHaveText(before);

  // Продолженная прямая снова снимает вектор: у прямой нет конечной стрелки.
  await inspector.getByRole('button', { name: 'Продолжить как прямую' }).click();

  await inspector.getByRole('button', { name: 'К списку' }).click();
  await expect(page.getByTestId('segment-row').filter({ hasText: 'прямая' })).toHaveCount(1);
  await page.getByTestId('segment-row').filter({ hasText: 'прямая' }).click();

  await openExtraPoints(page);
  await expect(pointDefs(page)).toHaveCount(2);
  await inspector.getByRole('button', { name: 'Удалить отрезок' }).click();
  await expect(inspector).toHaveCount(0);
  await expect(page.locator('.segment-group').filter({ hasText: 'Построенные' })).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(0);
});

test('«убрать построенные» удаляет отрезки вместе с созданными для них точками', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: 'К списку' }).click();
  await openExtraPoints(page);
  await expect(pointDefs(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'убрать построенные' }).click();
  await expect(page.locator('.segment-group').filter({ hasText: 'Построенные' })).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(0);
});

test('цвет и жирность отрезка доходят до развёртки', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет красный/ }).click();
  await page.getByRole('button', { name: 'Жирная', exact: true }).click();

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
  await page.getByRole('button', { name: /^Вектор .+ → .+$/ }).click();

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
  await page.getByRole('button', { name: 'Жирная', exact: true }).click();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Сцены' }).click();
  await page.getByRole('button', { name: 'Экспорт', exact: true }).click();
  await page.getByRole('button', { name: 'Скопировать ссылку' }).click();
  await expect(page.locator('.toast')).toContainText('Ссылка');
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toContain('#s=');

  await page.goto(url);
  const confirmShare = page.getByRole('button', { name: 'Открыть сцену' });
  if (await confirmShare.isVisible()) await confirmShare.click();
  await waitForScene(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const line = page.locator('.net-drawn').first();
  await expect(line).toHaveAttribute('stroke', '#2563eb');
  await expect(line).toHaveAttribute('stroke-width', '4.5');
});

test('«пунктир» включён сразу и по-прежнему выключается', async ({ page }) => {
  const toggle = sceneSwitch(page, 'пунктир');
  await expect(toggle).toHaveCount(1);
  await expect(toggle.locator('input')).toBeChecked();

  await toggle.click();
  await expect(toggle.locator('input')).not.toBeChecked();
  // Сцена пережила переключение: пересчёт видимости идёт в том же кадре.
  await expect(page.locator('.viewport canvas')).toBeVisible();

  await toggle.click();
  await expect(toggle.locator('input')).toBeChecked();
});
