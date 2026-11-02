import {
  chooseDrawingTool,
  clickScene,
  closeDisplayMenu,
  displaySwitch,
  flatSwitch,
  faceSpot,
  findPointSpot,
  nextFrames,
  openCircleForm,
  openObjectCatalog,
  pointCentres,
  pointDefs,
  sceneSwitch,
  svgTouchCancel,
  svgTouchDrag,
  svgTouchJitterAtPolygon,
  viewBoxOf,
  waitForScene,
  SHOWN_NAME_PATTERN,
} from './helpers';
import { expect, test } from './fixtures';

/**
 * The net. Checks what the module does not see: that the drawing reached the screen,
 * that a click on it places the same point as a click on the figure, and that both
 * drawings show one and the same piece of work.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
});

/** An interior point of a face — the mean of its vertices. For a slanted convex polygon
 * the bbox centre may lie on the boundary. */
async function faceCenter(page: import('@playwright/test').Page, index: number): Promise<[number, number]> {
  return page
    .getByTestId('net-face')
    .nth(index)
    .evaluate((element) => {
      const face = element as SVGPolygonElement;
      const matrix = face.getScreenCTM();
      if (!matrix || face.points.numberOfItems === 0) throw new Error('The net face is not drawn');
      let x = 0;
      let y = 0;
      for (let point = 0; point < face.points.numberOfItems; point += 1) {
        x += face.points.getItem(point).x;
        y += face.points.getItem(point).y;
      }
      const screen = new DOMPoint(x / face.points.numberOfItems, y / face.points.numberOfItems).matrixTransform(matrix);
      return [screen.x, screen.y] as [number, number];
    });
}

test("a cube's net has six faces with labelled lengths", async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net')).toBeVisible();
  await expect(page.getByTestId('net-face')).toHaveCount(6);

  // A cube with side 4: all edges are labelled with fours.
  // allInnerTexts on SVG elements returns undefined — read textContent.
  const lengths = await page.getByTestId('net-length').allTextContents();
  expect(lengths.length).toBeGreaterThan(0);
  expect(new Set(lengths)).toEqual(new Set(['4']));

  // The topology of a cube's net is unambiguous: six faces give a tree of five
  // folds, and of the 24 sides ten glue pairwise into these folds — the other
  // fourteen become the cut line.
  await expect(page.locator('.net-fold')).toHaveCount(5);
  await expect(page.locator('.net-cut')).toHaveCount(14);
});

test('a click on the net places a point on a face, like a click on the figure', async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  const [x, y] = await faceCenter(page, 0);
  await page.mouse.click(x, y);

  await expect(pointDefs(page)).toHaveCount(1);
  // A face midpoint is recognised separately and is called by its own name — the same binding
  // as in 3D: the net does not introduce its own mathematics.
  await expect(pointDefs(page).first()).toHaveText(new RegExp(`^центр грани ${SHOWN_NAME_PATTERN}$`));
});

test('a point from the net is visible on the figure, and vice versa', async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  // Place it on the net. There are more labels in the scene than points: there are also the axes and the origin,
  // so we count the increase, not the total.
  const labels = page.locator('.viewport-labels .scene-label');
  const labelsBefore = await labels.count();
  const [x, y] = await faceCenter(page, 1);
  await page.mouse.click(x, y);
  await expect(pointDefs(page)).toHaveCount(1);
  // The point appeared in the 3D scene too: the label is drawn by the scene, not by the net.
  await expect(labels).toHaveCount(labelsBefore + 1);

  // Place it in the scene — the net picks it up.
  const before = await page.getByTestId('net-name').count();
  const [a, b, a1] = await pointCentres(page, ['A', 'B', 'A1']);
  // A positive weighted combination lies strictly inside the projected triangular half
  // of face ABB₁A₁, away from the existing face centre and every edge.
  const interior: [number, number] = [a[0] * 0.5 + b[0] * 0.2 + a1[0] * 0.3, a[1] * 0.5 + b[1] * 0.2 + a1[1] * 0.3];
  await chooseDrawingTool(page, 'Поставить точку');
  await clickScene(page, interior);
  await expect(pointDefs(page)).toHaveCount(2);
  expect(await page.getByTestId('net-name').count()).toBeGreaterThan(before);
});

test('the cursor shows what will appear on click', { tag: '@mouse' }, async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-preview')).toHaveCount(0);

  const [x, y] = await faceCenter(page, 0);
  await page.mouse.move(x, y);
  // The same function as the click — the highlight cannot diverge from the action.
  await expect(page.getByTestId('net-preview')).toHaveCount(1);
  await expect(page.getByTestId('net-preview')).toContainText(/центр/);
});

test.describe('finger gesture', () => {
  test.use({ hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await chooseDrawingTool(page, 'Поставить точку');
    await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
    await expect(page.getByTestId('net')).toBeVisible();
  });

  test('finger jitter does not cancel point placement', async ({ page }) => {
    await svgTouchJitterAtPolygon(page.getByTestId('net-face').nth(0), 6, 5);
    await expect(pointDefs(page)).toHaveCount(1);

    // The upper bound of ordinary jitter is about 12 px along the diagonal.
    await svgTouchJitterAtPolygon(page.getByTestId('net-face').nth(1), 9, 8);
    await expect(pointDefs(page)).toHaveCount(2);
  });

  test('a deliberate drag pans and does not place a point', async ({ page }) => {
    const net = page.getByTestId('net');
    const before = await viewBoxOf(net);
    const [x, y] = await faceCenter(page, 0);
    await svgTouchDrag(net, { x, y }, 60, 0);

    await expect(pointDefs(page)).toHaveCount(0);
    const after = await viewBoxOf(net);
    expect(after[0]).not.toBeCloseTo(before[0], 6);
  });

  test('panning starts from zero and does not jump by the threshold amount', async ({ page }) => {
    const net = page.getByTestId('net');
    const box = await net.boundingBox();
    const before = await viewBoxOf(net);
    if (!box) throw new Error('The net is not drawn');

    const [x, y] = await faceCenter(page, 0);
    // The touch threshold is 14 px; we cross it by exactly a pixel.
    await svgTouchDrag(net, { x, y }, 15, 0);

    const after = await viewBoxOf(net);
    // The frame shift in drawing units, converted back to screen pixels.
    const shiftPx = (Math.abs(after[0] - before[0]) / before[2]) * box.width;
    expect(shiftPx).toBeLessThan(2);
  });

  test('an interrupted touch does not leave a gesture hanging', async ({ page }) => {
    const [x, y] = await faceCenter(page, 0);
    await svgTouchCancel(page.getByTestId('net'), { x, y }, 40, 0);

    // An unclosed gesture would turn the next tap into a pan, and the point would not appear.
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

test('the mouse places a point even after a small movement', { tag: '@mouse' }, async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  const [x, y] = await faceCenter(page, 0);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 3, y);
  await page.mouse.up();

  await expect(pointDefs(page)).toHaveCount(1);
});

test('the length toggle removes the labels', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-length').first()).toBeVisible();

  await flatSwitch(page, 'длины', '.net-panel').click();
  await expect(page.getByTestId('net-length')).toHaveCount(0);
});

test('a visible drawn surface segment gets one exact net label', async ({ page }) => {
  await chooseDrawingTool(page, 'Двигать точки');
  const a = await findPointSpot(page, 'A');
  const b1 = await findPointSpot(page, 'B1');
  await chooseDrawingTool(page, 'Строить отрезки');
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

test('hovering a list row highlights the face on the net as well', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.locator('.net-svg [data-hovered="true"]')).toHaveCount(0);

  const faces = page.locator('[data-catalog-group="faces"]');
  await faces.getByRole('button').first().click();
  await faces.locator('.object-row').first().hover();

  // The hover highlight is not a selection: there is still no selected object.
  await expect(page.locator('.net-face[data-hovered="true"]')).toHaveCount(1);
  await expect(page.locator('.net-svg [data-selected="true"]')).toHaveCount(0);

  await page.mouse.move(0, 0);
  await expect(page.locator('.net-svg [data-hovered="true"]')).toHaveCount(0);
});

/**
 * The net asks about visibility what the scene does: a hidden point does not appear on
 * the pattern either — one rule for all three drawings.
 */
test('a hidden point disappears from the net too', async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await clickScene(page, await faceSpot(page));
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(1);
  const name = ((await page.getByTestId('point-row').locator('strong').textContent()) ?? '').trim();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-name').filter({ hasText: new RegExp(`^${name}$`) })).toHaveCount(1);

  await openObjectCatalog(page);
  await page.getByTestId('visibility-toggle').first().click();
  await expect(page.getByTestId('net-name').filter({ hasText: new RegExp(`^${name}$`) })).toHaveCount(0);
  // The point has not gone anywhere meanwhile: it is in the catalogue, with a mark.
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
  await chooseDrawingTool(page, 'Строить отрезки');
  for (const degrees of [-30, 30]) {
    const at = await page.getByTestId('net-circle').evaluate((element, degrees) => {
      const circle = element as SVGCircleElement;
      const matrix = circle.getScreenCTM();
      if (!matrix) throw new Error('The circle has no screen transform');
      const angle = (degrees * Math.PI) / 180;
      const point = new DOMPoint(
        circle.cx.baseVal.value + circle.r.baseVal.value * Math.cos(angle),
        circle.cy.baseVal.value + circle.r.baseVal.value * Math.sin(angle),
      ).matrixTransform(matrix);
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
    const point = new DOMPoint(
      (line.x1.baseVal.value + line.x2.baseVal.value) / 2,
      (line.y1.baseVal.value + line.y2.baseVal.value) / 2,
    ).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  });
  const oldMarks = await page.getByTestId('net-point').count();
  await chooseDrawingTool(page, 'Поставить точку');
  await page.mouse.move(midpoint.x, midpoint.y);
  await expect(page.getByTestId('net-preview')).toHaveCount(1);
  await page.mouse.click(midpoint.x, midpoint.y);
  await nextFrames(page);
  await expect(pointDefs(page)).toHaveCount(4);
  await expect(pointDefs(page).last()).toContainText('середина');
  await expect(page.getByTestId('net-point')).toHaveCount(oldMarks + 1);
});
