import { expect, test } from './fixtures';
import { FOLD_VIEW_MIN_NORMAL_SHARE } from '../src/geometry/foldView';
import { SPOT, canvas, clickScene, nextFrames, openFigureEditor, openObjectCatalog, pointDefs, waitForScene } from './helpers';

/**
 * Складывание фигуры в развёртку. Проверяется то, чего не видно модулю: что сцена
 * доживает до конца движения, что раскрытая фигура не притворяется рабочей
 * и что вернуться к работе можно, не догадываясь как.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
});

function slider(page: import('@playwright/test').Page) {
  return page.getByLabel('Степень раскрытия фигуры');
}

/**
 * Ползунок раскрытия появляется поверх чертежа вместе с самим показом: постоянного
 * места под сценой у него больше нет. Открывает его кнопка рельса.
 */
async function openFold(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('button', { name: 'Разложить' }).click();
  await expect(slider(page)).toBeVisible();
}

test('кнопка разворачивает фигуру и складывает обратно', async ({ page }) => {
  const button = page.getByRole('button', { name: 'Разложить' });
  await expect(slider(page)).toBeHidden();

  await button.click();
  // Движение идёт около полутора секунд и заканчивается полным раскрытием.
  await expect(page.getByRole('button', { name: 'Сложить' })).toBeVisible({ timeout: 5000 });
  await expect(slider(page)).toHaveValue('100');
  await expect(canvas(page)).toBeVisible();

  await page.getByRole('button', { name: 'Сложить' }).click();
  await expect(page.getByRole('button', { name: 'Разложить' })).toBeVisible({ timeout: 5000 });
  await expect(slider(page)).toHaveValue('0');
});

test('по раскрытой фигуре точки не ставятся', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await openFold(page);
  await slider(page).fill('100');

  // Показана преобразованная копия, а не модель: щёлкать не по чему.
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(0);
});

test('любой режим складывает фигуру обратно', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await openFold(page);
  await slider(page).fill('100');
  await expect(slider(page)).toHaveValue('100');

  // Учитель у доски не должен догадываться, почему перестало работать: взялся за
  // инструмент — фигура сложилась сама, а показ закрылся вместе с ней.
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  await expect(slider(page)).toBeHidden();

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('на середине раскрытия грани держатся друг за друга', async ({ page }) => {
  await openFold(page);
  await slider(page).fill('50');

  // Подписи вершин едут вместе с гранями и дублируются: у куба вершина попадает
  // на развёртку трижды, поэтому подписей заметно больше восьми. Ждём саму подпись,
  // а не время: раскрытие доезжает до подписей за кадр, а кадр бывает и медленным.
  await expect
    .poll(async () => (await page.locator('.viewport-labels .scene-label__name').allTextContents())
      .filter((name) => name === 'A').length)
    .toBeGreaterThan(1);
  await expect(canvas(page)).toBeVisible();
});

test('the complete net is framed and folding restores the previous camera', async ({ page }) => {
  const viewport = page.locator('.viewport');
  const original = await page.locator('[data-point-label="A"]').boundingBox();
  if (!original) throw new Error('Vertex A is not visible before unfolding');

  await openFold(page);
  await slider(page).fill('100');
  await expect(slider(page)).toHaveValue('100');

  const viewportBox = await viewport.boundingBox();
  if (!viewportBox) throw new Error('The viewport is not visible');
  const labels = page.locator('.viewport-labels .scene-label:visible');
  await expect.poll(() => labels.count()).toBeGreaterThan(8);
  const centres = await labels.evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }));
  expect(centres.every(({ x, y }) =>
    x >= viewportBox.x && x <= viewportBox.x + viewportBox.width
    && y >= viewportBox.y && y <= viewportBox.y + viewportBox.height)).toBe(true);

  await slider(page).fill('0');
  await expect.poll(async () => {
    const restored = await page.locator('[data-point-label="A"]').boundingBox();
    if (!restored) return Number.POSITIVE_INFINITY;
    return Math.max(
      Math.abs(restored.x - original.x),
      Math.abs(restored.y - original.y),
      Math.abs(restored.width - original.width),
      Math.abs(restored.height - original.height),
    );
  }).toBeLessThan(1);
});

test('a cone unfolds through intermediate states into its existing net', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Шаблон многогранника').selectOption('cone');

  await expect(page.getByRole('button', { name: 'Разложить' })).toBeVisible();
  await openFold(page);
  await slider(page).fill('10');
  await expect(slider(page)).toHaveValue('10');
  await expect(canvas(page)).toBeVisible();
  const movingNames = page.locator('.viewport-labels .scene-label__name:visible');
  await expect(movingNames.filter({ hasText: /^O$/ })).toHaveCount(1);
  await expect(movingNames.filter({ hasText: /^S$/ })).toHaveCount(1);
  const apex = movingNames.filter({ hasText: /^S$/ });
  const initialApex = await apex.boundingBox();
  if (!initialApex) throw new Error('The moving cone apex label is not visible');

  for (const progress of ['50']) {
    await slider(page).fill(progress);
    await expect(slider(page)).toHaveValue(progress);
    await expect.poll(async () => {
      const current = await apex.boundingBox();
      if (!current) return Number.POSITIVE_INFINITY;
      return Math.max(
        Math.abs(current.x - initialApex.x),
        Math.abs(current.y - initialApex.y),
      );
    }).toBeLessThan(1);
  }

  await slider(page).fill('99');
  await expect(slider(page)).toHaveValue('99');
  await nextFrames(page);
  const almostFinalApex = await apex.boundingBox();
  if (!almostFinalApex) throw new Error('The almost-final cone apex label is not visible');

  await slider(page).fill('100');
  await expect(page.getByRole('button', { name: 'Сложить' })).toBeVisible();
  await expect(slider(page)).toHaveValue('100');
  await expect(canvas(page)).toHaveAttribute('data-fold-sheet-normal-share', /.+/);
  await nextFrames(page);
  await expect.poll(async () => {
    const current = await apex.boundingBox();
    if (!current) return Number.POSITIVE_INFINITY;
    return Math.max(
      Math.abs(current.x - almostFinalApex.x),
      Math.abs(current.y - almostFinalApex.y),
    );
  }).toBeLessThan(1);
  await expect(movingNames.filter({ hasText: /^O$/ })).toHaveCount(1);
  await expect(movingNames.filter({ hasText: /^S$/ })).toHaveCount(1);
});

test('front and side views frame the final cone net above an edge-on angle', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Шаблон многогранника').selectOption('cone');

  for (const view of ['спереди', 'сбоку']) {
    await page.getByRole('button', { name: view, exact: true }).click();
    await page.getByRole('button', { name: 'Разложить' }).click();
    await expect(slider(page)).toBeVisible();
    await slider(page).fill('100');
    await expect.poll(async () => Number(
      await canvas(page).getAttribute('data-fold-sheet-normal-share'),
    )).toBeGreaterThanOrEqual(FOLD_VIEW_MIN_NORMAL_SHARE - 1e-6);

    await slider(page).fill('0');
    await expect(canvas(page)).not.toHaveAttribute('data-fold-sheet-normal-share', /.+/);
  }
});

test('replacing an unfolding cone with a sphere closes the fold lifecycle', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Шаблон многогранника').selectOption('cone');
  await openFold(page);
  await slider(page).fill('50');
  await expect(slider(page)).toHaveValue('50');

  await openFigureEditor(page);
  await page.getByLabel('Шаблон многогранника').selectOption('sphere');
  await expect(slider(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Разложить' })).toHaveCount(0);
  await expect(canvas(page)).toBeVisible();
});
