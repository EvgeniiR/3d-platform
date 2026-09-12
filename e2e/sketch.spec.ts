import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  dragScene,
  findPointSpot,
  nextFrames,
  openFigureRoute,
  svgTouchDrag,
  svgTouchHold,
  viewBoxOf,
  waitForStoredWork,
  waitForScene,
} from './helpers';
import { SKETCH_TEXT_EM_PER_CODE_POINT } from '../src/ui/sketchGeometry';
import { MIN_GRID_STEP } from '../src/ui/sketchGrid';

/**
 * «Набросок»: условный чертёж по образцу учебника. Проверяется то, что не видно на
 * скриншоте — постановка точек и линий касанием в пустом документе (основной сценарий:
 * учитель начинает прямо с задачника, ещё до всякой точной фигуры), переключатели
 * штриха и отметок на выбранной линии, перетаскивание с зависимыми линиями, переживание
 * перезагрузки и дисциплина инструментов в режиме показа.
 *
 * Every test that needs a figureless document reaches it through «Изменить → Шаблон
 * многогранника → Пустая сцена» in the template picker — the one door into that scene
 * (an arbitrary hand-built polyhedron starts from the same door, per the in-app help).
 */

async function openEmptySketch(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await waitForScene(page);
  // The default document starts on a cube; the sketch's own primary scenario is a
  // document with no figure at all.
  await page.locator('.column--left').getByRole('button', { name: 'Изменить' }).click();
  await page.getByLabel('Шаблон многогранника').selectOption('empty');

  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  await expect(page.getByTestId('sketch')).toBeVisible();
}

function sketchPointNames(page: import('@playwright/test').Page) {
  return page.locator('[data-testid="sketch-point"] .sketch-name');
}

/** Creation snaps to the grid; later gestures target the object where it is drawn. */
async function renderedSpot(object: Locator, x = 0.5, y = 0.5): Promise<{ x: number; y: number }> {
  const box = await object.boundingBox();
  if (!box) throw new Error('The sketch object has no rendered screen bounds');
  return { x: box.x + box.width * x, y: box.y + box.height * y };
}

async function clickRendered(page: Page, object: Locator, x = 0.5, y = 0.5): Promise<void> {
  const spot = await renderedSpot(object, x, y);
  await page.mouse.click(spot.x, spot.y);
}

test('conservative sketch text bounds cover the browser system font for wide Unicode', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const measurements = await page.evaluate((emPerCodePoint) => {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    document.body.append(svg);
    const strings = ['W'.repeat(32), 'Ш'.repeat(32), 'Щ'.repeat(32), 'Ж'.repeat(32), '👩‍🏫'.repeat(8)];
    const owners = [
      { owner: 'point', className: 'sketch-name', weight: '600' },
      { owner: 'blob', className: 'sketch-blob-label', weight: '700' },
    ];
    return owners.flatMap(({ owner, className, weight }) => strings.map((text) => {
      const node = document.createElementNS(namespace, 'text');
      node.setAttribute('font-size', '100');
      node.setAttribute('class', className);
      node.textContent = text;
      svg.append(node);
      const painted = node.getBBox();
      const style = getComputedStyle(node);
      return {
        owner,
        text,
        expectedWeight: weight,
        actualWeight: style.fontWeight,
        actualStyle: style.fontStyle,
        paintedWidth: painted.width,
        conservativeWidth: Array.from(text).length * 100 * emPerCodePoint,
      };
    }));
  }, SKETCH_TEXT_EM_PER_CODE_POINT);
  for (const measurement of measurements) {
    expect(measurement.actualWeight, measurement.owner).toBe(measurement.expectedWeight);
    expect(measurement.actualStyle, measurement.owner).toBe('italic');
    expect(measurement.paintedWidth, `${measurement.owner}: ${measurement.text}`)
      .toBeLessThanOrEqual(measurement.conservativeWidth);
  }
});

test('открывается в пустом документе, без объёмной фигуры рядом', async ({ page }) => {
  await openEmptySketch(page);
  // Ровно один плоский чертёж на экране — WebGL-канвас сцены не смонтирован.
  await expect(page.locator('.viewport canvas')).toHaveCount(0);
  await expect(page.getByTestId('sketch')).toBeVisible();
  await expect(sketchPointNames(page)).toHaveCount(0);
  // «Фигура рядом» здесь не предлагается: ставить рядом нечего — в документе нет фигуры.
  await expect(page.locator('.center-tabs').getByText('фигура рядом')).toHaveCount(0);
});

test('wide owner labels stay fitted and selectable at their painted far edge', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const stage = await sketch.boundingBox();
  if (!stage) throw new Error('Набросок не отрисован');
  const fit = page.getByTitle('Показать набросок целиком');
  const overview = async (route: 'point' | 'blob') => {
    await page.locator(`[data-sketch-route="${route}"]`).getByRole('button', { name: 'К обзору' }).click();
  };
  const expectInsideStage = (bounds: { x: number; y: number; width: number; height: number }) => {
    expect(bounds.x).toBeGreaterThanOrEqual(stage.x - 1);
    expect(bounds.y).toBeGreaterThanOrEqual(stage.y - 1);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(stage.y + stage.height + 1);
  };
  const selectFarEdge = async (
    owner: import('@playwright/test').Locator,
    route: 'point' | 'blob',
  ) => {
    const bounds = await owner.boundingBox();
    if (!bounds) throw new Error(`Подпись ${route} не отрисована`);
    expectInsideStage(bounds);
    await page.mouse.click(bounds.x + bounds.width - 1, bounds.y + bounds.height / 2);
    await expect(page.locator(`[data-sketch-route="${route}"]`)).toBeVisible();
    await overview(route);

    await page.keyboard.down('Shift');
    await page.mouse.move(bounds.x + bounds.width + 5, bounds.y - 3);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width - 3, bounds.y + bounds.height + 3, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await expect(page.locator(`[data-sketch-route="${route}"]`)).toBeVisible();
  };

  const spot = { x: stage.x + stage.width * 0.25, y: stage.y + stage.height * 0.3 };
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(spot.x, spot.y);
  await expect(page.getByTestId('sketch-point')).toHaveCount(1);
  // A placed point is NOT selected — it arrives auto-named and visible, unlike a label or a
  // plane cloud, which are meaningless until typed into and therefore open their own route
  // straight away (`SketchPanel.handleTap`). So its name is renamed the ordinary way: pick
  // the point in «Выбрать» first, which is also the mode the far-edge checks below need.
  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await page.mouse.click(spot.x, spot.y);
  const pointText = 'ШЩЖ'.repeat(12);
  await page.getByLabel('Имя точки наброска').fill(pointText);
  await fit.click();
  const pointName = page.getByTestId('sketch-point-name');
  await overview('point');
  await selectFarEdge(pointName, 'point');
  await overview('point');

  await page.locator('.toolrail').getByRole('button', { name: 'Облако плоскости' }).click();
  await page.mouse.move(stage.x + stage.width * 0.25, stage.y + stage.height * 0.65);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * 0.45, stage.y + stage.height * 0.82, { steps: 6 });
  await page.mouse.up();
  const blobText = `${'W'.repeat(12)}${'Щ'.repeat(12)}${'👩‍🏫'.repeat(4)}`;
  await page.getByLabel('Подпись условной плоскости').fill(blobText);
  await page.getByRole('spinbutton', { name: 'Смещение X' }).fill('8');
  await page.getByRole('spinbutton', { name: 'Смещение X' }).press('Enter');
  await fit.click();
  const blobName = page.getByTestId('sketch-blob-label');
  await overview('blob');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await selectFarEdge(blobName, 'blob');
});

/**
 * «Фигура рядом» на «Наброске»: условный чертёж и сама фигура в одном кадре — то, ради чего
 * страница и задумывалась (размечать уже построенную фигуру, глядя на неё). Переключатель
 * общий с развёрткой и проекцией, поэтому проверяется здесь только своё: что он вообще есть,
 * когда фигура в документе есть, что обе панели действительно стоят рядом и что набросок
 * при этом продолжает рисоваться и не трогает фигуру.
 */
test('«фигура рядом» ставит набросок рядом с фигурой и не мешает на нём рисовать', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const figurePoints = await page.locator('.viewport-labels .scene-label__name').count();

  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  await expect(page.getByTestId('sketch')).toBeVisible();

  const toggle = page.locator('.center-tabs').locator('label.switch').filter({ hasText: 'фигура рядом' });
  await expect(toggle).toBeVisible();
  // Переключатель общий на все плоские чертежи и включён по умолчанию — фигура уже рядом.
  await expect(page.locator('.viewport canvas')).toBeVisible();

  await toggle.click();
  await expect(page.locator('.viewport canvas')).toHaveCount(0);
  await expect(page.getByTestId('sketch')).toBeVisible();

  // The paired panel is tall and narrow; the single panel is much wider. The real grid
  // covers the newly visible letterboxed coordinates instead of retaining the old
  // vertical rectangle and leaving bare paper at both sides.
  const coverage = await page.getByTestId('sketch').evaluate((element) => {
    const svg = element as SVGSVGElement;
    const matrix = svg.getScreenCTM();
    const rect = svg.getBoundingClientRect();
    const vertical = svg.querySelector<SVGLineElement>('.sketch-grid-line[x1][x2]');
    const horizontal = Array.from(svg.querySelectorAll<SVGLineElement>('.sketch-grid-line'))
      .find((line) => line.getAttribute('y1') === line.getAttribute('y2'));
    if (!matrix || !vertical || !horizontal) return null;
    const corners = [
      new DOMPoint(rect.left, rect.top),
      new DOMPoint(rect.right, rect.bottom),
    ].map((point) => point.matrixTransform(matrix.inverse()));
    return {
      visible: {
        left: Math.min(corners[0].x, corners[1].x),
        right: Math.max(corners[0].x, corners[1].x),
        top: Math.min(corners[0].y, corners[1].y),
        bottom: Math.max(corners[0].y, corners[1].y),
      },
      grid: {
        left: Number(horizontal.getAttribute('x1')),
        right: Number(horizontal.getAttribute('x2')),
        top: Number(vertical.getAttribute('y1')),
        bottom: Number(vertical.getAttribute('y2')),
      },
    };
  });
  expect(coverage).not.toBeNull();
  expect(coverage!.grid.left).toBeLessThanOrEqual(coverage!.visible.left);
  expect(coverage!.grid.right).toBeGreaterThanOrEqual(coverage!.visible.right);
  expect(coverage!.grid.top).toBeLessThanOrEqual(coverage!.visible.top);
  expect(coverage!.grid.bottom).toBeGreaterThanOrEqual(coverage!.visible.bottom);

  await toggle.click();
  await expect(page.locator('.viewport canvas')).toBeVisible();

  // Рисуем на наброске, пока фигура стоит рядом: точка встаёт на набросок, фигура цела.
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.6);
  await expect(sketchPointNames(page)).toHaveCount(1);
  expect(await page.locator('.viewport-labels .scene-label__name').count()).toBe(figurePoints);
});

/**
 * While paired, the left column and the tool rail used to stay the sketch's own no matter
 * what — the figure sat visible beside the sketch with no «Перенести» to move its vertices
 * and no catalogue to inspect it. The «Набросок / Построение» switch above the column hands
 * both to the figure without leaving the Sketch tab, and hands them back the same way.
 */
test('«Набросок / Построение» отдаёт колонку и рельс фигуре, не покидая вкладку «Набросок»', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);

  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  await expect(page.getByTestId('sketch')).toBeVisible();
  // Пара включена по умолчанию — сцена и так стоит рядом.
  await expect(page.locator('.viewport canvas')).toBeVisible();

  const focusSwitch = page.getByRole('group', { name: 'Какую панель показывать слева' });
  await expect(focusSwitch).toBeVisible();
  await expect(page.locator('#column-figure').getByText('Готовые схемы')).toBeVisible();
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Карандаш' })).toBeVisible();
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Перенести точку' })).toHaveCount(0);

  await focusSwitch.getByText('Построение').click();
  await expect(page.locator('#column-figure').getByText('Изменить')).toBeVisible();
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Карандаш' })).toHaveCount(0);
  const moveTool = page.locator('.toolrail').getByRole('button', { name: 'Перенести точку' });
  await expect(moveTool).toBeEnabled();

  // Двигаем вершину фигуры, глядя на набросок рядом, — ровно то, ради чего нужен переключатель.
  await moveTool.click();
  const spot = await findPointSpot(page, 'A');
  await dragScene(page, spot, [spot[0] - 0.1, spot[1] - 0.1]);
  await expect(page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true })).toBeEnabled();
  await expect(page.getByTestId('sketch')).toBeVisible();

  await focusSwitch.getByText('Набросок').click();
  await expect(page.locator('#column-figure').getByText('Готовые схемы')).toBeVisible();
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Карандаш' })).toBeVisible();
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Перенести точку' })).toHaveCount(0);
});

test.describe('касанием', () => {
  test.use({ hasTouch: true });
  test.beforeEach(async ({ page }) => {
    await openEmptySketch(page);
  });

  test('ставит точки и соединяет их линией', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    // Тап без сдвига (dx=dy=0, один шаг) — тот же приём, что и в net.spec.ts.
    await svgTouchDrag(sketch, { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3 }, 0, 0, 1);
    await svgTouchDrag(sketch, { x: box.x + box.width * 0.6, y: box.y + box.height * 0.3 }, 0, 0, 1);
    await expect(sketchPointNames(page)).toHaveCount(2);
    await expect(sketchPointNames(page).nth(0)).toHaveText('A');
    await expect(sketchPointNames(page).nth(1)).toHaveText('B');

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await svgTouchDrag(sketch, { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3 }, 0, 0, 1);
    await svgTouchDrag(sketch, { x: box.x + box.width * 0.6, y: box.y + box.height * 0.3 }, 0, 0, 1);
    await expect(page.getByTestId('sketch-line')).toHaveCount(1);
    // Ни один тап построения не добавил лишней точки.
    await expect(sketchPointNames(page)).toHaveCount(2);
  });

  test('перетаскивание сдвигает точку, и её линия следует за ней', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    const a = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3 };
    const b = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.3 };
    await svgTouchDrag(sketch, a, 0, 0, 1);
    await svgTouchDrag(sketch, b, 0, 0, 1);

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await svgTouchDrag(sketch, a, 0, 0, 1);
    await svgTouchDrag(sketch, b, 0, 0, 1);
    await expect(page.getByTestId('sketch-line')).toHaveCount(1);

    const line = page.getByTestId('sketch-line').locator('line.sketch-line');
    const readEndpoints = async () => ({
      x1: Number(await line.getAttribute('x1')),
      y1: Number(await line.getAttribute('y1')),
      x2: Number(await line.getAttribute('x2')),
      y2: Number(await line.getAttribute('y2')),
    });
    const before = await readEndpoints();

    await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
    await svgTouchDrag(sketch, a, 60, -40);

    const after = await readEndpoints();
    // Конец у точки A переехал вместе с ней…
    expect(after.x1).not.toBeCloseTo(before.x1, 3);
    expect(after.y1).not.toBeCloseTo(before.y1, 3);
    // …а конец у точки B, которую никто не трогал, остался на месте.
    expect(after.x2).toBeCloseTo(before.x2, 6);
    expect(after.y2).toBeCloseTo(before.y2, 6);
  });

  test('протяжка в инструменте постановки точки не панорамирует — палец ведёт точку до отпускания', async ({ page }) => {
    // Placing a point claims its whole press-drag-release gesture instead of falling back
    // to a pan once the finger travels past the click/pan threshold — the same trade-off
    // «Облако плоскости» already makes for its own drag. Without this, a board's only
    // chance to preview a placement before it commits (no hover exists) would be lost the
    // moment a real finger wandered more than a few pixels off the spot it first touched.
    const sketch = page.getByTestId('sketch');
    const before = await viewBoxOf(sketch);
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await svgTouchDrag(sketch, { x: box.x + box.width * 0.5, y: box.y + box.height * 0.5 }, 60, 0);

    // The canvas did not pan…
    const after = await viewBoxOf(sketch);
    expect(after[0]).toBeCloseTo(before[0], 6);
    // …and the point landed where the finger lifted, not where it first touched down.
    await expect(sketchPointNames(page)).toHaveCount(1);
    const dot = page.locator('[data-testid="sketch-point"] .sketch-dot');
    const cx = Number(await dot.getAttribute('cx'));
    const startCx = Number(await sketch.evaluate((svg, midX) => {
      const box = (svg as SVGSVGElement).getBoundingClientRect();
      const viewBox = (svg as SVGSVGElement).viewBox.baseVal;
      return viewBox.x + ((midX - box.x) / box.width) * viewBox.width;
    }, box.x + box.width * 0.5));
    expect(cx).toBeGreaterThan(startCx + 1);
  });
});

test('штрих, засечки равенства и стрелки параллельности явно задаются на выбранной линии', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.3);

  await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.3);
  await expect(page.getByTestId('sketch-line')).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await clickRendered(page, sketch.getByTestId('sketch-line').locator('line.sketch-line'));
  await expect(page.locator('[data-sketch-route="line"]')).toBeVisible();

  const line = page.getByTestId('sketch-line').locator('line.sketch-line');

  const inspector = page.locator('[data-sketch-route="line"]');

  // Штрих — явный выбор, а не слепой цикл.
  await expect(line).not.toHaveClass(/sketch-line--dashed/);
  const visibility = inspector.getByRole('group', { name: 'Видимость всей линии' });
  await visibility.getByRole('button', { name: /Скрытая/ }).click();
  await expect(line).toHaveClass(/sketch-line--dashed/);
  await visibility.getByRole('button', { name: /Сплошная/ }).click();
  await expect(line).not.toHaveClass(/sketch-line--dashed/);

  // Засечки равенства: каждый вариант виден сразу.
  const equalGroup = inspector.getByRole('group', { name: 'Количество засечек равенства' });
  await expect(page.getByTestId('sketch-equal-mark')).toHaveCount(0);
  for (const expected of [1, 2, 3, 0] as const) {
    await equalGroup.getByRole('button', { name: expected === 0 ? /Нет/ : String(expected), exact: expected !== 0 }).click();
    await expect(page.getByTestId('sketch-equal-mark')).toHaveCount(expected);
  }

  // Стрелки параллельности: каждый вариант виден сразу. Each chevron is one polyline.
  const parallelGroup = inspector.getByRole('group', { name: 'Количество стрелок параллельности' });
  await expect(page.getByTestId('sketch-parallel-mark')).toHaveCount(0);
  for (const expected of [1, 2, 0] as const) {
    await parallelGroup.getByRole('button', { name: expected === 0 ? /Нет/ : String(expected), exact: expected !== 0 }).click();
    await expect(page.getByTestId('sketch-parallel-mark')).toHaveCount(expected);
  }

  // The whole visible caption belongs to the line, not only the stroke under it. The click
  // goes to the caption's own upper half, at its horizontal centre: `lineCaptionAnchor`
  // hangs the text a fixed 0.62 unit clear of the midpoint, so that spot is well outside the
  // stroke's pick radius and lands on nothing but the glyph box — without it the click would
  // clear the selection instead. Its far horizontal edge would say the same thing but is not
  // a fixed distance from anything: the text is centred on the midpoint and its width follows
  // whichever font the machine has, so on a runner it reached past the segment's own end and
  // the click was answered by point B, which outranks a line.
  await page.getByLabel('Подпись у линии наброска').fill('очень длинная подпись отрезка');
  const captionBox = await page.getByTestId('sketch-line-caption').boundingBox();
  if (!captionBox) throw new Error('Подпись линии не отрисована');
  await inspector.getByRole('button', { name: 'К обзору' }).click();
  await page.mouse.click(captionBox.x + captionBox.width / 2, captionBox.y + captionBox.height * 0.25);
  await expect(page.locator('[data-sketch-route="line"]')).toBeVisible();
});

test('линия становится пунктирной только внутри явно выбранной плоскости', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await page.locator('.toolrail').getByRole('button', { name: 'Облако плоскости' }).click();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.6, { steps: 6 });
  await page.mouse.up();
  const planeLabelInput = page.getByLabel('Подпись условной плоскости');
  await expect(planeLabelInput).toBeFocused();
  await planeLabelInput.fill('α');
  const placementX = page.getByRole('spinbutton', { name: 'Смещение X' });
  const placementReset = page.getByRole('button', { name: 'Сбросить положение' });
  const [placementBox, resetBox] = await Promise.all([placementX.boundingBox(), placementReset.boundingBox()]);
  if (!placementBox || !resetBox) throw new Error('Поля размещения подписи не отрисованы');
  expect(resetBox.height).toBeGreaterThanOrEqual(40);
  expect(resetBox.y).toBeGreaterThanOrEqual(placementBox.y + placementBox.height);
  await page.mouse.click(placementBox.x + placementBox.width / 2, placementBox.y + placementBox.height - 2);
  await expect(placementX).toBeFocused();
  // A second plane deliberately repeats the same visible label. Both relation and object
  // lists must still expose stable, unique names to assistive technology.
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.15);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25, { steps: 6 });
  await page.mouse.up();
  await page.getByLabel('Подпись условной плоскости').fill('α');
  await expect(page.getByTestId('sketch-blob')).toHaveCount(2);

  // The first endpoint and midpoint are both under the main plane, so semantic marks and
  // the perpendicular foot exercise the same hidden-fragment language as the line.
  const left = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.5 };
  const right = { x: box.x + box.width * 0.8, y: box.y + box.height * 0.5 };
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(left.x, left.y);
  await page.mouse.click(right.x, right.y);
  await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
  await page.mouse.click(left.x, left.y);
  await page.mouse.click(right.x, right.y);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await page.mouse.click((left.x + right.x) / 2, left.y);
  const inspector = page.locator('[data-sketch-route="line"]');
  await expect(inspector).toBeVisible();
  const equalGroup = inspector.getByRole('group', { name: 'Количество засечек равенства' });
  const parallelGroup = inspector.getByRole('group', { name: 'Количество стрелок параллельности' });
  await equalGroup.getByRole('button', { name: '1', exact: true }).click();
  await parallelGroup.getByRole('button', { name: '1', exact: true }).click();
  const realSegmentTargets = await equalGroup.getByRole('button').evaluateAll((buttons) => buttons.map((button) => ({
    height: button.getBoundingClientRect().height,
    width: button.getBoundingClientRect().width,
    after: getComputedStyle(button, '::after').content,
  })));
  expect(realSegmentTargets.every((target) => target.height >= 40)).toBe(true);
  expect(realSegmentTargets.every((target) => target.width >= 40)).toBe(true);
  expect(realSegmentTargets.every((target) => target.after === 'none')).toBe(true);

  // At the drawer breakpoint the picker owns the drawing width. Starting it closes the
  // left drawer, then Done/Cancel/Escape restore the exact previous state and focus.
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).click();
  const relationTrigger = inspector.getByRole('button', { name: 'Выбрать плоскости на чертеже' });
  await relationTrigger.click();
  let relationPicker = page.getByTestId('sketch-relation-picker');
  const planeCheckbox = relationPicker.getByRole('checkbox').first();
  await expect(page.locator('main.workspace')).toHaveClass(/workspace--left-closed/);
  await expect(page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true })).toBeDisabled();
  await expect(planeCheckbox).toBeFocused();
  await expect(relationPicker.getByRole('button', { name: 'Готово' })).toBeEnabled();
  const firstRepeatedPlane = relationPicker.getByRole('checkbox', { name: 'Плоскость α · 1/2' });
  await expect(firstRepeatedPlane).toBeVisible();
  await expect(firstRepeatedPlane.locator('xpath=following-sibling::span')).toHaveText('Плоскость α · 1/2');
  await expect(relationPicker.getByRole('checkbox', { name: 'Плоскость α · 2/2' })).toBeVisible();
  await expect.poll(async () => {
    const pickerBox = await relationPicker.boundingBox();
    const drawerBox = await page.locator('.column--left').boundingBox();
    if (!pickerBox || !drawerBox) return -1;
    const overlapWidth = Math.max(0, Math.min(pickerBox.x + pickerBox.width, drawerBox.x + drawerBox.width) - Math.max(pickerBox.x, drawerBox.x));
    const overlapHeight = Math.max(0, Math.min(pickerBox.y + pickerBox.height, drawerBox.y + drawerBox.height) - Math.max(pickerBox.y, drawerBox.y));
    return overlapWidth * overlapHeight;
  }).toBe(0);
  await page.keyboard.press('Space');
  await expect(planeCheckbox).toBeChecked();
  await expect(relationPicker.getByRole('status')).toHaveText('Выбрано: 1');

  // Escape cancels the transient checklist without authoring a relation or a history step.
  await page.keyboard.press('Escape');
  await expect(relationPicker).toHaveCount(0);
  await expect(page.locator('main.workspace')).toHaveClass(/workspace--panel-left/);
  await expect(page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true })).toBeEnabled();
  await expect(relationTrigger).toBeFocused();
  await expect(page.getByTestId('sketch-line-hidden-fragment')).toHaveCount(0);

  // An empty occlusion list is a valid completed choice, unlike a missing perpendicular
  // plane. Two Tabs reach Done from the automatically focused first of two checkboxes.
  await relationTrigger.click();
  relationPicker = page.getByTestId('sketch-relation-picker');
  await expect(relationPicker.getByRole('checkbox').first()).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(relationPicker).toHaveCount(0);
  await expect(relationTrigger).toBeFocused();

  // Cancel is keyboard-reachable as well: first choice → second choice → Done → Cancel.
  await relationTrigger.click();
  relationPicker = page.getByTestId('sketch-relation-picker');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(relationPicker).toHaveCount(0);
  await expect(relationTrigger).toBeFocused();

  // A pointer tool change and a numeric shortcut both cancel the transient picker; no
  // relation can be committed behind a newly active construction tool.
  await relationTrigger.click();
  await page.locator('.toolrail').getByRole('button', { name: 'Карандаш' }).click();
  await expect(page.getByTestId('sketch-relation-picker')).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Карандаш' })).toHaveAttribute('aria-pressed', 'true');
  await relationTrigger.click();
  await expect(page.getByTestId('sketch-relation-picker').getByRole('checkbox').first()).toBeFocused();
  await page.keyboard.press('3');
  await expect(page.getByTestId('sketch-relation-picker')).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sketch).toBeFocused();

  // The keyboard checklist and canvas clicks edit the same transient selection.
  await relationTrigger.click();
  relationPicker = page.getByTestId('sketch-relation-picker');
  await expect(relationPicker.getByRole('checkbox').first()).toBeFocused();
  await page.keyboard.press('Space');
  await relationPicker.getByRole('button', { name: 'Готово' }).click();
  await expect(relationTrigger).toBeFocused();

  const lineGroup = page.getByTestId('sketch-line');
  await expect(lineGroup.getByTestId('sketch-line-hidden-fragment')).toHaveCount(1);
  await expect(lineGroup.locator('line.sketch-line').first()).toHaveAttribute('mask', /outside/);
  await expect(lineGroup.getByTestId('sketch-line-hidden-fragment')).toHaveAttribute('mask', /inside/);
  const hiddenMarks = lineGroup.getByTestId('sketch-line-hidden-marks');
  await expect(hiddenMarks).toHaveAttribute('mask', /inside/);
  for (const testId of ['sketch-equal-mark-hidden', 'sketch-parallel-mark-hidden']) {
    const mark = hiddenMarks.getByTestId(testId);
    await expect(mark).toHaveClass(/sketch-mark--dashed/);
    expect(await mark.evaluate((element) => element.closest('[data-testid="sketch-line-hidden-marks"]')?.getAttribute('mask'))).toMatch(/inside/);
  }

  // The completed checklist is one document transaction: one Undo removes all choices.
  await page.keyboard.press('Control+z');
  await expect(lineGroup.getByTestId('sketch-line-hidden-fragment')).toHaveCount(0);
  await page.keyboard.press('Control+Shift+z');
  await expect(lineGroup.getByTestId('sketch-line-hidden-fragment')).toHaveCount(1);

  await inspector.getByRole('group', { name: 'Тип линии наброска' }).getByRole('button', { name: 'Вектор' }).click();
  await expect(lineGroup.locator('line.sketch-line').first()).toHaveAttribute('marker-end', /arrow/);
  await inspector.getByRole('button', { name: 'Выбрать плоскость на чертеже' }).click();
  relationPicker = page.getByTestId('sketch-relation-picker');
  const planeRadio = relationPicker.getByRole('radio').first();
  await expect(planeRadio).toBeFocused();
  await expect(relationPicker.getByRole('button', { name: 'Готово' })).toBeDisabled();
  await page.keyboard.press('Space');
  await expect(planeRadio).toBeChecked();
  await expect(relationPicker.getByRole('button', { name: 'Готово' })).toBeEnabled();
  await relationPicker.getByRole('button', { name: 'Готово' }).click();
  await expect(lineGroup.getByTestId('sketch-perpendicular-mark')).toHaveCount(1);
  const hiddenPerpendicular = hiddenMarks.getByTestId('sketch-perpendicular-mark-hidden');
  await expect(hiddenPerpendicular).toHaveClass(/sketch-mark--dashed/);
  expect(await hiddenPerpendicular.evaluate((element) => element.closest('[data-testid="sketch-line-hidden-marks"]')?.getAttribute('mask'))).toMatch(/inside/);

  // A wholly hidden line carries the same dashed language on every semantic mark.
  const visibility = inspector.getByRole('group', { name: 'Видимость всей линии' });
  await visibility.getByRole('button', { name: /Скрытая/ }).click();
  for (const testId of ['sketch-equal-mark', 'sketch-parallel-mark', 'sketch-perpendicular-mark']) {
    await expect(lineGroup.getByTestId(testId)).toHaveClass(/sketch-mark--dashed/);
  }

  // Returning to partial occlusion restores solid marks outside and keeps inside copies dashed.
  await visibility.getByRole('button', { name: /Сплошная/ }).click();
  for (const testId of ['sketch-equal-mark', 'sketch-parallel-mark', 'sketch-perpendicular-mark']) {
    await expect(lineGroup.getByTestId(testId)).not.toHaveClass(/sketch-mark--dashed/);
  }
  for (const testId of ['sketch-equal-mark-hidden', 'sketch-parallel-mark-hidden', 'sketch-perpendicular-mark-hidden']) {
    await expect(hiddenMarks.getByTestId(testId)).toHaveClass(/sketch-mark--dashed/);
  }
});

test('relation picker follows planes removed through Undo', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  const left = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.25 };
  const right = { x: box.x + box.width * 0.7, y: box.y + box.height * 0.25 };
  await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
  await page.mouse.click(left.x, left.y);
  await page.mouse.click(right.x, right.y);
  await page.keyboard.press('Escape');

  await page.locator('.toolrail').getByRole('button', { name: 'Облако плоскости' }).click();
  for (const [fromX, toX] of [[0.15, 0.35], [0.65, 0.85]] as const) {
    await page.mouse.move(box.x + box.width * fromX, box.y + box.height * 0.62);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * toX, box.y + box.height * 0.8, { steps: 5 });
    await page.mouse.up();
  }
  await expect(page.getByTestId('sketch-blob')).toHaveCount(2);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await clickRendered(page, sketch.getByTestId('sketch-line').locator('line.sketch-line'));
  const trigger = page.locator('[data-sketch-route="line"]')
    .getByRole('button', { name: 'Выбрать плоскости на чертеже' });
  await trigger.click();
  let picker = page.getByTestId('sketch-relation-picker');
  const choices = picker.getByRole('checkbox');
  await expect(choices).toHaveCount(2);
  await choices.nth(1).focus();
  await expect(choices.nth(1)).toBeFocused();

  // The topbar operation removes the focused choice. The first surviving choice receives
  // focus instead of leaving the keyboard on a detached input.
  await page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByTestId('sketch-blob')).toHaveCount(1);
  picker = page.getByTestId('sketch-relation-picker');
  await expect(picker.getByRole('checkbox')).toHaveCount(1);
  await expect(picker.getByRole('checkbox')).toBeFocused();

  // With no planes left there is no valid fieldset to show. Undo also unmounts the
  // relation trigger during this transition, so the normal fallback is the drawing,
  // never a detached button.
  await page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByTestId('sketch-blob')).toHaveCount(0);
  await expect(page.getByTestId('sketch-relation-picker')).toHaveCount(0);
  await expect(page.locator('[data-sketch-route="line"]')).toBeVisible();
  await expect(sketch).toBeFocused();
});

test('ломаная продолжается, а рамка выбирает, двигает, дублирует и удаляет группу с клавиатуры', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');
  const points = [
    { x: box.x + box.width * 0.35, y: box.y + box.height * 0.4 },
    { x: box.x + box.width * 0.5, y: box.y + box.height * 0.4 },
    { x: box.x + box.width * 0.65, y: box.y + box.height * 0.4 },
  ];
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  for (const point of points) await page.mouse.click(point.x, point.y);

  await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
  for (const point of points) await page.mouse.click(point.x, point.y);
  await expect(page.getByTestId('sketch-line')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Завершить ломаную' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Завершить ломаную' })).toHaveCount(0);
  await expect(page.getByTestId('sketch-line')).toHaveCount(2);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await page.mouse.move(points[0].x - 35, points[0].y - 35);
  await page.mouse.down();
  await page.mouse.move(points[2].x + 35, points[2].y + 35, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('[data-sketch-route="group"]')).toBeVisible();

  const beforeNudge = await page.locator('[data-testid="sketch-point"] .sketch-dot').evaluateAll((dots) =>
    dots.map((dot) => Number(dot.getAttribute('cx'))));
  await sketch.focus();
  await page.keyboard.press('ArrowRight');
  const afterNudge = await page.locator('[data-testid="sketch-point"] .sketch-dot').evaluateAll((dots) =>
    dots.map((dot) => Number(dot.getAttribute('cx'))));
  for (let index = 0; index < afterNudge.length; index += 1) {
    expect(afterNudge[index]).toBeGreaterThan(beforeNudge[index]);
  }
  await page.keyboard.press('Control+z');

  const before = await page.locator('[data-testid="sketch-point"] .sketch-dot').evaluateAll((dots) =>
    dots.map((dot) => [Number(dot.getAttribute('cx')), Number(dot.getAttribute('cy'))]));
  const dragStart = await renderedSpot(sketch.getByTestId('sketch-point').first().locator('.sketch-dot'));
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  await page.mouse.move(dragStart.x + 45, dragStart.y + 30, { steps: 6 });
  await page.mouse.up();
  const after = await page.locator('[data-testid="sketch-point"] .sketch-dot').evaluateAll((dots) =>
    dots.map((dot) => [Number(dot.getAttribute('cx')), Number(dot.getAttribute('cy'))]));
  expect(after).toHaveLength(before.length);
  expect(Math.hypot(after[0][0] - before[0][0], after[0][1] - before[0][1])).toBeGreaterThan(0);
  await expect(sketch.locator('[data-testid="sketch-point"][data-selected="true"]')).toHaveCount(3);
  await expect(sketch.locator('[data-testid="sketch-line"][data-selected="true"]')).toHaveCount(2);
  for (let index = 1; index < after.length; index += 1) {
    expect(after[index][0] - before[index][0]).toBeCloseTo(after[0][0] - before[0][0], 5);
    expect(after[index][1] - before[index][1]).toBeCloseTo(after[0][1] - before[0][1], 5);
  }

  await page.getByTestId('sketch-quickbar').getByRole('button', { name: 'Дублировать' }).click();
  await expect(sketchPointNames(page)).toHaveCount(6);
  await expect(page.getByTestId('sketch-line')).toHaveCount(4);
  await page.keyboard.press('Delete');
  await expect(sketchPointNames(page)).toHaveCount(3);
  await expect(page.getByTestId('sketch-line')).toHaveCount(2);
});

test('«Обзор» moves the sheet and builds nothing, and Space no longer touches the canvas', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');
  const rail = page.locator('.toolrail');

  await rail.getByRole('button', { name: 'Обзор' }).click();
  const before = await viewBoxOf(sketch);
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.55, { steps: 6 });
  await page.mouse.up();
  const after = await viewBoxOf(sketch);
  expect(after[0]).not.toBeCloseTo(before[0], 5);
  // The hand moves the sheet and nothing else: no point, no selection, and the tool stays put.
  await expect(page.getByTestId('sketch-point')).toHaveCount(0);
  await expect(rail.getByRole('button', { name: 'Обзор' })).toHaveAttribute('aria-pressed', 'true');

  // Space used to be a temporary hand and is one no longer: under «Выбрать» a drag draws a
  // marquee and the sheet stays where it is.
  await rail.getByRole('button', { name: 'Выбрать' }).click();
  await sketch.focus();
  const beforeSpace = await viewBoxOf(sketch);
  await page.keyboard.down('Space');
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  const afterSpace = await viewBoxOf(sketch);
  expect(afterSpace[0]).toBeCloseTo(beforeSpace[0], 5);
  expect(afterSpace[1]).toBeCloseTo(beforeSpace[1], 5);

  // Space still belongs to whichever button holds focus.
  const zoomIn = page.getByRole('button', { name: 'Приблизить набросок' });
  await zoomIn.focus();
  const beforeButton = await viewBoxOf(sketch);
  await page.keyboard.press('Space');
  const afterButton = await viewBoxOf(sketch);
  expect(afterButton[2]).toBeLessThan(beforeButton[2]);
});

test('after a reload the sketch opens with «Обзор» rather than with a building tool', async ({ page }) => {
  await openEmptySketch(page);
  const rail = page.locator('.toolrail');
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await rail.getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.4);
  await expect(sketchPointNames(page)).toHaveCount(1);
  await waitForStoredWork(page);

  await page.reload();
  await expect(page.getByTestId('sketch')).toBeVisible();
  // The tool is stored nowhere, so the page opens with the default of whichever drawing
  // opened: for the sketch that is the hand, not «Поставить точку», under which the first
  // stray click would leave a point behind.
  await expect(rail.getByRole('button', { name: 'Обзор' })).toHaveAttribute('aria-pressed', 'true');
  await expect(rail.getByRole('button', { name: 'Поставить точку' })).toHaveAttribute('aria-pressed', 'false');
  await expect(sketchPointNames(page)).toHaveCount(1);

  // The default travels with the drawing instead of being lost on the first tab switch:
  // nobody chose «Выбрать» on the figure, so the sketch opens with the hand again.
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(rail.getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  await expect(rail.getByRole('button', { name: 'Обзор' })).toHaveAttribute('aria-pressed', 'true');

  // A tool picked by hand survives the round trip.
  await rail.getByRole('button', { name: 'Линия / ломаная' }).click();
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  await expect(rail.getByRole('button', { name: 'Линия / ломаная' })).toHaveAttribute('aria-pressed', 'true');
});

test('an unfinished polyline survives the trip into «Обзор» and continues on the way back', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');
  const rail = page.locator('.toolrail');

  await rail.getByRole('button', { name: 'Линия / ломаная' }).click();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
  await expect(page.getByTestId('sketch-point')).toHaveCount(1);

  // Gone to look at another corner of the sheet: the polyline's first point has to stay
  // where it is, and the status strip has to say the construction is waiting.
  await rail.getByRole('button', { name: 'Обзор' }).click();
  await expect(page.getByTestId('sketch-point')).toHaveCount(1);
  await expect(page.locator('.center-status')).toContainText('ломаная ждёт');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.42, box.y + box.height * 0.46, { steps: 6 });
  await page.mouse.up();

  await rail.getByRole('button', { name: 'Линия / ломаная' }).click();
  await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.35);
  await expect(page.getByTestId('sketch-line')).toHaveCount(1);
  await expect(page.getByTestId('sketch-point')).toHaveCount(2);
});

test('ручки меняют размер и поворот окружности и плоскости прямо на холсте', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  const centre = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.45 };
  await page.locator('.toolrail').getByRole('button', { name: 'Окружность' }).click();
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x + 90, centre.y + 50, { steps: 8 });
  await page.mouse.up();
  const ellipse = page.getByTestId('sketch-circle').locator('ellipse');
  const beforeRx = Number(await ellipse.getAttribute('rx'));

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await clickRendered(page, ellipse, 1, 0.5);
  const circleHandles = page.getByTestId('sketch-circle-handles');
  await expect(circleHandles).toBeVisible();
  const widthField = page.locator('[data-sketch-route="circle"]').getByRole('spinbutton', { name: 'Ширина' });
  const originalWidth = await widthField.inputValue();
  await widthField.fill('0');
  await widthField.press('Enter');
  await expect(widthField).toHaveValue(originalWidth);
  await expect(widthField).toHaveAttribute('aria-invalid', 'true');
  const circleInspector = page.locator('[data-sketch-route="circle"]');
  const validationStatus = circleInspector.getByRole('status').filter({ hasText: 'Минимальное значение' });
  await expect(validationStatus).toBeVisible();
  await expect(widthField).toHaveAttribute('aria-describedby', await validationStatus.getAttribute('id') ?? 'missing');
  // Enter is allowed to move focus away, but the persistent polite status still announces
  // the rejection and the visible invalid style follows aria-invalid.
  await expect(widthField).toHaveClass(/is-invalid/);
  await expect(widthField).toHaveCSS('border-color', 'rgb(220, 38, 38)');

  const preciseWidth = Number(originalWidth) + 0.00056;
  const normalizedWidth = String(Number(preciseWidth.toFixed(3)));
  await widthField.focus();
  await widthField.fill(String(preciseWidth));
  await widthField.press('Enter');
  await expect(widthField).toHaveValue(normalizedWidth);
  expect(await widthField.evaluate((input: HTMLInputElement) => ({
    valid: input.checkValidity(),
    stepMismatch: input.validity.stepMismatch,
  }))).toEqual({ valid: true, stepMismatch: false });
  await widthField.focus();
  await widthField.blur();
  await expect(widthField).toHaveValue(normalizedWidth);
  await expect(circleInspector.getByRole('group', { name: 'Размер и поворот окружности' })).toBeVisible();
  const resize = circleHandles.locator('.sketch-transform__handle').first();
  const resizeBox = await resize.boundingBox();
  if (!resizeBox) throw new Error('Ручка окружности не отрисована');
  expect(resizeBox.width).toBeGreaterThanOrEqual(10);
  expect(resizeBox.width).toBeLessThanOrEqual(16);
  await page.getByRole('button', { name: 'Приблизить набросок' }).click();
  await nextFrames(page, 2);
  const zoomedResizeBox = await resize.boundingBox();
  if (!zoomedResizeBox) throw new Error('Ручка окружности пропала после масштаба');
  expect(zoomedResizeBox.width).toBeCloseTo(resizeBox.width, 0);
  await page.mouse.move(zoomedResizeBox.x + zoomedResizeBox.width / 2, zoomedResizeBox.y + zoomedResizeBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(zoomedResizeBox.x + zoomedResizeBox.width / 2 + 55, zoomedResizeBox.y + zoomedResizeBox.height / 2, { steps: 6 });
  await page.mouse.up();
  expect(Number(await ellipse.getAttribute('rx'))).toBeGreaterThan(beforeRx);

  const rotate = circleHandles.locator('.sketch-transform__handle--rotate');
  const rotateBox = await rotate.boundingBox();
  if (!rotateBox) throw new Error('Ручка поворота окружности не отрисована');
  await page.mouse.move(rotateBox.x + rotateBox.width / 2, rotateBox.y + rotateBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(rotateBox.x + rotateBox.width / 2 + 45, rotateBox.y + rotateBox.height / 2 + 20, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('sketch-circle')).toHaveAttribute('transform', /rotate/);

  await page.locator('.toolrail').getByRole('button', { name: 'Облако плоскости' }).click();
  const cloudStart = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.35 };
  await page.mouse.move(cloudStart.x, cloudStart.y);
  await page.mouse.down();
  await page.mouse.move(cloudStart.x + 150, cloudStart.y + 100, { steps: 8 });
  await page.mouse.up();
  const cloud = page.getByTestId('sketch-blob').last().locator('path');
  const beforePath = await cloud.getAttribute('d');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await page.mouse.click(cloudStart.x + 80, cloudStart.y + 55);
  const blobHandles = page.getByTestId('sketch-blob-handles');
  await expect(blobHandles).toBeVisible();
  const blobResize = blobHandles.locator('rect.sketch-transform__handle');
  const blobResizeBox = await blobResize.boundingBox();
  if (!blobResizeBox) throw new Error('Ручка плоскости не отрисована');
  await page.mouse.move(blobResizeBox.x + blobResizeBox.width / 2, blobResizeBox.y + blobResizeBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(blobResizeBox.x + blobResizeBox.width / 2 + 40, blobResizeBox.y + blobResizeBox.height / 2 + 25, { steps: 6 });
  await page.mouse.up();
  expect(await cloud.getAttribute('d')).not.toBe(beforePath);
  const beforeRotation = await cloud.getAttribute('d');
  const blobRotate = blobHandles.locator('.sketch-transform__handle--rotate');
  const blobRotateBox = await blobRotate.boundingBox();
  if (!blobRotateBox) throw new Error('Ручка поворота плоскости не отрисована');
  await page.mouse.move(blobRotateBox.x + blobRotateBox.width / 2, blobRotateBox.y + blobRotateBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(blobRotateBox.x + blobRotateBox.width / 2 + 45, blobRotateBox.y + blobRotateBox.height / 2 + 15, { steps: 6 });
  await page.mouse.up();
  expect(await cloud.getAttribute('d')).not.toBe(beforeRotation);
});

test('список объектов позволяет с клавиатуры собрать групповое выделение', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.4);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.4);

  // Duplicate visible names are legitimate in a schematic. Stable compact ordinals are
  // shown to sighted users and exposed under the exact same accessible name.
  await page.locator('.toolrail').getByRole('button', { name: 'Облако плоскости' }).click();
  for (const [fromX, toX] of [[0.15, 0.3], [0.65, 0.8]] as const) {
    await page.mouse.move(box.x + box.width * fromX, box.y + box.height * 0.65);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * toX, box.y + box.height * 0.78, { steps: 5 });
    await page.mouse.up();
    await page.getByLabel('Подпись условной плоскости').fill('α');
  }
  await page.locator('.toolrail').getByRole('button', { name: 'Надпись' }).click();
  for (const x of [0.35, 0.6]) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * 0.25);
    await expect(page.getByLabel('Текст надписи наброска')).toBeFocused();
    await page.keyboard.type('повтор');
  }

  await page.locator('[data-sketch-route="label"]').getByRole('button', { name: 'К обзору' }).click();
  // Opening the list from any construction tool must itself enter Select; otherwise Done
  // returns to a canvas where arrows do nothing and the next click creates an object.
  await page.locator('.toolrail').getByRole('button', { name: 'Карандаш' }).click();
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Карандаш' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Объекты наброска' }).click();
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбрать' })).toHaveAttribute('aria-pressed', 'true');
  const picker = page.locator('[data-sketch-route="objects"]');
  await expect(picker).toBeVisible();
  const firstPlaneRow = picker.getByRole('button', { name: 'Плоскость α · 1/2' });
  await expect(firstPlaneRow).toBeVisible();
  await expect(firstPlaneRow).toHaveText('Плоскость α · 1/2');
  await expect(picker.getByRole('button', { name: 'Плоскость α · 2/2' })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Надпись повтор · 1/2' })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Надпись повтор · 2/2' })).toBeVisible();

  // The route starts on its heading. From there ordinary Tab/Enter reaches the two point
  // rows; no test-only focus jump hides a broken tab order.
  await page.keyboard.press('Tab');
  await expect(picker.getByRole('button', { name: 'Точка A' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(picker.getByRole('button', { name: 'Точка B' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(picker.getByText('Выбрано: 2')).toBeVisible();

  // With the clear button now enabled, walk back through the real tab order to Done.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(picker.getByRole('button', { name: 'Готово' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-sketch-route="group"]')).toBeVisible();
  await expect(sketch).toBeFocused();

  // Focus was explicitly handed to the SVG, so its Arrow interaction works immediately.
  const before = await page.locator('[data-testid="sketch-point"] .sketch-dot').evaluateAll((dots) => (
    dots.map((dot) => Number(dot.getAttribute('cx')))
  ));
  await page.keyboard.press('ArrowRight');
  const after = await page.locator('[data-testid="sketch-point"] .sketch-dot').evaluateAll((dots) => (
    dots.map((dot) => Number(dot.getAttribute('cx')))
  ));
  expect(after[0]).toBeGreaterThan(before[0]);
  expect(after[1]).toBeGreaterThan(before[1]);

  // A single choice hands focus to its useful property instead of the canvas. This is a
  // different completion contract from a group, whose next useful action is Arrow nudge.
  await page.locator('[data-sketch-route="group"]').getByRole('button', { name: 'К обзору' }).click();
  await page.getByRole('button', { name: 'Объекты наброска' }).click();
  const singlePicker = page.locator('[data-sketch-route="objects"]');
  await singlePicker.getByRole('button', { name: 'Точка A' }).click();
  await singlePicker.getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('[data-sketch-route="point"]')).toBeVisible();
  await expect(page.getByLabel('Имя точки наброска')).toBeFocused();
});

test('удаление точки убирает её и зависимую линию, отменяется одним шагом', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.3);
  await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.3);
  await expect(page.getByTestId('sketch-line')).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await expect(page.locator('[data-sketch-route="point"]')).toBeVisible();
  await page.getByRole('button', { name: /Удалить точку/ }).click();

  await expect(sketchPointNames(page)).toHaveCount(1);
  await expect(page.getByTestId('sketch-line')).toHaveCount(0);
  const removalNotice = page.getByTestId('removal-notice');
  await expect(removalNotice).toHaveAttribute('role', 'status');
  await expect(removalNotice).toHaveAttribute('aria-live', 'polite');
  await expect(removalNotice).toHaveAttribute('aria-atomic', 'true');
  await expect(removalNotice).toContainText('Доступно действие «Отменить»');

  await page.locator('.center-status').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(sketchPointNames(page)).toHaveCount(2);
  await expect(page.getByTestId('sketch-line')).toHaveCount(1);
});

/**
 * A key belongs to the topmost layer. An open dialog is that layer: while it stands,
 * Delete has no business erasing what is selected on the paper behind it, and Escape must
 * close the dialog without also resetting the tool and the selection under it.
 *
 * Both presses are tried on «Справка» — a dialog that has nothing to do with the sketch at
 * all. If a key reaches the drawing from there, it reaches it from any dialog.
 */
test('an open dialog keeps Delete and Escape to itself, leaving the sketch behind it alone', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.35);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await expect(sketchPointNames(page)).toHaveCount(2);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await clickRendered(page, sketch.getByTestId('sketch-point').first().locator('.sketch-dot'));
  await expect(page.locator('[data-sketch-route="point"]')).toBeVisible();

  const dialog = page.locator('[aria-modal="true"]');
  await page.getByRole('button', { name: 'Справка' }).click();
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await nextFrames(page, 3);
  // The point is intact and the dialog is still up: neither press went anywhere.
  await expect(sketchPointNames(page)).toHaveCount(2);
  await expect(dialog).toBeVisible();

  // Escape closes the dialog and stops there: the selected point stays selected instead
  // of being dropped along with it by the same press.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-sketch-route="point"]')).toBeVisible();

  // With no dialog the same key works as always — the guard shuts a door, it does not weld it.
  await page.keyboard.press('Delete');
  await expect(sketchPointNames(page)).toHaveCount(1);
});

test('deleting a line drawn by tapping empty canvas twice removes both endpoints it created for itself, in one undo step', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');
  const spotA = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3 };
  const spotB = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.3 };

  // Both taps land on empty canvas — the draw tool creates each endpoint itself, exactly
  // the case the product owner reported: points never asked for on their own.
  await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
  await page.mouse.click(spotA.x, spotA.y);
  await page.mouse.click(spotB.x, spotB.y);
  await expect(sketchPointNames(page)).toHaveCount(2);
  await expect(page.getByTestId('sketch-line')).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await clickRendered(page, sketch.getByTestId('sketch-line').locator('line.sketch-line'));
  await expect(page.locator('[data-sketch-route="line"]')).toBeVisible();
  await page.getByRole('button', { name: /Удалить линию/ }).click();

  // The line and both of its own points are gone together.
  await expect(page.getByTestId('sketch-line')).toHaveCount(0);
  await expect(sketchPointNames(page)).toHaveCount(0);
  await expect(page.locator('.center-status')).toContainText('вместе с ней 2 точки');

  await page.locator('.center-status').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(sketchPointNames(page)).toHaveCount(2);
  await expect(page.getByTestId('sketch-line')).toHaveCount(1);
});

test('deleting a line joining two deliberately placed points leaves both points behind', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');
  const spotA = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.7 };
  const spotB = { x: box.x + box.width * 0.7, y: box.y + box.height * 0.7 };

  // Both points are placed on purpose first, then joined — the draw tool lands on an
  // existing point at each tap instead of creating one of its own.
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(spotA.x, spotA.y);
  await page.mouse.click(spotB.x, spotB.y);
  await expect(sketchPointNames(page)).toHaveCount(2);

  await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
  await page.mouse.click(spotA.x, spotA.y);
  await page.mouse.click(spotB.x, spotB.y);
  await expect(page.getByTestId('sketch-line')).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await clickRendered(page, sketch.getByTestId('sketch-line').locator('line.sketch-line'));
  await expect(page.locator('[data-sketch-route="line"]')).toBeVisible();
  await page.getByRole('button', { name: /Удалить линию/ }).click();

  // Only the line is gone — neither point was the line's own by-product.
  await expect(page.getByTestId('sketch-line')).toHaveCount(0);
  await expect(sketchPointNames(page)).toHaveCount(2);
  await expect(page.locator('.center-status')).not.toContainText('точк');
});

test('облако плоскости и надпись появляются своими инструментами и получают подпись', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await page.locator('.toolrail').getByRole('button', { name: 'Облако плоскости' }).click();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.45, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('sketch-blob')).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Надпись' }).click();
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.7);
  await expect(page.locator('[data-testid="sketch-label"]')).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await page.getByTestId('sketch-blob').click();
  await page.getByLabel('Подпись условной плоскости').fill('α');
  await expect(page.locator('.sketch-blob-label')).toHaveText('α');
});

// Placing a label focuses its «Текст» field — but a field inside a collapsed column is
// `display: none`, and focus on it does nothing: the teacher placed an inscription, watched
// a bare mark appear and typed into a canvas that answers keys with tool shortcuts. The
// column that holds the field now opens with the object that needs it, so the promise holds
// whatever state the teacher left the column in.
test('«Надпись» и «Облако плоскости» открывают свёрнутую колонку и дают печатать сразу', async ({ page }) => {
  await openEmptySketch(page);
  await page.locator('.column--left .column__collapse').click();
  await expect(page.locator('.column--left')).toBeHidden();

  const sketch = page.getByTestId('sketch');
  // Measured with the column already collapsed: the drawing owns the freed width now.
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await page.locator('.toolrail').getByRole('button', { name: 'Надпись' }).click();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await expect(page.getByTestId('sketch-label')).toHaveCount(1);
  await expect(page.locator('[data-sketch-route="label"]')).toBeVisible();

  const textInput = page.getByLabel('Текст надписи наброска');
  await expect(textInput).toBeFocused();
  await page.keyboard.type('AB ∥ CD');
  await expect(page.locator('[data-testid="sketch-label"] .sketch-label-text')).toHaveText('AB ∥ CD');

  // A plane cloud makes the same promise about its own caption, and used to lose it the
  // same way.
  await page.locator('.column--left .column__collapse').click();
  await expect(page.locator('.column--left')).toBeHidden();
  const wide = await sketch.boundingBox();
  if (!wide) throw new Error('Набросок не отрисован');
  await page.locator('.toolrail').getByRole('button', { name: 'Облако плоскости' }).click();
  await page.mouse.move(wide.x + wide.width * 0.2, wide.y + wide.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(wide.x + wide.width * 0.45, wide.y + wide.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('sketch-blob')).toHaveCount(1);
  await expect(page.locator('.column--left')).toBeVisible();
  // The caption arrives auto-named (α, β, …); the caret is already in it, so replacing that
  // name takes no click either.
  await expect(page.getByLabel('Подпись условной плоскости')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('β');
  await expect(page.locator('.sketch-blob-label')).toHaveText('β');
});

// D-1: placing a label used to leave the teacher with an empty, barely-visible object and
// no visible way to type into it — the mode stayed «Надпись», nothing was selected, and
// the left column kept showing the sketch overview instead of the new label's own route.
test('«Надпись» выбирает поставленный объект и сразу даёт печатать в него', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await page.locator('.toolrail').getByRole('button', { name: 'Надпись' }).click();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);

  // The object exists, is already selected, and its own route is open — no separate trip
  // through «Выбрать» mode and a click on a barely-visible dot is needed.
  await expect(page.getByTestId('sketch-label')).toHaveCount(1);
  await expect(page.locator('[data-sketch-route="label"]')).toBeVisible();
  // An unwritten label still reads as something, not an invisible mark.
  await expect(page.locator('[data-testid="sketch-label"] .sketch-label-empty')).toHaveCount(1);

  // The caret is already in the text field — typing works with no click into it at all.
  const textInput = page.getByLabel('Текст надписи наброска');
  await expect(textInput).toBeFocused();
  await page.keyboard.type('AB ∥ CD');
  await expect(page.locator('[data-testid="sketch-label"] .sketch-label-text')).toHaveText('AB ∥ CD');

  // A second label, placed while still in «Надпись» mode, gets the same treatment: fresh
  // selection, fresh focus, ready to type immediately again.
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.75);
  await expect(page.getByTestId('sketch-label')).toHaveCount(2);
  await expect(textInput).toBeFocused();
  await expect(textInput).toHaveValue('');
  await page.keyboard.type('второй очень длинный текст');
  const labelTexts = page.locator('[data-testid="sketch-label"] .sketch-label-text');
  await expect(labelTexts).toHaveText(['AB ∥ CD', 'второй очень длинный текст']);

  const longLabelBox = await labelTexts.last().boundingBox();
  if (!longLabelBox) throw new Error('Длинная надпись не отрисована');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await page.locator('[data-sketch-route="label"]').getByRole('button', { name: 'К обзору' }).click();
  await page.mouse.click(longLabelBox.x + longLabelBox.width - 2, longLabelBox.y + longLabelBox.height / 2);
  await expect(page.locator('[data-sketch-route="label"]')).toBeVisible();

  // A marquee touching only the far end of the glyph box selects the same owner.
  await page.locator('[data-sketch-route="label"]').getByRole('button', { name: 'К обзору' }).click();
  await page.mouse.move(longLabelBox.x + longLabelBox.width + 10, longLabelBox.y - 6);
  await page.mouse.down();
  await page.mouse.move(longLabelBox.x + longLabelBox.width - 5, longLabelBox.y + longLabelBox.height + 6, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('[data-sketch-route="label"]')).toBeVisible();
});

// D-2: a plane cloud drawn small and then covered by a bigger one, drawn afterwards, must
// stay reachable — `blobAt`/`pickBlob` picks the smallest of the containing clouds, not
// the last one drawn (see `src/ui/sketchPick.ts` for the exhaustive, non-visual coverage
// of this over nested/overlapping/disjoint arrangements).
test('вложенное облако меньшего размера остаётся выбираемым под большим', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  const drag = async (from: [number, number], to: [number, number]) => {
    await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 });
    await page.mouse.up();
  };

  await page.locator('.toolrail').getByRole('button', { name: 'Облако плоскости' }).click();
  // The small cloud is drawn FIRST, centred on the canvas…
  await drag([0.46, 0.46], [0.54, 0.54]);
  // …then a big cloud is drawn SECOND, fully enclosing it — exactly the arrangement that
  // made the small cloud permanently unreachable before the fix ("last drawn wins").
  await drag([0.1, 0.1], [0.9, 0.9]);
  await expect(page.getByTestId('sketch-blob')).toHaveCount(2);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  const label = page.getByLabel('Подпись условной плоскости');

  // A click at the shared centre picks the SMALL cloud (drawn first, so labelled «α»),
  // even though the big one, drawn on top, also contains that point.
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await expect(page.locator('[data-sketch-route="blob"]')).toBeVisible();
  await expect(label).toHaveValue('α');

  // Move the SMALL cloud's own label outside its outline but keep it over the large
  // cloud. The label remains a target for its owner; the containing cloud must not steal
  // either a direct click or the equivalent marquee selection.
  const offsetX = page.getByRole('spinbutton', { name: 'Смещение X' });
  await offsetX.fill('5');
  await offsetX.press('Enter');
  const smallLabel = page.locator('.sketch-blob-label').filter({ hasText: 'α' });
  const smallLabelBox = await smallLabel.boundingBox();
  if (!smallLabelBox) throw new Error('Вынесенная подпись малой плоскости не отрисована');
  await page.locator('[data-sketch-route="blob"]').getByRole('button', { name: 'К обзору' }).click();
  await page.mouse.click(
    smallLabelBox.x + smallLabelBox.width / 2,
    smallLabelBox.y + smallLabelBox.height / 2,
  );
  await expect(label).toHaveValue('α');
  await page.locator('[data-sketch-route="blob"]').getByRole('button', { name: 'К обзору' }).click();
  // The label lies over the big cloud, so an ordinary drag would correctly move that
  // cloud. Shift explicitly asks for a marquee and makes the label-selection contract
  // reachable even when no empty paper surrounds the target.
  await page.keyboard.down('Shift');
  await page.mouse.move(smallLabelBox.x + smallLabelBox.width + 4, smallLabelBox.y - 4);
  await page.mouse.down();
  await page.mouse.move(smallLabelBox.x - 4, smallLabelBox.y + smallLabelBox.height + 4, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(label).toHaveValue('α');

  // A click well inside the big cloud but outside the small one still reaches the big
  // one («β») — the fix does not make the big cloud unreachable in exchange. It has to
  // clear the small cloud's own caption too: the step above moved that caption out to the
  // right, onto the big cloud, and the contract just checked is that it still belongs to
  // the small one. So the click stays well above the captions' row rather than in it.
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.3);
  await expect(label).toHaveValue('β');
});

test('переживает перезагрузку страницы', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.4);
  await expect(sketchPointNames(page)).toHaveCount(1);
  await waitForStoredWork(page);

  await page.reload();
  await expect(page.getByTestId('sketch')).toBeVisible();
  await expect(sketchPointNames(page)).toHaveCount(1);
  await expect(sketchPointNames(page).first()).toHaveText('A');
});

test.describe('готовые схемы', () => {
  // Скоуп на сам чертёж: превью в списке пресетов рисуются тем же `SketchArtwork` и несут
  // те же data-testid, что и настоящие точки, — их не следует путать с содержимым холста.
  function canvasPointNames(page: import('@playwright/test').Page) {
    return page.getByTestId('sketch').locator('[data-testid="sketch-point"] .sketch-name');
  }
  const undoButton = (page: import('@playwright/test').Page) =>
    page.locator('.topbar__history').getByRole('button', { name: 'Отменить' });

  test.beforeEach(async ({ page }) => {
    await openEmptySketch(page);
  });

  test('превью видно до выбора, а вставка заполняет пустой набросок одним шагом отмены', async ({ page }) => {
    await page.getByRole('button', { name: 'Готовые схемы' }).click();
    const items = page.locator('.sketch-preset-item');
    // Шесть конфигураций из референса — со своим именем, кратким условием и превью.
    await expect(items).toHaveCount(6);
    for (let i = 0; i < 6; i += 1) {
      await expect(items.nth(i).locator('.sketch-preset-item__preview')).toBeVisible();
      await expect(items.nth(i).locator('.sketch-preset-item__title')).not.toHaveText('');
    }

    await items.first().click();
    // Пустой набросок: подтверждение не спрашивается, панель сама возвращается к обзору.
    await expect(page.locator('.sketch-preset-item')).toHaveCount(0);
    await expect(canvasPointNames(page)).not.toHaveCount(0);

    await expect(undoButton(page)).toBeEnabled();
    await undoButton(page).click();
    await expect(canvasPointNames(page)).toHaveCount(0);
  });

  test('поверх непустого наброска вставка спрашивает подтверждения и заменяет только после согласия', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.4);
    await expect(canvasPointNames(page)).toHaveCount(1);

    await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
    await page.getByRole('button', { name: 'Готовые схемы' }).click();
    const items = page.locator('.sketch-preset-item');

    // Отказ оставляет ровно то, что уже было нарисовано, и список пресетов остаётся открыт.
    await items.first().click();
    await expect(page.getByRole('dialog', { name: 'Заменить набросок?' })).toBeVisible();
    await page.getByRole('button', { name: 'Оставить как есть' }).click();
    await expect(canvasPointNames(page)).toHaveCount(1);
    await expect(canvasPointNames(page).first()).toHaveText('A');

    // Согласие заменяет набросок целиком одним шагом отмены.
    await items.first().click();
    await page.getByRole('button', { name: 'Вставить схему' }).click();
    await expect(page.locator('.sketch-preset-item')).toHaveCount(0);
    await expect(canvasPointNames(page)).not.toHaveCount(1);

    await undoButton(page).click();
    await expect(canvasPointNames(page)).toHaveCount(1);
    await expect(canvasPointNames(page).first()).toHaveText('A');
  });
});

// «Очистить набросок» is the whole-sketch counterpart of deleting one object at a time:
// one undo step, gated behind the same empty-sketch confirmation the preset picker
// already uses (`sketchClearConfirmation`, sharing its guard with
// `sketchPresetReplacementConfirmation` in `app/sketchPresetChange.ts`).
test.describe('«Очистить набросок»', () => {
  const clearButton = (page: import('@playwright/test').Page) =>
    page.getByRole('button', { name: 'Очистить набросок', exact: true });

  test.beforeEach(async ({ page }) => {
    await openEmptySketch(page);
  });

  test('не предлагается, пока набросок пуст', async ({ page }) => {
    await expect(clearButton(page)).toHaveCount(0);
  });

  test('спрашивает подтверждения и стирает весь чертёж одним отменяемым шагом', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.3);

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.3);

    await page.locator('.toolrail').getByRole('button', { name: 'Облако плоскости' }).click();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.6);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.75, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByTestId('sketch-blob')).toHaveCount(1);

    await page.locator('.toolrail').getByRole('button', { name: 'Надпись' }).click();
    await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.2);
    // Placing a label lands on its own route — back out to the overview, where the
    // whole-sketch actions live.
    await page.getByRole('button', { name: 'К обзору' }).click();

    await expect(sketchPointNames(page)).toHaveCount(2);
    await expect(page.getByTestId('sketch-line')).toHaveCount(1);
    await expect(page.getByTestId('sketch-blob')).toHaveCount(1);
    await expect(page.locator('[data-testid="sketch-label"]')).toHaveCount(1);

    // Declining leaves the whole drawing exactly as it was.
    await clearButton(page).click();
    await expect(page.getByRole('dialog', { name: 'Очистить набросок?' })).toBeVisible();
    await page.getByRole('button', { name: 'Оставить как есть' }).click();
    await expect(sketchPointNames(page)).toHaveCount(2);

    // Accepting wipes every kind of sketch object in one dispatch.
    await clearButton(page).click();
    await page.getByRole('button', { name: 'Да, очистить набросок' }).click();
    await expect(sketchPointNames(page)).toHaveCount(0);
    await expect(page.getByTestId('sketch-line')).toHaveCount(0);
    await expect(page.getByTestId('sketch-blob')).toHaveCount(0);
    await expect(page.locator('[data-testid="sketch-label"]')).toHaveCount(0);
    // Nothing left to clear, so the action itself is gone too.
    await expect(clearButton(page)).toHaveCount(0);

    // One undo step brings the whole drawing back, not just part of it.
    await page.locator('.center-status').getByRole('button', { name: 'Отменить', exact: true }).click();
    await expect(sketchPointNames(page)).toHaveCount(2);
    await expect(page.getByTestId('sketch-line')).toHaveCount(1);
    await expect(page.getByTestId('sketch-blob')).toHaveCount(1);
    await expect(page.locator('[data-testid="sketch-label"]')).toHaveCount(1);
  });
});

test('presentation hides the sketch building tools but keeps looking around, the drawing and the view switch', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.4);
  await expect(sketchPointNames(page)).toHaveCount(1);

  await page.getByRole('button', { name: 'Режим показа' }).click();
  await nextFrames(page);

  // Not one building button is left — only what creates nothing: «Обзор», which moves the
  // sheet during a lesson, and «Выбрать».
  const rail = page.locator('.toolrail');
  await expect(rail.getByRole('button')).toHaveCount(2);
  await expect(rail.getByRole('button', { name: 'Обзор' })).toBeVisible();
  await expect(rail.getByRole('button', { name: 'Выбрать' })).toBeVisible();
  await expect(rail.getByRole('button', { name: 'Поставить точку' })).toHaveCount(0);
  // Чертёж и уже поставленная точка остаются на экране.
  await expect(page.getByTestId('sketch')).toBeVisible();
  await expect(sketchPointNames(page)).toHaveCount(1);

  // And «Обзор» really does move the sheet during presentation, changing nothing on it.
  await rail.getByRole('button', { name: 'Обзор' }).click();
  const beforePan = await viewBoxOf(sketch);
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.58, box.y + box.height * 0.56, { steps: 6 });
  await page.mouse.up();
  expect((await viewBoxOf(sketch))[0]).not.toBeCloseTo(beforePan[0], 5);
  await expect(sketchPointNames(page)).toHaveCount(1);
  // Вид по-прежнему переключаем.
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  await expect(page.getByTestId('sketch')).toBeVisible();
});

// «Пустая сцена» in the template picker is the one door into a figureless document — the
// same scenario an arbitrary hand-built polyhedron starts from too (per the in-app help).
test('«Изменить → Пустая сцена» открывает фигуру без единой вершины, и «Набросок» рядом с ней работает как обычно', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.locator('.column--left').getByRole('button', { name: 'Изменить' }).click();
  await page.getByLabel('Шаблон многогранника').selectOption('empty');

  await openFigureRoute(page, 'overview');
  await expect(page.getByText('вершины: 0', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  await expect(page.getByTestId('sketch')).toBeVisible();
});

/**
 * Construction aids: the live preview and snap that fire while placing a point or drawing
 * a line (`ui/sketchSnap.ts` holds the resolution itself and its own unit tests cover the
 * angle/parallel/extension/grid arithmetic by enumeration; this block checks the wiring —
 * that a lock actually shows before the tap, that it is visually distinct from a near miss,
 * and that both toggles actually change what commits).
 */
test.describe('опорные направления и сетка при рисовании', () => {
  test.beforeEach(async ({ page }) => {
    await openEmptySketch(page);
  });

  function lineEndpoints(page: import('@playwright/test').Page, nth = 0) {
    return page.getByTestId('sketch-line').nth(nth).locator('line.sketch-line');
  }

  async function readLine(locator: import('@playwright/test').Locator) {
    return {
      x1: Number(await locator.getAttribute('x1')),
      y1: Number(await locator.getAttribute('y1')),
      x2: Number(await locator.getAttribute('x2')),
      y2: Number(await locator.getAttribute('y2')),
    };
  }

  /**
   * A horizontal baseline A→B for the composed-lock tests below to align against — B is
   * its right (larger-x) endpoint. Grid snap is switched off for the rest of the test
   * that calls this: the composed-lock tolerance windows below are reasoned about in
   * screen pixels straight from the click coordinates, which only holds if a point lands
   * exactly where clicked instead of rounded to the nearest half-unit first.
   */
  async function drawHorizontalBaseline(
    page: import('@playwright/test').Page,
    box: { x: number; y: number; width: number; height: number },
  ): Promise<{ a: { x: number; y: number }; b: { x: number; y: number } }> {
    const a = { x: box.x + box.width * 0.15, y: box.y + box.height * 0.3 };
    const b = { x: box.x + box.width * 0.65, y: box.y + box.height * 0.3 };
    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await page.locator('label.switch').filter({ hasText: 'Привязка к сетке' }).click();
    await page.mouse.click(a.x, a.y);
    await page.mouse.click(b.x, b.y);
    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await page.mouse.click(a.x, a.y);
    await page.mouse.click(b.x, b.y);
    await expect(page.getByTestId('sketch-line')).toHaveCount(1);
    await page.keyboard.press('Escape');
    return { a, b };
  }

  test('линия ловится на вертикаль от начальной точки, и это видно до тапа', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');
    const marker = sketch.getByTestId('sketch-snap-marker');
    const guide = sketch.getByTestId('sketch-guide');
    const rubberBand = sketch.getByTestId('sketch-draw-preview');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
    const a = await renderedSpot(sketch.getByTestId('sketch-point').first().locator('.sketch-dot'));

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await page.mouse.click(a.x, a.y);
    // A few pixels off true vertical — well inside the lock's own tolerance.
    await page.mouse.move(a.x + 4, a.y - 140, { steps: 8 });

    // Visible before the tap: the guide ray, the rubber-band segment and a locked marker.
    await expect(marker).toHaveAttribute('data-snap-kind', 'angle');
    await expect(guide).toHaveCount(1);
    await expect(rubberBand).toHaveCount(1);

    await page.mouse.click(a.x + 4, a.y - 140);
    await expect(marker).toHaveCount(0);
    const line = await readLine(lineEndpoints(page));
    expect(line.x1).toBeCloseTo(line.x2, 6);
    expect(Math.abs(line.y1 - line.y2)).toBeGreaterThan(1);
  });

  test('линия ловится на параллель уже нарисованной наклонной линии, и сама линия подсвечивается', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    // A deliberately oblique source line — off the 45° ladder.
    const p1 = { x: box.x + box.width * 0.25, y: box.y + box.height * 0.55 };
    const p2 = { x: p1.x + 250, y: p1.y - 90 };
    await page.mouse.click(p1.x, p1.y);
    await page.mouse.click(p2.x, p2.y);
    // The line tool is a continuous polyline now; finish the source before starting an
    // independent parallel line below it.
    await page.keyboard.press('Escape');

    const sourceStart = await renderedSpot(sketch.getByTestId('sketch-point').nth(0).locator('.sketch-dot'));
    const sourceEnd = await renderedSpot(sketch.getByTestId('sketch-point').nth(1).locator('.sketch-dot'));
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.8);
    const origin = await renderedSpot(sketch.getByTestId('sketch-point').nth(2).locator('.sketch-dot'));
    // The pointer is four pixels from the translated visible source direction.
    const target = { x: origin.x + sourceEnd.x - sourceStart.x, y: origin.y + sourceEnd.y - sourceStart.y + 4 };
    for (const point of [p1, p2, sourceStart, sourceEnd, origin, target]) {
      expect(point.x).toBeGreaterThan(box.x);
      expect(point.x).toBeLessThan(box.x + box.width);
      expect(point.y).toBeGreaterThan(box.y);
      expect(point.y).toBeLessThan(box.y + box.height);
    }
    await page.mouse.move(target.x, target.y, { steps: 10 });

    const marker = sketch.getByTestId('sketch-snap-marker');
    await expect(marker).toHaveAttribute('data-snap-kind', 'parallel');
    await expect(sketch.getByTestId('sketch-guide-source')).toHaveCount(1);

    await page.mouse.click(target.x, target.y);
    const source = await readLine(lineEndpoints(page, 0));
    const drawn = await readLine(lineEndpoints(page, 1));
    const sourceSlope = (source.y2 - source.y1) / (source.x2 - source.x1);
    const drawnSlope = (drawn.y2 - drawn.y1) / (drawn.x2 - drawn.x1);
    expect(drawnSlope).toBeCloseTo(sourceSlope, 3);
  });

  test('линия под случайным углом остаётся непойманной, и это выглядит иначе, чем захват', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');
    const marker = sketch.getByTestId('sketch-snap-marker');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    // Grid off too, so a miss on the angle ladder has nothing left to fall back onto —
    // the clean case for "not caught at all" rather than "caught by the other snap". The
    // toggle lives on the canvas overlay itself, next to «К опорным направлениям», and
    // only while a placing tool is active — hence toggling it after selecting the tool.
    await page.locator('label.switch').filter({ hasText: 'Привязка к сетке' }).click();

    const a = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.35 };
    await page.mouse.click(a.x, a.y);
    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await page.mouse.click(a.x, a.y);

    // ~24° off horizontal: comfortably outside the ladder's tolerance band around every
    // multiple of 45°, and nothing else drawn yet to be parallel to.
    await page.mouse.move(a.x + 90, a.y - 40, { steps: 8 });
    await expect(marker).toHaveAttribute('data-snap-kind', 'none');
    await expect(sketch.getByTestId('sketch-guide')).toHaveCount(0);
    await expect(sketch.getByTestId('sketch-guide-source')).toHaveCount(0);

    await page.mouse.click(a.x + 90, a.y - 40);
    const line = await readLine(lineEndpoints(page));
    // Neither vertical nor horizontal.
    expect(Math.abs(line.x1 - line.x2)).toBeGreaterThan(1);
    expect(Math.abs(line.y1 - line.y2)).toBeGreaterThan(1);
  });

  test('«К опорным направлениям» выключается для всей страницы и снимает захват угла', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await page.locator('label.switch').filter({ hasText: 'К опорным направлениям' }).click();

    const a = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.5 };
    await page.mouse.click(a.x, a.y);
    // A drift well wider than one grid cell, so rounding each end to the (still-on) grid
    // independently cannot coincidentally paper back over a missing angle lock the way a
    // few-pixel drift could.
    await page.mouse.move(a.x + 40, a.y - 140, { steps: 8 });
    // The angle ladder is off, but the grid toggle is untouched and stays on — so the
    // marker may legitimately still read "grid" here; what must not happen is the solid,
    // locked "angle" look, and no direction guide.
    await expect(sketch.getByTestId('sketch-snap-marker')).not.toHaveAttribute('data-snap-kind', 'angle');
    await expect(sketch.getByTestId('sketch-guide')).toHaveCount(0);

    await page.mouse.click(a.x + 40, a.y - 140);
    const line = await readLine(lineEndpoints(page));
    // The deliberate horizontal drift survives into the model — no lock quietly
    // straightened it back out.
    expect(Math.abs(line.x1 - line.x2)).toBeGreaterThan(0.3);
  });

  test('«Привязка к сетке» на чертеже решает, округляется ли свободная точка', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');
    const dot = (nth: number) => page.locator('[data-testid="sketch-point"] .sketch-dot').nth(nth);

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    // A fraction of the canvas picked so the resulting sketch coordinate is nowhere near
    // a half-unit multiple by chance.
    await page.mouse.click(box.x + box.width * 0.5137, box.y + box.height * 0.6183);
    const gridOn = Number(await dot(0).getAttribute('cx'));
    expect(Math.abs(gridOn * 2 - Math.round(gridOn * 2))).toBeLessThan(1e-6);

    // The toggle sits on the canvas overlay itself, next to «К опорным направлениям» —
    // no popover to open, since it is only ever relevant while a placing tool is active.
    await page.locator('label.switch').filter({ hasText: 'Привязка к сетке' }).click();

    await page.mouse.click(box.x + box.width * 0.6821, box.y + box.height * 0.2734);
    const gridOff = Number(await dot(1).getAttribute('cx'));
    expect(Math.abs(gridOff * 2 - Math.round(gridOff * 2))).toBeGreaterThan(0.05);
  });

  test('with both snaps on, a locked line ends on a grid node', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');
    // Both snaps are on by default: the direction lock takes "which way", the grid takes
    // "how far", and the two promises do not fight.
    const step = Number(await sketch.getByTestId('sketch-grid').getAttribute('data-step'));
    expect(step).toBeGreaterThan(0);

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    const a = { x: box.x + box.width * 0.25, y: box.y + box.height * 0.55 };
    await page.mouse.click(a.x, a.y);

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await page.mouse.click(a.x, a.y);
    // Almost horizontal — inside the lock's tolerance, at a length that is no multiple of
    // the step.
    const end = { x: a.x + box.width * 0.37, y: a.y + 5 };
    await page.mouse.move(end.x, end.y, { steps: 8 });
    await expect(sketch.getByTestId('sketch-snap-marker')).toHaveAttribute('data-snap-kind', 'angle');
    await page.mouse.click(end.x, end.y);

    const line = await readLine(lineEndpoints(page));
    // Exactly horizontal: the direction lock has not gone anywhere…
    expect(line.y1).toBeCloseTo(line.y2, 6);
    // …and both ends sit on the grid lines the teacher can see under the drawing.
    for (const value of [line.x1, line.y1, line.x2, line.y2]) {
      expect(Math.abs(value / step - Math.round(value / step))).toBeLessThan(1e-6);
    }
  });

  test('switching a snap halfway through a polyline does not drop the construction', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
    await expect(page.getByTestId('sketch-point')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Завершить ломаную' })).toBeVisible();

    await page.locator('label.switch').filter({ hasText: 'Привязка к сетке' }).click();
    await page.locator('label.switch').filter({ hasText: 'К опорным направлениям' }).click();

    // The switch answers "how does the next point land", not "start again": the polyline's
    // first point and the polyline itself are still there.
    await expect(page.getByTestId('sketch-point')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Завершить ломаную' })).toBeVisible();
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.35);
    await expect(page.getByTestId('sketch-line')).toHaveCount(1);
  });

  test('«Привязка к сетке» видна и при постановке надписи, у которой нет направления', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Надпись' }).click();
    await expect(page.locator('label.switch').filter({ hasText: 'Привязка к сетке' })).toBeVisible();
    // «К опорным направлениям» has no direction to lock a label onto, so it stays hidden.
    await expect(page.locator('label.switch').filter({ hasText: 'К опорным направлениям' })).toHaveCount(0);

    await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
    await expect(page.locator('label.switch').filter({ hasText: 'Привязка к сетке' })).toHaveCount(0);
  });

  /**
   * Composition: a direction lock and a point alignment no longer compete for the same
   * point — they solve together for its intersection (`sketchSnap.ts`'s own doc comment
   * on composition). These four tests check the wiring end to end (panel → snap
   * resolution → preview render → committed geometry), not the arithmetic itself, which
   * `sketchSnap.test.ts` already covers by enumeration. The near-parallel degenerate case
   * (`MIN_COMPOSE_ANGLE_DEG`) is deliberately left to that unit suite too: it needs a
   * ray only a few degrees from an alignment line, which is slow and brittle to aim for
   * through screen pixels and adds no confidence a browser test of the ordinary case does
   * not already give.
   */
  test('направление и выравнивание складываются: вторая линия выходит строго горизонтальной и совпадает по x с концом первой', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    const { b } = await drawHorizontalBaseline(page, box);

    const c = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.65 };
    await page.mouse.click(c.x, c.y);
    // A few pixels short of exact on both axes — inside the angle ladder's own tolerance
    // (horizontal) and inside the alignment corridor around B's column — so it is the
    // composed lock, not a lucky raw position, that has to land the point exactly.
    const aim = { x: b.x + 4, y: c.y - 6 };
    await page.mouse.move(aim.x, aim.y, { steps: 8 });
    await page.mouse.click(aim.x, aim.y);

    await expect(page.getByTestId('sketch-line')).toHaveCount(2);
    const first = await readLine(lineEndpoints(page, 0));
    const second = await readLine(lineEndpoints(page, 1));
    // The second line is genuinely horizontal — its own two endpoints share a y.
    expect(second.y1).toBeCloseTo(second.y2, 6);
    // Its free endpoint (x2 — the one the tap resolved) shares an x with the first line's
    // right endpoint, exactly, not just approximately.
    const firstRightX = Math.max(first.x1, first.x2);
    expect(second.x2).toBeCloseTo(firstRightX, 6);
  });

  test('пока жест ещё не завершён, видны обе направляющие и оба источника — исходная линия и исходная точка', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    const { b } = await drawHorizontalBaseline(page, box);

    const c = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.65 };
    await page.mouse.click(c.x, c.y);
    const aim = { x: b.x + 4, y: c.y - 6 };
    await page.mouse.move(aim.x, aim.y, { steps: 8 });

    const marker = sketch.getByTestId('sketch-snap-marker');
    // The pointer angle ties exactly between the 45° ladder's own horizontal rung and the
    // baseline's own direction (both 0°) — `KIND_PRIORITY` favours reusing the drawn line
    // over the anonymous ladder rung on a tie, so the reported kind names the baseline.
    await expect(marker).toHaveAttribute('data-snap-kind', 'parallel');
    // Two guides draw at once — the direction ray and the alignment rail — not one.
    await expect(sketch.getByTestId('sketch-guide')).toHaveCount(2);
    // Both sources are highlighted together: the baseline itself, and the point (B) the
    // free end is aligning with — the "two things explain this" cue a teacher needs to
    // trust that both locks actually engaged.
    await expect(sketch.getByTestId('sketch-guide-source')).toHaveCount(1);
    await expect(sketch.getByTestId('sketch-align-source')).toHaveCount(1);

    // Finish the gesture so the test leaves no dangling in-progress line behind.
    await page.mouse.click(aim.x, aim.y);
    await expect(page.getByTestId('sketch-line')).toHaveCount(2);
  });

  test('точка рядом, но не на выравнивании, не даёт направляющей и не подсвечивается — это выглядит иначе, чем настоящий захват', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    const { b } = await drawHorizontalBaseline(page, box);

    const c = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.65 };
    await page.mouse.click(c.x, c.y);
    // Still aimed close enough to horizontal to lock the direction, but 60px off B's own
    // column — comfortably outside the 10px mouse pick radius the alignment corridor
    // uses, so only the direction should catch, never the alignment.
    const aim = { x: b.x - 60, y: c.y - 6 };
    await page.mouse.move(aim.x, aim.y, { steps: 8 });

    const marker = sketch.getByTestId('sketch-snap-marker');
    await expect(marker).toHaveAttribute('data-snap-kind', 'parallel');
    // Only the direction guide draws — no alignment rail, and no point picked out as an
    // alignment source.
    await expect(sketch.getByTestId('sketch-guide')).toHaveCount(1);
    await expect(sketch.getByTestId('sketch-align-source')).toHaveCount(0);
  });

  /*
   * A row and a column run across the whole plane, so before `alignReach` the nearest
   * point on one could be a mark the teacher cannot even see — far off in the drawing, or
   * scrolled off the page — and it would quietly claim the placement anyway. The ceiling
   * is four fifths of the shorter visible side (`ALIGN_REACH_SHARE`), read here off the
   * canvas the same way the panel reads it off the frame on screen.
   */
  test('выравнивание не ловит точку дальше четырёх пятых видимого листа, но ловит ближнюю', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');
    const reach = Math.min(box.width, box.height) * 0.8;

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await page.locator('label.switch').filter({ hasText: 'Привязка к сетке' }).click();
    const row = box.y + box.height * 0.5;
    const source = { x: box.x + 8, y: row };
    await page.mouse.click(source.x, source.y);
    await expect(page.getByTestId('sketch-point')).toHaveCount(1);

    const marker = sketch.getByTestId('sketch-snap-marker');

    // Level with the point — a few pixels inside the alignment corridor — but past the
    // reach: nothing locks, and the placement stays exactly where the pointer is.
    await page.mouse.move(source.x + reach * 1.05, row + 3, { steps: 8 });
    await expect(marker).toHaveAttribute('data-snap-kind', 'none');
    await expect(sketch.getByTestId('sketch-guide')).toHaveCount(0);
    await expect(sketch.getByTestId('sketch-align-source')).toHaveCount(0);

    // The same corridor, comfortably inside the reach: the rail draws and the source point
    // is picked out, exactly as before.
    await page.mouse.move(source.x + reach * 0.6, row + 3, { steps: 8 });
    await expect(marker).toHaveAttribute('data-snap-kind', 'align');
    await expect(sketch.getByTestId('sketch-guide')).toHaveCount(1);
    await expect(sketch.getByTestId('sketch-align-source')).toHaveCount(1);
  });

  test.describe('касанием', () => {
    test.use({ hasTouch: true });

    test('составной захват — направление и выравнивание вместе — работает и при касании', async ({ page }) => {
      const sketch = page.getByTestId('sketch');
      const box = await sketch.boundingBox();
      if (!box) throw new Error('Набросок не отрисован');

      await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
      await page.locator('label.switch').filter({ hasText: 'Привязка к сетке' }).click();
      const a = { x: box.x + box.width * 0.15, y: box.y + box.height * 0.3 };
      const b = { x: box.x + box.width * 0.65, y: box.y + box.height * 0.3 };
      await svgTouchDrag(sketch, a, 0, 0, 1);
      await svgTouchDrag(sketch, b, 0, 0, 1);

      await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
      await svgTouchDrag(sketch, a, 0, 0, 1);
      await svgTouchDrag(sketch, b, 0, 0, 1);
      await expect(page.getByTestId('sketch-line')).toHaveCount(1);
      await page.keyboard.press('Escape');

      const c = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.65 };
      // A separate tap commits C as the line's own start — same two-touch shape as the
      // baseline above, and as `lineStart` itself: it exists only once a first press has
      // already lifted, so the composed lock below has something to measure its angle
      // from.
      await svgTouchDrag(sketch, c, 0, 0, 1);

      const hold = await svgTouchHold(sketch);
      await hold.down(c);
      // Well inside the 20px touch pick radius on both axes — a finger is coarser than a
      // mouse, so the composed lock has more room to work with here than in the mouse
      // tests above.
      const aim = { x: b.x + 10, y: c.y - 10 };
      await hold.moveTo(aim);
      await expect(sketch.getByTestId('sketch-snap-marker')).toHaveAttribute('data-snap-kind', 'parallel');
      await expect(sketch.getByTestId('sketch-guide')).toHaveCount(2);
      await hold.up();

      await expect(page.getByTestId('sketch-line')).toHaveCount(2);
      const first = await readLine(lineEndpoints(page, 0));
      const second = await readLine(lineEndpoints(page, 1));
      expect(second.y1).toBeCloseTo(second.y2, 6);
      const firstRightX = Math.max(first.x1, first.x2);
      expect(second.x2).toBeCloseTo(firstRightX, 6);
    });

    test('превью видно, пока палец ещё держит экран, и точку можно поймать пальцем рядом с ней', async ({ page }) => {
      const sketch = page.getByTestId('sketch');
      const box = await sketch.boundingBox();
      if (!box) throw new Error('Набросок не отрисован');

      await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
      const a = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.45 };
      await svgTouchDrag(sketch, a, 0, 0, 1);
      await expect(sketchPointNames(page)).toHaveCount(1);

      await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
      const hold = await svgTouchHold(sketch);

      // A few pixels off A — inside the touch pick radius — reuses the point instead of
      // planting an unnamed twin beside it, and the ring shows which point that will be
      // before the finger ever lifts.
      await hold.down({ x: a.x + 6, y: a.y - 4 });
      await hold.moveTo({ x: a.x + 5, y: a.y - 5 });
      await expect(sketch.getByTestId('sketch-snap-marker')).toHaveAttribute('data-snap-kind', 'point');
      await hold.up();
      await expect(sketchPointNames(page)).toHaveCount(1);

      // Second point: press well away, drag the finger up-ish before releasing — the
      // preview must already show the vertical lock while the finger is still down, since
      // a board never gets a hover to show it beforehand.
      const start = { x: a.x + 2, y: a.y - 20 };
      const upish = { x: a.x + 5, y: a.y - 150 };
      await hold.down(start);
      await hold.moveTo(upish);
      await expect(sketch.getByTestId('sketch-snap-marker')).toHaveAttribute('data-snap-kind', 'angle');
      await expect(sketch.getByTestId('sketch-guide')).toHaveCount(1);
      await hold.up();

      await expect(page.getByTestId('sketch-line')).toHaveCount(1);
      const line = await readLine(lineEndpoints(page));
      expect(line.x1).toBeCloseTo(line.x2, 6);
    });
  });
});

/**
 * Инструменты, добавленные вслед за первым заходом: точка на наклонной линии (её нельзя
 * было поставить вовсе), настоящая сетка вместо фоновой картинки, карандаш, окружность и
 * пометка угла. Проверяется то, чего не видно на скриншоте: куда именно встаёт точка,
 * что переживает перезагрузку и что открывается в колонке свойств.
 */
test.describe('линии, сетка и новые инструменты', () => {
  test.beforeEach(async ({ page }) => {
    await openEmptySketch(page);
  });

  /** Экранное место точки по её подписи — щёлкать нужно туда, куда точка встала, а не туда, куда целились. */
  async function dotAt(page: import('@playwright/test').Page, name: string): Promise<{ x: number; y: number }> {
    const dot = page.getByTestId('sketch').locator('[data-testid="sketch-point"]')
      .filter({ hasText: name }).first().locator('circle');
    const box = await dot.boundingBox();
    if (!box) throw new Error(`Точка ${name} не отрисована`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  test('ставит точку ровно на наклонной линии, а не рядом с ней', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await page.mouse.click(box.x + box.width * 0.28, box.y + box.height * 0.72);
    await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.36);
    const a = await dotAt(page, 'A');
    const b = await dotAt(page, 'B');

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await page.mouse.click(a.x, a.y);
    await page.mouse.click(b.x, b.y);
    await expect(page.getByTestId('sketch-line')).toHaveCount(1);

    // Наводимся на середину наклонной линии: превью обязано объявить именно «на линии».
    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    await page.mouse.move(middle.x, middle.y);
    await expect(page.getByTestId('sketch-snap-marker')).toHaveAttribute('data-snap-kind', 'on-line');
    await page.mouse.click(middle.x, middle.y);

    // И встала она на самой линии: третья точка лежит между первыми двумя на одной прямой.
    const c = await dotAt(page, 'C');
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    expect(Math.abs(cross) / length).toBeLessThan(1.5);
  });

  test('сетка настоящая: её шаг меняется с приближением и совпадает с объявленным шагом привязки', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');
    const grid = page.getByTestId('sketch-grid');
    await expect(grid).toBeVisible();
    const before = Number(await grid.getAttribute('data-step'));
    expect(before).toBeGreaterThan(0);

    // Подпись рядом с переключателем называет тот же шаг, к которому идёт округление.
    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    const label = page.getByTestId('sketch-grid-step');
    await expect(label).toHaveText(`шаг ${String(before).replace('.', ',')}`);

    // Пятикратное приближение: одна ступень лесенки — это ровно вдвое, а кадр по умолчанию
    // стоит в середине своей ступени, поэтому меньшего увеличения может не хватить, чтобы
    // перевалить на соседнюю, и проверка молча ничего не проверяла бы.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let step = 0; step < 17; step += 1) await page.mouse.wheel(0, -120);
    await expect
      .poll(async () => Number(await grid.getAttribute('data-step')))
      .toBeLessThan(before);
    const after = Number(await grid.getAttribute('data-step'));
    await expect(label).toHaveText(`шаг ${String(after).replace('.', ',')}`);
    // Двоичная лесенка: всё, что стояло на крупном шаге, лежит и на мелком.
    expect(Math.log2(before / after) % 1).toBe(0);
  });

  test('карандаш оставляет штрих, он выбирается и переживает перезагрузку', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Карандаш' }).click();
    const from = { x: box.x + box.width * 0.25, y: box.y + box.height * 0.3 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let step = 1; step <= 20; step += 1) {
      await page.mouse.move(from.x + step * 6, from.y + Math.sin(step / 3) * 20);
    }
    await page.mouse.up();
    await expect(page.getByTestId('sketch-stroke')).toHaveCount(1);

    await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
    await page.mouse.click(from.x, from.y);
    await expect(page.locator('[data-sketch-route="stroke"]')).toBeVisible();

    await waitForStoredWork(page);
    await page.reload();
    await expect(page.getByTestId('sketch')).toBeVisible();
    await expect(page.getByTestId('sketch-stroke')).toHaveCount(1);
  });

  test('окружность рисуется от центра: почти круглая выправляется, а на сетке встаёт целыми шагами', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');
    const outlines = page.getByTestId('sketch-circle').locator('ellipse');

    const drawFrom = async (centre: { x: number; y: number }, dx: number, dy: number): Promise<void> => {
      await page.mouse.move(centre.x, centre.y);
      await page.mouse.down();
      await page.mouse.move(centre.x + dx * 0.6, centre.y + dy * 0.6);
      await page.mouse.move(centre.x + dx, centre.y + dy);
      await page.mouse.up();
    };

    await page.locator('.toolrail').getByRole('button', { name: 'Окружность' }).click();
    // Без привязки к сетке остаётся ровно то, что решает «К опорным направлениям»: почти
    // круглый след выправляется в настоящую окружность.
    await page.locator('label.switch').filter({ hasText: 'Привязка к сетке' }).click();
    await drawFrom({ x: box.x + box.width * 0.3, y: box.y + box.height * 0.35 }, 90, 88);
    await expect(outlines).toHaveCount(1);
    expect(Number(await outlines.nth(0).getAttribute('rx')))
      .toBeCloseTo(Number(await outlines.nth(0).getAttribute('ry')), 9);

    // С привязкой обе полуоси — целые шаги видимой сетки: очертание проходит по её узлам.
    await page.locator('label.switch').filter({ hasText: 'Привязка к сетке' }).click();
    const step = Number(await page.getByTestId('sketch-grid').getAttribute('data-step'));
    await drawFrom({ x: box.x + box.width * 0.66, y: box.y + box.height * 0.66 }, 120, 60);
    await expect(outlines).toHaveCount(2);
    for (const axis of ['rx', 'ry']) {
      const value = Number(await outlines.nth(1).getAttribute(axis)) / step;
      expect(value).toBeCloseTo(Math.round(value), 6);
    }

    // Щелчок по самому очертанию — окружность наброска это линия, а не залитый круг.
    await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
    const outlineBox = await outlines.nth(0).boundingBox();
    if (!outlineBox) throw new Error('Окружность не отрисована');
    await page.mouse.click(outlineBox.x + outlineBox.width / 2, outlineBox.y);
    await expect(page.locator('[data-sketch-route="circle"]')).toBeVisible();
  });

  test('«Добавить середину» ставит точку посередине выбранной линии и гаснет, когда она уже там', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.65);
    await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.65);
    const a = await dotAt(page, 'A');
    const b = await dotAt(page, 'B');

    await page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' }).click();
    await page.mouse.click(a.x, a.y);
    await page.mouse.click(b.x, b.y);

    await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
    await page.mouse.click((a.x + b.x) / 2, (a.y + b.y) / 2);
    await expect(page.locator('[data-sketch-route="line"]')).toBeVisible();
    const middleButton = page.getByRole('button', { name: 'Добавить середину' });
    await middleButton.click();

    await expect(sketchPointNames(page)).toHaveCount(3);
    const c = await dotAt(page, 'C');
    expect(c.x).toBeCloseTo((a.x + b.x) / 2, 0);
    expect(c.y).toBeCloseTo((a.y + b.y) / 2, 0);

    // Второй раз предлагать нечего — кнопка гаснет, а не отказывает нажатием.
    await expect(middleButton).toBeDisabled();
  });

  test('пометка угла собирается тремя щелчками и открывается в свойствах', async ({ page }) => {
    const sketch = page.getByTestId('sketch');
    const box = await sketch.boundingBox();
    if (!box) throw new Error('Набросок не отрисован');

    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.7);
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.7);
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.4);
    const a = await dotAt(page, 'A');
    const b = await dotAt(page, 'B');
    const c = await dotAt(page, 'C');

    await page.locator('.toolrail').getByRole('button', { name: 'Пометка угла' }).click();
    await page.mouse.click(b.x, b.y);
    // После первого щелчка вершина отмечена, а пометки ещё нет — подсказка называет следующий шаг.
    await expect(page.getByTestId('sketch-angle-pick')).toHaveCount(1);
    await expect(page.getByTestId('sketch-angle')).toHaveCount(0);
    await page.mouse.click(a.x, a.y);
    await expect(page.getByTestId('sketch-angle')).toHaveCount(0);
    await page.mouse.click(c.x, c.y);
    await expect(page.getByTestId('sketch-angle')).toHaveCount(1);
    await expect(page.getByTestId('sketch-angle-pick')).toHaveCount(0);

    // Щелчок по самой дуге открывает её свойства — не по всему углу, а по нарисованному штриху.
    await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
    const arc = await page.locator('[data-testid="sketch-angle"] path').first().boundingBox();
    if (!arc) throw new Error('Дуга не отрисована');
    await page.mouse.click(arc.x + arc.width * 0.293, arc.y + arc.height * 0.293);
    await expect(page.locator('[data-sketch-route="angle"]')).toBeVisible();
    await page.getByLabel('Подпись пометки угла').fill('очень длинная подпись угла');
    const angleLabel = page.getByTestId('sketch-angle-label');
    await expect(angleLabel).toHaveText('очень длинная подпись угла');
    const labelBox = await angleLabel.boundingBox();
    if (!labelBox) throw new Error('Подпись угла не отрисована');
    await page.locator('[data-sketch-route="angle"]').getByRole('button', { name: 'К обзору' }).click();
    await page.mouse.click(labelBox.x + labelBox.width - 2, labelBox.y + labelBox.height / 2);
    await expect(page.locator('[data-sketch-route="angle"]')).toBeVisible();
  });
});
/**
 * Отдаление имеет предел, и предел этот виден.
 *
 * Кадр наброска раньше не был ограничен ничем: колесо уводило лист на два порядка, точки
 * и подписи (они живут в координатах чертежа, в отличие от штрихов линий) превращались в
 * крошки, попадание щелчком накрывало полчертежа, а понять по экрану, как далеко ты уехал,
 * было нельзя — бесконечная одинаковая клетка выглядит одинаково на любом масштабе.
 * Здесь проверяется то, чего не видно в модульном тесте: что предел один и тот же, каким бы
 * способом до него ни доходили, что на нём точка остаётся точкой, и что он едет за чертежом.
 */
test('лист перестаёт отдаляться, пока чертёж ещё виден, и предел растёт вместе с чертежом', async ({ page }) => {
  await openEmptySketch(page);
  const sketch = page.getByTestId('sketch');
  const box = await sketch.boundingBox();
  if (!box) throw new Error('Набросок не отрисован');
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await page.mouse.click(centre.x, centre.y);
  await expect(sketchPointNames(page)).toHaveCount(1);

  // Кнопка «−» упирается в предел и гаснет: другого признака остановки на странице нет.
  const zoomOut = page.getByRole('button', { name: 'Отдалить набросок' });
  for (let press = 0; press < 12 && !(await zoomOut.isDisabled()); press += 1) await zoomOut.click();
  await expect(zoomOut).toBeDisabled();
  const stopped = await viewBoxOf(sketch);

  // На пределе точка — всё ещё точка, в которую можно целиться, а не крошка.
  const dot = await page.locator('.sketch-dot').first().boundingBox();
  if (!dot) throw new Error('Точка пропала на пределе отдаления');
  expect(dot.width).toBeGreaterThan(6);

  // Колесо — отдельная дорога к тому же пределу. Сначала убеждаемся, что оно вообще двигает
  // лист, иначе следующая проверка прошла бы и на неработающем колесе.
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.wheel(0, -120);
  await nextFrames(page);
  expect((await viewBoxOf(sketch))[2]).toBeLessThan(stopped[2]);
  for (let notch = 0; notch < 10; notch += 1) await page.mouse.wheel(0, 120);
  await nextFrames(page);
  expect((await viewBoxOf(sketch))[2]).toBeCloseTo(stopped[2], 3);

  // Предел считается от чертежа: вторая точка далеко от первой раздвигает и его, и «−» снова жива.
  await page.mouse.click(box.x + box.width * 0.9, centre.y);
  await expect(sketchPointNames(page)).toHaveCount(2);
  await expect(zoomOut).toBeEnabled();
  await zoomOut.click();
  expect((await viewBoxOf(sketch))[2]).toBeGreaterThan(stopped[2]);
});

/**
 * Приближение упирается в ступень, на которой сетка перестаёт дробиться вместе с чертежом:
 * мельче `MIN_GRID_STEP` лесенка шагов не идёт, и приближать дальше нечего.
 */
test('приближение останавливается на самом мелком шаге сетки', async ({ page }) => {
  await openEmptySketch(page);
  const zoomIn = page.getByRole('button', { name: 'Приблизить набросок' });
  for (let press = 0; press < 30 && !(await zoomIn.isDisabled()); press += 1) await zoomIn.click();
  await expect(zoomIn).toBeDisabled();
  await expect(page.getByTestId('sketch-grid')).toHaveAttribute('data-step', String(MIN_GRID_STEP));
});
