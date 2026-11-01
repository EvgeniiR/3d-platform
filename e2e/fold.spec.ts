import {
  chooseDrawingTool,
  closeDrawingTools,
  drawingTools,
  SPOT,
  canvas,
  clickScene,
  chooseCameraView,
  nextFrames,
  openFigureEditor,
  openObjectCatalog,
  pointDefs,
  pointLabelAnchors,
  waitForScene,
} from './helpers';
import { expect, test } from './fixtures';
import { FOLD_VIEW_MIN_NORMAL_SHARE } from '../src/geometry/foldView';

/**
 * Folding a figure into a net. Checks what the module does not see: that the scene
 * survives to the end of the motion, that an unfolded figure does not pretend to be workable
 * and that one can return to work without guessing how.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
});

function slider(page: import('@playwright/test').Page) {
  return page.getByLabel('Степень раскрытия фигуры');
}

/**
 * The unfold slider appears over the drawing together with the display itself: it has no
 * permanent place under the scene any more. It is opened by a rail button.
 */
async function openFold(page: import('@playwright/test').Page): Promise<void> {
  await chooseDrawingTool(page, /^Разложить/);
  await expect(slider(page)).toBeVisible();
}

test('the button unfolds the figure and folds it back', async ({ page }) => {
  await expect(slider(page)).toBeHidden();

  await chooseDrawingTool(page, /^Разложить/);
  // The motion takes about a second and a half and ends with full unfolding.
  await expect((await drawingTools(page)).getByRole('button', { name: /^Сложить/ })).toBeVisible({ timeout: 5000 });
  await closeDrawingTools(page);
  await expect(slider(page)).toHaveValue('100');
  await expect(canvas(page)).toBeVisible();

  await chooseDrawingTool(page, /^Сложить/);
  await expect((await drawingTools(page)).getByRole('button', { name: /^Разложить/ })).toBeVisible({ timeout: 5000 });
  await closeDrawingTools(page);
  await expect(slider(page)).toHaveValue('0');
});

test('no points are placed on an unfolded figure', async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await openFold(page);
  await slider(page).fill('100');

  // A transformed copy is shown, not the model: there is nothing to click.
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(0);
});

test('any mode folds the figure back', async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await openFold(page);
  await slider(page).fill('100');
  await expect(slider(page)).toHaveValue('100');

  // A teacher at the board must not guess why it stopped working: took up a
  // tool — the figure folded itself, and the display closed together with it.
  await chooseDrawingTool(page, 'Выбор объектов');
  await expect(slider(page)).toBeHidden();

  await chooseDrawingTool(page, 'Поставить точку');
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('at mid-unfolding the faces hold on to each other', async ({ page }) => {
  await openFold(page);
  await slider(page).fill('50');

  // Vertex labels travel with the faces and are duplicated: in a cube a vertex lands
  // on the net three times, so there are noticeably more than eight labels. Wait for the label itself,
  // not for time: unfolding reaches the labels within a frame, and a frame can be slow.
  await expect
    .poll(async () => (await page.locator('.viewport-labels .scene-label__name').allTextContents()).filter((name) => name === 'A').length)
    .toBeGreaterThan(1);
  await expect(canvas(page)).toBeVisible();
});

test('the complete net is framed and folding restores the previous camera', async ({ page }) => {
  const viewport = page.locator('.viewport');
  // CSS2D transforms locate stable anchors attached to the vertices. Collision avoidance may keep a
  // different label offset after unfolding, independently of the restored camera.
  const anchors = () => pointLabelAnchors(page);
  await nextFrames(page);
  const original = await anchors();
  expect(original).toHaveLength(8);

  await openFold(page);
  await slider(page).fill('100');
  await expect(slider(page)).toHaveValue('100');

  const viewportBox = await viewport.boundingBox();
  if (!viewportBox) throw new Error('The viewport is not visible');
  const labels = page.locator('.viewport-labels .scene-label:visible');
  await expect.poll(() => labels.count()).toBeGreaterThan(8);
  const centres = await labels.evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }),
  );
  expect(
    centres.every(
      ({ x, y }) =>
        x >= viewportBox.x && x <= viewportBox.x + viewportBox.width && y >= viewportBox.y && y <= viewportBox.y + viewportBox.height,
    ),
  ).toBe(true);

  await slider(page).fill('0');
  await expect.poll(anchors).toEqual(original);
});

test('a cone unfolds through intermediate states into its existing net', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('cone');

  await expect((await drawingTools(page)).getByRole('button', { name: /^Разложить/ })).toBeVisible();
  await closeDrawingTools(page);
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
    await expect
      .poll(async () => {
        const current = await apex.boundingBox();
        if (!current) return Number.POSITIVE_INFINITY;
        return Math.max(Math.abs(current.x - initialApex.x), Math.abs(current.y - initialApex.y));
      })
      .toBeLessThan(1);
  }

  await slider(page).fill('99');
  await expect(slider(page)).toHaveValue('99');
  await nextFrames(page);
  const almostFinalApex = await apex.boundingBox();
  if (!almostFinalApex) throw new Error('The almost-final cone apex label is not visible');

  await slider(page).fill('100');
  await expect((await drawingTools(page)).getByRole('button', { name: /^Сложить/ })).toBeVisible();
  await closeDrawingTools(page);
  await expect(slider(page)).toHaveValue('100');
  await expect(canvas(page)).toHaveAttribute('data-fold-sheet-normal-share', /.+/);
  await nextFrames(page);
  await expect
    .poll(async () => {
      const current = await apex.boundingBox();
      if (!current) return Number.POSITIVE_INFINITY;
      return Math.max(Math.abs(current.x - almostFinalApex.x), Math.abs(current.y - almostFinalApex.y));
    })
    .toBeLessThan(1);
  await expect(movingNames.filter({ hasText: /^O$/ })).toHaveCount(1);
  await expect(movingNames.filter({ hasText: /^S$/ })).toHaveCount(1);
});

test('front and side views frame the final cone net above an edge-on angle', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('cone');

  for (const view of ['спереди', 'сбоку']) {
    await chooseCameraView(page, view);
    await chooseDrawingTool(page, /^Разложить/);
    await expect(slider(page)).toBeVisible();
    await slider(page).fill('100');
    await expect
      .poll(async () => Number(await canvas(page).getAttribute('data-fold-sheet-normal-share')))
      .toBeGreaterThanOrEqual(FOLD_VIEW_MIN_NORMAL_SHARE - 1e-6);

    await slider(page).fill('0');
    await expect(canvas(page)).not.toHaveAttribute('data-fold-sheet-normal-share', /.+/);
  }
});

test('replacing an unfolding cone with a sphere closes the fold lifecycle', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('cone');
  await openFold(page);
  await slider(page).fill('50');
  await expect(slider(page)).toHaveValue('50');

  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('sphere');
  await expect(slider(page)).toBeHidden();
  await expect((await drawingTools(page)).getByRole('button', { name: /^Разложить/ })).toHaveCount(0);
  await closeDrawingTools(page);
  await expect(canvas(page)).toBeVisible();
});
