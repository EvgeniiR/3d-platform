import {
  chooseDrawingTool,
  inspectorAction,
  addPointByCoords,
  canvas,
  clickScene,
  exitWalkthrough,
  displaySwitch,
  nextFrames,
  openFigureEditor,
  openObjectCatalog,
  pointCentres,
  openTaskFields,
  taskFieldToken,
  waitForScene,
  waitForStoredWork,
  openAppearance,
  openWalkthrough,
} from './helpers';
import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * A polyhedron on chosen points, from the first press to a reload — through the browser.
 *
 * The unit tests own what the points span, the refusals and the derived sides; what only a
 * browser can answer is whether a teacher can name the points on the drawing, whether the
 * request closes on “Done”, whether the sides are drawn and picked as the object, and
 * whether hiding takes them away as an active area.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const inspector = (page: Page): Locator => page.locator('.column--left .object-inspector');

/** The cube of edge 6 with a point at the centre of every face; returns the point names. */
async function cubeWithFaceCentres(page: Page): Promise<string[]> {
  await openFigureEditor(page);
  await page.getByRole('textbox', { name: 'Длина ребра', exact: true }).fill('6');
  // Points given by coordinates, at the centres of the six faces: the drawing hands a free
  // point to a pointer probe, while a constructed centre is not something it can be found by.
  for (const [x, y, z] of [
    ['3', '3', '0'],
    ['3', '3', '6'],
    ['3', '0', '3'],
    ['3', '6', '3'],
    ['0', '3', '3'],
    ['6', '3', '3'],
  ]) {
    await addPointByCoords(page, x, y, z);
  }
  await openObjectCatalog(page);
  const rows = page.locator('[data-testid="point-row"] strong');
  await expect(rows).toHaveCount(6);
  return rows.allInnerTexts();
}

/** The drawn sides come from the object: without “Fill surfaces” every corner is on view. */
async function wireframe(page: Page): Promise<void> {
  await (await displaySwitch(page, 'Заливка поверхностей')).click();
  await page.keyboard.press('Escape');
  await nextFrames(page);
}

async function canvasPicture(page: Page): Promise<Buffer> {
  return canvas(page).screenshot();
}

test('the polyhedron on the six face centres of a cube is named on the drawing and finished with “Done”', async ({ page }, testInfo) => {
  const centres = await cubeWithFaceCentres(page);
  await wireframe(page);
  const before = await canvasPicture(page);
  // Where each centre is drawn, found while no request is running (the tool rail is in hand).
  const spots = await pointCentres(page, centres.slice(1));

  // Choose one centre in the catalogue, start the construction from it, and name the rest.
  await page.locator('[data-testid="point-row"]').first().click();
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'point');
  await (await inspectorAction(page, 'Построить многогранник на точках…')).click();
  const bar = page.locator('.capture-bar');
  await expect(bar).toContainText('Многогранник на точках');
  await expect(bar).toContainText('1 точка (нужно не меньше 4)');
  // No “Done” until four points are named.
  await expect(bar.getByRole('button', { name: 'Готово' })).toHaveCount(0);

  for (const [index, spot] of spots.entries()) {
    await clickScene(page, spot);
    if (index === 2) {
      // Four points named: the request offers to finish and says how many there are.
      await expect(bar.getByRole('button', { name: 'Готово' })).toBeVisible();
      await expect(bar).toContainText('4 точки (нужно не меньше 4)');
    }
  }
  await expect(bar).toContainText('6 точек (нужно не меньше 4)');
  await bar.getByRole('button', { name: 'Готово' }).click();

  // The object is built, chosen, and named by the letters in the order they were named.
  await expect(bar).toHaveCount(0);
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'polyhedron');
  await expect(inspector(page).locator('.context-panel__head')).toContainText(/Правильный октаэдр /);
  await expect(inspector(page)).toContainText('вершин 6, граней 8');
  await nextFrames(page);
  const after = await canvasPicture(page);
  expect(after.equals(before), 'the sides of the polyhedron are drawn').toBe(false);

  // It stands in the catalogue among the constructions.
  await inspector(page)
    .getByRole('button', { name: /^К обзору$|^Назад/ })
    .first()
    .click();
  await openObjectCatalog(page);
  const row = page.locator('[data-testid="polyhedron-row"]');
  await expect(row).toHaveCount(1);
  await expect(row.locator('[data-testid="polyhedron-def"]')).toContainText('правильный октаэдр ');

  // It comes back after a reload.
  // The draft always has a `polyhedra` list, so its mere presence proves nothing: wait for the stored revision.
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(page.locator('[data-testid="polyhedron-row"]')).toHaveCount(1);
  // The drawing at the size of a teacher's laptop.
  await page.setViewportSize({ width: 1366, height: 768 });
  await nextFrames(page);
  await testInfo.attach('polyhedron-on-face-centres.png', { body: await page.screenshot(), contentType: 'image/png' });
});

test('hiding the polyhedron takes its sides away as a place to press', async ({ page }) => {
  const centres = await cubeWithFaceCentres(page);
  await wireframe(page);
  const spots = await pointCentres(page, centres.slice(1));
  await page.locator('[data-testid="point-row"]').first().click();
  await (await inspectorAction(page, 'Построить многогранник на точках…')).click();
  for (const spot of spots) await clickScene(page, spot);
  await page.locator('.capture-bar').getByRole('button', { name: 'Готово' }).click();
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'polyhedron');

  // The octahedron's side between the centres of the first two other faces: press on its middle.
  const [from, to] = spots;
  const middle: [number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  await clickScene(page, [0.02, 0.02]);
  await clickScene(page, middle);
  const pressed = await inspector(page).getAttribute('data-inspects');
  expect(pressed, 'a press on a side reaches the object').toBe('polyhedron');

  await openAppearance(inspector(page));
  await inspector(page).getByRole('button', { name: 'Скрыть многогранник' }).click();
  await clickScene(page, [0.02, 0.02]);
  await clickScene(page, middle);
  await expect(page.locator('.column--left [data-inspects="polyhedron"]'), 'a hidden object is no active area').toHaveCount(0);
});

test('points that span no body are refused with the reason, and the request stays open', async ({ page }) => {
  await chooseDrawingTool(page, 'Выбор объектов');
  // The four corners of the base lie in one plane: four points, and no body.
  const base = ['A', 'B', 'C', 'D'];
  const spots = await pointCentres(page, base);
  await clickScene(page, spots[0]);
  await (await inspectorAction(page, 'Построить многогранник на точках…')).click();
  for (const spot of spots.slice(1)) await clickScene(page, spot);
  const bar = page.locator('.capture-bar');
  await bar.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByText('Точки лежат в одной плоскости').first()).toBeVisible();
  // The choice is not thrown away for a slip: the request is still open.
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('4 точки (нужно не меньше 4)');
  const operands = page.locator('.construction-operation__objects li');
  await expect(operands).toHaveCount(4);
  await expect(operands).toContainText(base);
  await bar.getByRole('button', { name: 'Остановить выбор', exact: true }).click();
  await expect(bar).toHaveCount(0);
  await openObjectCatalog(page);
  await expect(page.locator('[data-testid="polyhedron-row"]')).toHaveCount(0);
});

/** The polyhedron on the six face centres, built the way a teacher builds it; leaves it selected. */
async function buildOctahedron(page: Page): Promise<string[]> {
  const centres = await cubeWithFaceCentres(page);
  await wireframe(page);
  const spots = await pointCentres(page, centres.slice(1));
  await page.locator('[data-testid="point-row"]').first().click();
  await (await inspectorAction(page, 'Построить многогранник на точках…')).click();
  for (const spot of spots) await clickScene(page, spot);
  await page.locator('.capture-bar').getByRole('button', { name: 'Готово' }).click();
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'polyhedron');
  return centres;
}

test('a press inside the filled polyhedron selects it, and the same press does not once the fill is off', async ({ page }) => {
  // `buildOctahedron` leaves "Fill surfaces" off: the polyhedron has no area then.
  const names = await buildOctahedron(page);
  const spots = await pointCentres(page, names);
  // The six centres are three opposite pairs; a face of the octahedron takes one of each pair.
  const candidates: [number, number][] = [];
  for (const a of [0, 1])
    for (const b of [2, 3])
      for (const c of [4, 5]) {
        const corners = [spots[a], spots[b], spots[c]];
        for (let turn = 0; turn < 3; turn += 1) {
          const weights = [0.6, 0.2, 0.2].map((_, index, all) => all[(index + turn) % 3]);
          candidates.push([
            corners.reduce((sum, corner, index) => sum + corner[0] * weights[index], 0),
            corners.reduce((sum, corner, index) => sum + corner[1] * weights[index], 0),
          ]);
        }
      }
  // The first spot where a press selects nothing at all: away from every line and from the faces' fill.
  let chosen: [number, number] | null = null;
  for (const spot of candidates) {
    await clickScene(page, [0.02, 0.02]);
    await clickScene(page, spot);
    if ((await page.locator('.column--left [data-inspects]').count()) === 0) {
      chosen = spot;
      break;
    }
  }
  expect(chosen, 'a spot inside the octahedron where the unfilled drawing has nothing to press').not.toBeNull();

  await (await displaySwitch(page, 'Заливка поверхностей')).click();
  await nextFrames(page);
  await clickScene(page, [0.02, 0.02]);
  await clickScene(page, chosen as [number, number]);
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'polyhedron-face');
  await (await inspectorAction(page, 'Свойства многогранника')).click();
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'polyhedron');
});

test('the sides of the polyhedron are edges of a body in the orthographic drawing, never constructions', async ({ page }) => {
  await buildOctahedron(page);
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const drawing = page.getByTestId('projection');
  await expect(drawing).toBeVisible();
  // Only the sides of the polyhedron could be drawn lines in this scene: they carry the ink of the
  // figure's edges, and none is a construction. A view onto a face shows a bare square for the cube.
  await expect(drawing.locator('.proj-drawn')).toHaveCount(0);
  expect(await drawing.locator('.proj-edge').count(), 'the inner sides are drawn beside the cube square').toBeGreaterThan(4);
});

test('the kind, then the volume of the polyhedron are asked from its inspector and answered', async ({ page }, testInfo) => {
  await buildOctahedron(page);

  // “Classify this polyhedron” fills the task by itself; the answer is a sentence.
  await inspector(page).getByRole('button', { name: 'Определить вид этого многогранника' }).click();
  await openTaskFields(page);
  await expect(page.getByLabel('Что найти')).toHaveValue('polyhedron-kind');
  await openTaskFields(page);
  await expect(taskFieldToken(page, 'Многогранник')).toContainText('многогранник ');
  await openWalkthrough(page);
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Многогранник \S+ — правильный октаэдр$/);
  await testInfo.attach('polyhedron-kind-answer.png', { body: await page.screenshot(), contentType: 'image/png' });

  // The question survives a reload, and so does the walkthrough with the answer shown, once the proof is checked again.
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(page.getByTestId('answer-words')).toHaveText(/^Многогранник \S+ — правильный октаэдр$/);
  await exitWalkthrough(page);
  await openTaskFields(page);
  await expect(page.getByLabel('Что найти')).toHaveValue('polyhedron-kind');

  // The volume: replacing a prepared task asks first, and then the answer is V = 36.
  await openObjectCatalog(page);
  // While the task asks the kind of this polyhedron, the list and the inspector do not say it.
  await expect(page.locator('[data-testid="polyhedron-row"] [data-testid="polyhedron-def"]')).toContainText('многогранник ');
  await page.locator('[data-testid="polyhedron-row"]').click();
  await expect(inspector(page).locator('.context-panel__head strong')).toContainText(/^Многогранник /);
  await inspector(page).getByRole('button', { name: 'Найти объём этого многогранника' }).click();
  await page.getByRole('button', { name: 'Заменить условие и данные' }).click();
  await openTaskFields(page);
  await expect(page.getByLabel('Что найти')).toHaveValue('solid-volume');
  // Once the question is another one, the kind is a plain property of the body and is named.
  await expect(inspector(page).locator('.context-panel__head')).toContainText(/Правильный октаэдр /);
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value annotation')).toHaveText(/^V = 36/);
});
