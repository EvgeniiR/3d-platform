import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { canvas, clickScene, findPointSpot, openObjectCatalog, pointDefs, waitForScene, openTaskFields } from './helpers';

/**
 * Точки на отрезках: по диагонали грани, по отрезку внутри фигуры, в пересечении
 * и на пунктирном продолжении. Всё это не видно модульным тестам — там нет ни луча,
 * ни порядка разбора попаданий.
 */

/** Экранные места вершин ищем по подписям — приём тот же, что в проверках переноса. */
async function vertexSpots(page: Page, names: string[]): Promise<[number, number][]> {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spots: [number, number][] = [];
  for (const name of names) spots.push(await findPointSpot(page, name));
  return spots;
}

/** Отрезок между двумя вершинами: два щелчка в режиме построения. */
async function drawSegment(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, from);
  await clickScene(page, to);
}

function drawnRows(page: Page) {
  return page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
});

test('точка ставится на проведённой диагонали, а не на грани под ней', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await expect(drawnRows(page)).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // Середина диагонали по экрану: из-за перспективы доля может выйти не ровно 1/2,
  // поэтому проверяем главное — точка легла на диагональ, а не на грань под ней.
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);

  await expect(pointDefs(page)).toHaveCount(1);
  await expect(pointDefs(page).first()).toHaveText(/AB₁/);
  await expect(pointDefs(page).first()).not.toHaveText(/на грани/);
});

test('щелчок в пересечении диагоналей даёт точку пересечения', async ({ page }) => {
  const [a, b1, b, a1] = await vertexSpots(page, ['A', 'B1', 'B', 'A1']);
  await drawSegment(page, a, b1);
  await drawSegment(page, b, a1);
  await expect(drawnRows(page)).toHaveCount(2);

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);

  // Диагонали грани пересекаются в её центре — площадка обязана назвать это пересечением.
  await expect(pointDefs(page).filter({ hasText: 'пересечение' })).toHaveCount(1);
});

test('продолжение включается в инспекторе отрезка и по нему ставится точка', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);

  await drawnRows(page).filter({ hasText: 'AB₁' }).click();
  const extend = page.getByRole('button', { name: /Продолжить как прямую/ });
  await expect(extend).toHaveAttribute('aria-pressed', 'false');
  await extend.click();
  await expect(extend).toHaveAttribute('aria-pressed', 'true');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // За концом B1 по той же прямой — это уже вне куба, на пунктире.
  await clickScene(page, [b1[0] + (b1[0] - a[0]) * 0.25, b1[1] + (b1[1] - a[1]) * 0.25]);

  // Инспектор отрезка занимает колонку целиком — список точек ждёт в каталоге.
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'на прямой' })).toHaveCount(1);
});

test('точка на отрезке остаётся на нём при переносе вершины', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);
  const before = await pointDefs(page).first().textContent();

  // Тащим вершину: определение точки не меняется, меняется только её место.
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  await page.mouse.move(box.x + box.width * spot[0], box.y + box.height * spot[1]);
  await page.mouse.down();
  for (let step = 1; step <= 6; step += 1) {
    await page.mouse.move(box.x + box.width * (spot[0] + 0.012 * step), box.y + box.height * spot[1]);
  }
  await page.mouse.up();

  await expect(pointDefs(page).first()).toHaveText(before ?? '');
});

/**
 * Esc — лестница выхода. Проверяется порядок ступенек: пока начатое действие есть,
 * нажатие отменяет только его и инструмент не трогает; когда отменять нечего, то же
 * нажатие возвращает рабочее место в исходное положение.
 */
test('Esc сначала отменяет начатое, а потом возвращает рабочее место в исходное', async ({ page }) => {
  const [a] = await vertexSpots(page, ['A']);
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, a);
  await expect(page.locator('.center-status')).toContainText('Отрезок начат в');

  // Первое нажатие снимает начатый отрезок, но остаётся в том же инструменте.
  await page.keyboard.press('Escape');
  await expect(page.locator('.center-status')).not.toContainText('Отрезок начат в');
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' })).toHaveAttribute('aria-pressed', 'true');
  await expect(drawnRows(page)).toHaveCount(0);

  // Второе — уже нечего отменять: инструмент «Выбрать» и обзор в левой колонке.
  await page.keyboard.press('Escape');
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.column--left [data-figure-route]').first())
    .toHaveAttribute('data-figure-route', 'overview');
});

test('Esc снимает выделение объекта и закрывает его инспектор', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await drawnRows(page).last().click();
  await expect(page.getByTestId('segment-inspector')).toHaveCount(1);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('segment-inspector')).toHaveCount(0);
  await expect(page.locator('.column--left [data-figure-route]').first())
    .toHaveAttribute('data-figure-route', 'overview');
});

/**
 * Ожидание данных задачи — начатое дело, а не состояние по умолчанию. Прежде площадка
 * встречала им и после перезагрузки, и после «Новой задачи»: плашка над чертежом требовала
 * выбрать точку, а щелчок по фигуре попадал в условие вместо выделения объекта.
 */
test('перезагрузка не включает выбор данных задачи, а Esc его останавливает', async ({ page }) => {
  await expect(page.locator('.capture-bar')).toHaveCount(0);

  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.capture-bar')).toHaveCount(0);

  // Ожидание данных включает явное действие — щелчок по строке слота в правой колонке.
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(page);
  await page.locator('.column--right').getByRole('button', { name: /Выбрать на чертеже/ }).first().click();
  await expect(page.locator('.capture-bar')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
});
