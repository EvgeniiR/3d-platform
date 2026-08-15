import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { canvas, clickScene, findPointSpot, openExtraPoints, pointDefs, waitForScene } from './helpers';

/**
 * Точки на отрезках: по диагонали грани, по отрезку внутри фигуры, в пересечении
 * и на пунктирном продолжении. Всё это не видно модульным тестам — там нет ни луча,
 * ни порядка разбора попаданий.
 */

/** Экранные места вершин ищем по подписям — приём тот же, что в проверках переноса. */
async function vertexSpots(page: Page, names: string[]): Promise<[number, number][]> {
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const spots: [number, number][] = [];
  for (const name of names) spots.push(await findPointSpot(page, name));
  return spots;
}

/** Отрезок между двумя вершинами: два щелчка в режиме построения. */
async function drawSegment(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, from);
  await clickScene(page, to);
}

function drawnRows(page: Page) {
  return page.locator('.segment-group').filter({ hasText: 'Построенные' }).getByTestId('segment-row');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openExtraPoints(page);
});

test('точка ставится на проведённой диагонали, а не на грани под ней', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await expect(drawnRows(page)).toHaveCount(1);

  await page.getByRole('button', { name: 'Ставить точки' }).click();
  // Середина диагонали по экрану: из-за перспективы доля может выйти не ровно 1/2,
  // поэтому проверяем главное — точка легла на диагональ, а не на грань под ней.
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);

  await expect(pointDefs(page)).toHaveCount(1);
  await expect(pointDefs(page).first()).toHaveText(/AB1/);
  await expect(pointDefs(page).first()).not.toHaveText(/на грани/);
});

test('щелчок в пересечении диагоналей даёт точку пересечения', async ({ page }) => {
  const [a, b1, b, a1] = await vertexSpots(page, ['A', 'B1', 'B', 'A1']);
  await drawSegment(page, a, b1);
  await drawSegment(page, b, a1);
  await expect(drawnRows(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);

  // Диагонали грани пересекаются в её центре — площадка обязана назвать это пересечением.
  await expect(pointDefs(page).filter({ hasText: 'пересечение' })).toHaveCount(1);
});

test('продолжение включается в инспекторе отрезка и по нему ставится точка', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);

  await drawnRows(page).filter({ hasText: 'AB1' }).click();
  const extend = page.getByRole('button', { name: /Продолжить как прямую/ });
  await expect(extend).toHaveAttribute('aria-pressed', 'false');
  await extend.click();
  await expect(extend).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Ставить точки' }).click();
  // За концом B1 по той же прямой — это уже вне куба, на пунктире.
  await clickScene(page, [b1[0] + (b1[0] - a[0]) * 0.25, b1[1] + (b1[1] - a[1]) * 0.25]);

  await expect(pointDefs(page).filter({ hasText: 'на прямой' })).toHaveCount(1);
});

test('точка на отрезке остаётся на нём при переносе вершины', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);
  const before = await pointDefs(page).first().textContent();

  // Тащим вершину: определение точки не меняется, меняется только её место.
  await page.getByRole('button', { name: 'Двигать точки' }).click();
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
