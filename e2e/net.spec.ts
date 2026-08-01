import { expect, test } from '@playwright/test';
import { clickScene, pointDefs, sceneSwitch, SPOT, waitForScene } from './helpers';

/**
 * Развёртка. Проверяется то, чего не видит модуль: что чертёж дошёл до экрана,
 * что щелчок по нему ставит ту же точку, что и щелчок по фигуре, и что оба
 * чертежа показывают одну и ту же работу.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Середина грани развёртки — по её многоугольнику, а не по долям канваса. */
async function faceCenter(page: import('@playwright/test').Page, index: number): Promise<[number, number]> {
  const box = await page.getByTestId('net-face').nth(index).boundingBox();
  if (!box) throw new Error(`Грань развёртки ${index} не отрисована`);
  return [box.x + box.width / 2, box.y + box.height / 2];
}

test('у куба развёртка из шести граней с подписанными длинами', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net')).toBeVisible();
  await expect(page.getByTestId('net-face')).toHaveCount(6);

  // Куб со стороной 4: все рёбра подписаны четвёрками.
  // allInnerTexts у SVG-элементов возвращает undefined — читаем textContent.
  const lengths = await page.getByTestId('net-length').allTextContents();
  expect(lengths.length).toBeGreaterThan(0);
  expect(new Set(lengths)).toEqual(new Set(['4']));

  // Топология развёртки куба задана однозначно: шесть граней дают дерево из пяти
  // сгибов, а из 24 сторон десять склеиваются попарно в эти сгибы — остальные
  // четырнадцать становятся линией разреза.
  await expect(page.locator('.net-fold')).toHaveCount(5);
  await expect(page.locator('.net-cut')).toHaveCount(14);
});

test('щелчок по развёртке ставит точку на грани, как и щелчок по фигуре', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  const [x, y] = await faceCenter(page, 0);
  await page.mouse.click(x, y);

  await expect(pointDefs(page)).toHaveCount(1);
  // Середина грани узнаётся отдельно и называется своим именем — та же привязка,
  // что и в 3D: развёртка не заводит своей математики.
  await expect(pointDefs(page).first()).toHaveText(/^центр [A-Z0-9]+$/);
});

test('точка с развёртки видна на фигуре, и наоборот', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await sceneSwitch(page, 'фигура рядом').click();

  // Ставим на развёртке. Подписей в сцене больше, чем точек: там ещё оси и начало
  // координат, поэтому считаем прирост, а не итог.
  const labels = page.locator('.viewport-labels .scene-label');
  const labelsBefore = await labels.count();
  const [x, y] = await faceCenter(page, 1);
  await page.mouse.click(x, y);
  await expect(pointDefs(page)).toHaveCount(1);
  // Точка появилась и в 3D-сцене: подпись рисует уже сцена, а не развёртка.
  await expect(labels).toHaveCount(labelsBefore + 1);

  // Ставим в сцене — развёртка подхватывает.
  const before = await page.getByTestId('net-name').count();
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(2);
  expect(await page.getByTestId('net-name').count()).toBeGreaterThan(before);
});

test('под курсором показано, что появится по щелчку', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-preview')).toHaveCount(0);

  const [x, y] = await faceCenter(page, 0);
  await page.mouse.move(x, y);
  // Та же функция, что и щелчок, — разойтись подсветка с делом не может.
  await expect(page.getByTestId('net-preview')).toHaveCount(1);
  await expect(page.getByTestId('net-preview')).toContainText(/центр/);
});

test('переключатель длин убирает подписи', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-length').first()).toBeVisible();

  await page.locator('label.switch').filter({ hasText: 'длины' }).click();
  await expect(page.getByTestId('net-length')).toHaveCount(0);
});
