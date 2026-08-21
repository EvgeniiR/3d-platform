import { expect, test } from './fixtures';
import { SPOT, canvas, clickScene, openObjectCatalog, pointDefs, waitForScene } from './helpers';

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
