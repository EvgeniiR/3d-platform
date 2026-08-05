import { expect, test } from '@playwright/test';
import { clickScene, pointDefs, SPOT, touchCancel, touchDrag, viewBoxOf, waitForScene } from './helpers';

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
  await expect(pointDefs(page).first()).toHaveText(/^центр грани [A-Z0-9]+$/);
});

test('точка с развёртки видна на фигуре, и наоборот', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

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

test.describe('жест пальцем', () => {
  test.use({ hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await page.getByRole('button', { name: 'Ставить точки' }).click();
    await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
    await expect(page.getByTestId('net')).toBeVisible();
  });

  test('дрожание пальца не отменяет постановку точки', async ({ page }) => {
    const [x, y] = await faceCenter(page, 0);
    await touchDrag(page, { x, y }, 6, 5);
    await expect(pointDefs(page)).toHaveCount(1);

    // Верхняя граница обычного дрожания — около 12 px по диагонали.
    const [x2, y2] = await faceCenter(page, 1);
    await touchDrag(page, { x: x2, y: y2 }, 9, 8);
    await expect(pointDefs(page)).toHaveCount(2);
  });

  test('осознанная протяжка панорамирует и точку не ставит', async ({ page }) => {
    const net = page.getByTestId('net');
    const before = await viewBoxOf(net);
    const [x, y] = await faceCenter(page, 0);
    await touchDrag(page, { x, y }, 60, 0);

    await expect(pointDefs(page)).toHaveCount(0);
    const after = await viewBoxOf(net);
    expect(after[0]).not.toBeCloseTo(before[0], 6);
  });

  test('панорама начинается с нуля, а не прыгает на величину порога', async ({ page }) => {
    const net = page.getByTestId('net');
    const box = await net.boundingBox();
    const before = await viewBoxOf(net);
    if (!box) throw new Error('Развёртка не отрисована');

    const [x, y] = await faceCenter(page, 0);
    // Порог касания — 14 px; переходим его ровно на пиксель.
    await touchDrag(page, { x, y }, 15, 0);

    const after = await viewBoxOf(net);
    // Сдвиг кадра в единицах чертежа, пересчитанный обратно в пиксели экрана.
    const shiftPx = (Math.abs(after[0] - before[0]) / before[2]) * box.width;
    expect(shiftPx).toBeLessThan(2);
  });

  test('оборванное касание не оставляет жест висеть', async ({ page }) => {
    const [x, y] = await faceCenter(page, 0);
    await touchCancel(page, { x, y }, 40, 0);

    // Незакрытый жест перевёл бы следующий тап в панораму, и точка бы не появилась.
    const [x2, y2] = await faceCenter(page, 0);
    await touchDrag(page, { x: x2, y: y2 }, 0, 0, 1);
    await expect(pointDefs(page)).toHaveCount(1);
  });
});

test('мышь ставит точку и после небольшого сдвига', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  const [x, y] = await faceCenter(page, 0);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 3, y);
  await page.mouse.up();

  await expect(pointDefs(page)).toHaveCount(1);
});

test('переключатель длин убирает подписи', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-length').first()).toBeVisible();

  await page.getByTitle('Подписывать длины рёбер — по ним считают площадь поверхности').click();
  await expect(page.getByTestId('net-length')).toHaveCount(0);
});
