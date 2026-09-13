import { expect, test } from './fixtures';
import {
  clickScene,
  closeDisplayMenu,
  displaySwitch,
  flatSwitch,
  faceSpot,
  findPointSpot,
  nextFrames,
  openCircleForm,
  openObjectCatalog,
  pointDefs,
  sceneSwitch,
  svgTouchCancel,
  svgTouchDrag,
  svgTouchJitterAtPolygon,
  viewBoxOf,
  waitForScene,
  SHOWN_NAME_PATTERN,
} from './helpers';

/**
 * Развёртка. Проверяется то, чего не видит модуль: что чертёж дошёл до экрана,
 * что щелчок по нему ставит ту же точку, что и щелчок по фигуре, и что оба
 * чертежа показывают одну и ту же работу.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
});

/** Внутренняя точка грани — среднее её вершин. У наклонного выпуклого многоугольника
 * центр bbox может лежать на границе. */
async function faceCenter(page: import('@playwright/test').Page, index: number): Promise<[number, number]> {
  return page.getByTestId('net-face').nth(index).evaluate((element) => {
    const face = element as SVGPolygonElement;
    const matrix = face.getScreenCTM();
    if (!matrix || face.points.numberOfItems === 0) throw new Error('Грань развёртки не отрисована');
    let x = 0;
    let y = 0;
    for (let point = 0; point < face.points.numberOfItems; point += 1) {
      x += face.points.getItem(point).x;
      y += face.points.getItem(point).y;
    }
    const screen = new DOMPoint(x / face.points.numberOfItems, y / face.points.numberOfItems)
      .matrixTransform(matrix);
    return [screen.x, screen.y] as [number, number];
  });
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
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  const [x, y] = await faceCenter(page, 0);
  await page.mouse.click(x, y);

  await expect(pointDefs(page)).toHaveCount(1);
  // Середина грани узнаётся отдельно и называется своим именем — та же привязка,
  // что и в 3D: развёртка не заводит своей математики.
  await expect(pointDefs(page).first()).toHaveText(new RegExp(`^центр грани ${SHOWN_NAME_PATTERN}$`));
});

test('точка с развёртки видна на фигуре, и наоборот', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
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
  await clickScene(page, await faceSpot(page));
  await expect(pointDefs(page)).toHaveCount(2);
  expect(await page.getByTestId('net-name').count()).toBeGreaterThan(before);
});

test('под курсором показано, что появится по щелчку', { tag: '@mouse' }, async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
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
    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
    await expect(page.getByTestId('net')).toBeVisible();
  });

  test('дрожание пальца не отменяет постановку точки', async ({ page }) => {
    await svgTouchJitterAtPolygon(page.getByTestId('net-face').nth(0), 6, 5);
    await expect(pointDefs(page)).toHaveCount(1);

    // Верхняя граница обычного дрожания — около 12 px по диагонали.
    await svgTouchJitterAtPolygon(page.getByTestId('net-face').nth(1), 9, 8);
    await expect(pointDefs(page)).toHaveCount(2);
  });

  test('осознанная протяжка панорамирует и точку не ставит', async ({ page }) => {
    const net = page.getByTestId('net');
    const before = await viewBoxOf(net);
    const [x, y] = await faceCenter(page, 0);
    await svgTouchDrag(net, { x, y }, 60, 0);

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
    await svgTouchDrag(net, { x, y }, 15, 0);

    const after = await viewBoxOf(net);
    // Сдвиг кадра в единицах чертежа, пересчитанный обратно в пиксели экрана.
    const shiftPx = (Math.abs(after[0] - before[0]) / before[2]) * box.width;
    expect(shiftPx).toBeLessThan(2);
  });

  test('оборванное касание не оставляет жест висеть', async ({ page }) => {
    const [x, y] = await faceCenter(page, 0);
    await svgTouchCancel(page.getByTestId('net'), { x, y }, 40, 0);

    // Незакрытый жест перевёл бы следующий тап в панораму, и точка бы не появилась.
    const [x2, y2] = await faceCenter(page, 0);
    await svgTouchDrag(page.getByTestId('net'), { x: x2, y: y2 }, 0, 0, 1);
    await expect(pointDefs(page)).toHaveCount(1);
  });
});

test('context fit restores the original net frame', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const net = page.getByTestId('net');
  const fitted = await viewBoxOf(net);
  await page.getByRole('button', { name: 'Приблизить развёртку' }).click();
  expect(await viewBoxOf(net)).not.toEqual(fitted);

  const box = await net.boundingBox();
  if (!box) throw new Error('The net is not rendered');
  await net.dispatchEvent('contextmenu', {
    clientX: box.x + 4,
    clientY: box.y + 4,
    button: 2,
  });
  await page.getByRole('menuitem', { name: 'Вписать развёртку' }).click();
  await expect.poll(() => viewBoxOf(net)).toEqual(fitted);
});

test('мышь ставит точку и после небольшого сдвига', { tag: '@mouse' }, async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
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

  await flatSwitch(page, 'длины', '.net-panel').click();
  await expect(page.getByTestId('net-length')).toHaveCount(0);
});

test('a visible drawn surface segment gets one exact net label', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b1 = await findPointSpot(page, 'B1');
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, a);
  await clickScene(page, b1);

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const measurement = page.getByTestId('net-drawn-length');
  await expect(measurement).toHaveCount(1);
  await expect(measurement).toHaveText('4√2');
  await expect(measurement).not.toContainText('≈');

  // Point-name visibility is independent from the sheet's mathematical measurements.
  await (await displaySwitch(page, 'Названия вершин')).click();
  await closeDisplayMenu(page);
  await expect(page.getByTestId('net-name')).toHaveCount(0);
  await expect(measurement).toHaveText('4√2');

  await flatSwitch(page, 'длины', '.net-panel').click();
  await expect(measurement).toHaveCount(0);
  await flatSwitch(page, 'длины', '.net-panel').click();
  await expect(measurement).toHaveText('4√2');

  await openObjectCatalog(page);
  await page.getByTestId('visibility-toggle').first().click();
  await expect(page.getByTestId('net-drawn-length')).toHaveCount(0);
  await expect(page.locator('.net-drawn')).toHaveCount(0);
});

test('наведение на строку списка подсвечивает грань и на развёртке', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.locator('.net-svg [data-hovered="true"]')).toHaveCount(0);

  const faces = page.locator('[data-catalog-group="faces"]');
  await faces.getByRole('button').first().click();
  await faces.locator('.object-row').first().hover();

  // Подсветка наведения — не выделение: выбранного объекта по-прежнему нет.
  await expect(page.locator('.net-face[data-hovered="true"]')).toHaveCount(1);
  await expect(page.locator('.net-svg [data-selected="true"]')).toHaveCount(0);

  await page.mouse.move(0, 0);
  await expect(page.locator('.net-svg [data-hovered="true"]')).toHaveCount(0);
});

/**
 * Развёртка спрашивает о видимости то же, что и сцена: скрытая точка не появляется и
 * на выкройке — правило одно на все три чертежа.
 */
test('скрытая точка пропадает и с развёртки', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, await faceSpot(page));
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(1);
  const name = ((await page.getByTestId('point-row').locator('strong').textContent()) ?? '').trim();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-name').filter({ hasText: new RegExp(`^${name}$`) })).toHaveCount(1);

  await openObjectCatalog(page);
  await page.getByTestId('visibility-toggle').first().click();
  await expect(page.getByTestId('net-name').filter({ hasText: new RegExp(`^${name}$`) })).toHaveCount(0);
  // Точка при этом никуда не делась: она в каталоге, с пометкой.
  await expect(page.getByTestId('point-row')).toContainText('не на чертеже');
});


test('a point placed on an outside-face circle chord stays on the unfolded drawing', async ({ page }) => {
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption('face-circumcircle');
  await page.getByLabel('Грань для окружности').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Построить окружность' }).click();
  await openObjectCatalog(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  // In the stacked board layout the tiny circle falls inside existing vertices'
  // touch targets. Enlarge the drawing so this scenario really creates circle points.
  await sceneSwitch(page, 'фигура рядом').click();
  await page.locator('.net-panel').getByRole('button', { name: 'вписать', exact: true }).click();
  await page.locator('.net-panel').getByRole('button', { name: 'Приблизить развёртку', exact: true }).click();
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  for (const degrees of [-30, 30]) {
    const at = await page.getByTestId('net-circle').evaluate((element, degrees) => {
      const circle = element as SVGCircleElement;
      const matrix = circle.getScreenCTM();
      if (!matrix) throw new Error('The circle has no screen transform');
      const angle = degrees * Math.PI / 180;
      const point = new DOMPoint(circle.cx.baseVal.value + circle.r.baseVal.value * Math.cos(angle),
        circle.cy.baseVal.value + circle.r.baseVal.value * Math.sin(angle)).matrixTransform(matrix);
      return { x: point.x, y: point.y };
    }, degrees);
    await page.mouse.move(at.x, at.y);
    await expect(page.getByTestId('net-preview')).toContainText('окружности');
    await page.mouse.click(at.x, at.y);
    await nextFrames(page);
  }
  await expect(pointDefs(page)).toHaveCount(3);
  const chord = page.getByTestId('net').locator('line.net-drawn');
  await expect(chord).toHaveCount(1);
  const midpoint = await chord.evaluate((element) => {
    const line = element as SVGLineElement;
    const matrix = line.getScreenCTM();
    if (!matrix) throw new Error('The chord has no screen transform');
    const point = new DOMPoint((line.x1.baseVal.value + line.x2.baseVal.value) / 2,
      (line.y1.baseVal.value + line.y2.baseVal.value) / 2).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  });
  const oldMarks = await page.getByTestId('net-point').count();
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.move(midpoint.x, midpoint.y);
  await expect(page.getByTestId('net-preview')).toHaveCount(1);
  await page.mouse.click(midpoint.x, midpoint.y);
  await nextFrames(page);
  await expect(pointDefs(page)).toHaveCount(4);
  await expect(pointDefs(page).last()).toContainText('середина');
  await expect(page.getByTestId('net-point')).toHaveCount(oldMarks + 1);
});
