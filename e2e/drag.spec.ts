import { expect, test } from './fixtures';
import {
  ON_FACE_SNAPPED,
  SPOT,
  addPointByCoords,
  canvas,
  clickScene,
  chooseCameraView,
  dragScene,
  findPointSpot,
  nextFrames,
  openObjectCatalog,
  openFigureEditor,
  pointDefs,
  vertexInputs,
  waitForScene,
} from './helpers';

/**
 * Dragging is checked only here: the raycast against the drag plane and the pointer
 * capture are invisible to unit tests. The arithmetic of turning a place into a definition
 * is covered by tests in src/model/drag.test.ts, so what is checked here are invariants —
 * that the point moved, stayed on the grid nodes and came back on undo.
 */

/** The values of the vertex table fields. */
function coordValues(page: import('@playwright/test').Page): Promise<string[]> {
  return vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page);
});

test('a point on a face can be dragged and stays a point on the face', async ({ page }) => {
  await openObjectCatalog(page);
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  const before = await pointDefs(page).first().textContent();

  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0] + 0.06, spot[1] - 0.08]);

  // The kind of the definition does not change — only the numbers, and those are still multiples of a quarter.
  await expect(pointDefs(page).first()).toHaveText(ON_FACE_SNAPPED);
  expect(await pointDefs(page).first().textContent()).not.toBe(before);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('Ctrl+Z returns the point to its former place in one press', async ({ page }) => {
  await openObjectCatalog(page);
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  const before = await pointDefs(page).first().textContent();

  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0] + 0.06, spot[1] - 0.08]);
  expect(await pointDefs(page).first().textContent()).not.toBe(before);

  await page.keyboard.press('Control+z');
  await expect(pointDefs(page).first()).toHaveText(before ?? '');
});

test('a vertex moves along grid nodes, and undo returns it', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const before = await coordValues(page);

  const spot = await findPointSpot(page, 'A');
  await dragScene(page, spot, [spot[0] + 0.09, spot[1] + 0.05]);

  const after = await coordValues(page);
  const changed = after.filter((value, index) => value !== before[index]);
  expect(changed.length).toBeGreaterThan(0);
  // The exact number depends on the projection, but being a multiple of a half does not.
  for (const value of changed) expect(value).toMatch(/^-?\d+(\/2)?$/);

  // Editing a vertex makes the figure diverge from the blank, and the panel warns about it.
  await expect(page.locator('.callout--warning').filter({ hasText: 'вручную' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вернуть заготовку' })).toBeVisible();

  // A diagonal move takes the vertex out of the planes of the lateral faces. Faces and edges
  // are computed from the vertices, so the figure stays whole: no error, no vanished
  // wireframe — triangles come out instead of a bent quadrilateral. The statement beside the
  // drawing does say that the edge length is no longer given by the template (D-061): that is its
  // own notice, not an error of the figure.
  await expect(page.locator('.column--left .callout--error')).toBeHidden();
  await expect(page.locator('.statement-editor')).toContainText('размер изменён вручную');
  await expect(page.locator('.center-status .status--error')).toBeHidden();

  await page.getByRole('button', { name: 'Отменить' }).click();
  expect(await coordValues(page)).toEqual(before);
});

/**
 * The way back stands where the trouble is told. Before, the only return button
 * lived in the left panel below the coordinate table, past the fold, and a teacher who broke the figure
 * with a mouse move never reached it.
 */
test('the strip under the scene names the reason and restores the figure with one button', async ({ page }) => {
  const before = await coordValues(page);
  await page.getByLabel('x вершины B', { exact: true }).fill('2+');

  const strip = page.locator('.center-status');
  await expect(strip.locator('.status--error')).toContainText('Координаты точки B');

  await strip.getByRole('button', { name: 'Вернуть как было' }).click();
  expect(await coordValues(page)).toEqual(before);
  await expect(strip.locator('.status--error')).toBeHidden();
});

test('moving along the height is switched on by a button, without a keyboard', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  await page.getByRole('button', { name: 'вверх и вниз' }).click();
  const before = await coordValues(page);

  const spot = await findPointSpot(page, 'A');
  await dragScene(page, spot, [spot[0], spot[1] - 0.12]);

  const after = await coordValues(page);
  const changed = after.map((value, index) => (value === before[index] ? -1 : index)).filter((index) => index >= 0);
  expect(changed.length).toBeGreaterThan(0);
  // A table row has four fields: name, x, y, z. Only the last one should change.
  for (const index of changed) expect(index % 4).toBe(3);
});

/**
 * Vertex coordinates as numbers. Non-numeric cells (a vertex name, an exact expression)
 * become null but keep their place: otherwise samples of different lengths cannot be compared.
 */
async function coordNumbers(page: import('@playwright/test').Page): Promise<(number | null)[]> {
  const values = await coordValues(page);
  return values.map((value) => (value !== '' && Number.isFinite(Number(value)) ? Number(value) : null));
}

function finite(values: (number | null)[]): number[] {
  return values.filter((value): value is number => value !== null);
}

test('a drag past the canvas edge does not cause an abrupt jump', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');

  const spot = await findPointSpot(page, 'A');
  await page.mouse.move(box.x + box.width * spot[0], box.y + box.height * spot[1]);
  await page.mouse.down();

  // Fifty equal steps to the right, the last ones far past the canvas edge. Every step
  // is the same on the screen, so in the world they must stay commensurable too.
  const samples: (number | null)[][] = [];
  for (let step = 1; step <= 50; step += 1) {
    await page.mouse.move(box.x + box.width * spot[0] + step * 12, box.y + box.height * spot[1]);
    if (step % 10 === 0) samples.push(await coordNumbers(page));
  }
  await page.mouse.up();
  await nextFrames(page, 3);

  // The cube takes four units. Even after going past the canvas, the point stays within reasonable limits.
  const final = finite(await coordNumbers(page));
  expect(Math.max(...final.map(Math.abs))).toBeLessThan(40);

  // No window of ten steps moves a coordinate by a jump.
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const current = samples[index];
    for (let coordinate = 0; coordinate < current.length; coordinate += 1) {
      const from = previous[coordinate];
      const to = current[coordinate];
      if (from === null || to === null) continue;
      expect(Math.abs(to - from)).toBeLessThan(12);
    }
  }

  // One press returns the whole movement at once.
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('button', { name: 'Отменить' })).toBeDisabled();
});

test('a grazing ray does not start a hidden gesture and explains the refusal', async ({ page }) => {
  // A point in the middle of the cube: the front view aims the ray at it almost parallel to
  // the move plane, and one pixel of jitter would mean tens of units there.
  await openObjectCatalog(page);
  await addPointByCoords(page, '2', '2', '2');
  await expect(pointDefs(page)).toHaveCount(1);
  const before = await pointDefs(page).first().textContent();

  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  await chooseCameraView(page, 'спереди');
  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0] + 0.15, spot[1]]);

  await expect(pointDefs(page).first()).toHaveText(before ?? '');
  await expect(page.getByTestId('drag-status')).toBeVisible();

  // The gesture left no hidden history step either: one undo removes the point itself.
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(pointDefs(page)).toHaveCount(0);
});

/*
 * The rule "do not move the camera during a gesture" is checked in a unit test —
 * src/scene/dragGuard.test.ts, refitDecision. A vertex label will not do for this:
 * it is offset from the scene centre, and the centre shifts together with the departing point,
 * that is, the label would move even with a completely still camera.
 */

test('Escape in the middle of a gesture returns the point to its place', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  const before = await coordValues(page);

  const spot = await findPointSpot(page, 'A');
  await page.mouse.move(box.x + box.width * spot[0], box.y + box.height * spot[1]);
  await page.mouse.down();
  for (let step = 1; step <= 6; step += 1) {
    await page.mouse.move(box.x + box.width * spot[0] + step * 10, box.y + box.height * spot[1] + step * 6);
  }
  // The move hands over the accumulated frame once per animation frame — that is what we wait for.
  await nextFrames(page, 3);
  expect(await coordValues(page)).not.toEqual(before);

  await page.keyboard.press('Escape');
  await page.mouse.up();
  await nextFrames(page, 3);

  expect(await coordValues(page)).toEqual(before);
  await expect(page.getByRole('button', { name: 'Отменить' })).toBeDisabled();
});

test('rotating the scene from an empty spot does not move points', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const before = await coordValues(page);

  // The canvas corner is surely empty: camera rotation begins there, not a drag.
  await dragScene(page, [0.06, 0.9], [0.3, 0.7]);

  expect(await coordValues(page)).toEqual(before);
  await expect(page.getByRole('button', { name: 'Отменить' })).toBeDisabled();
});
