import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  addPointByCoords,
  canvas,
  chooseCameraView,
  clickScene,
  dragScene,
  faceSpot,
  nextFrames,
  openFigureEditor,
  openObjectCatalog,
  pointCentres,
  pointDefs,
  pointLabelAnchors,
  readDraft,
  setParallelProjection,
  steadyReading,
  waitForScene,
  waitForStoredWork,
} from './helpers';

/**
 * The drawing convention of the 3D scene: perspective, or the parallel projection the
 * textbook uses.
 *
 * What makes a projection parallel is not a look but a property, so it is swept over the
 * camera continuum rather than checked at one view: on the default cube (edge 4, A at the
 * origin, AB ∥ Ox, AD ∥ Oy, AA₁ ∥ Oz) the four edges of each of the three classes must be
 * the same vector on the screen in every standard view and after orbit drags, the midpoint
 * of a segment must be drawn at the midpoint of its ends, and from above A and A₁ must
 * coincide. The same measurements on the perspective drawing are the control: they must
 * fail, or the test would pass on a scene that never changed.
 */

type Anchors = Record<string, { x: number; y: number }>;

/** The three classes of parallel cube edges, four edges each, as pairs of vertex names. */
const EDGE_CLASSES: readonly (readonly [string, string][])[] = [
  [['A', 'B'], ['D', 'C'], ['A1', 'B1'], ['D1', 'C1']],
  [['A', 'D'], ['B', 'C'], ['A1', 'D1'], ['B1', 'C1']],
  [['A', 'A1'], ['B', 'B1'], ['C', 'C1'], ['D', 'D1']],
];

async function anchors(page: Page): Promise<Anchors> {
  const read = await pointLabelAnchors(page);
  return Object.fromEntries(read.map((anchor) => [anchor.id, { x: anchor.x, y: anchor.y }]));
}

/** Anchors once the scene has stopped moving: a flight or an inertia tail may still run. */
function settledAnchors(page: Page): Promise<Anchors> {
  return steadyReading(page, () => anchors(page), 'the vertex anchors settled');
}

/** How far apart the four screen vectors of one edge class are, at most, in pixels. */
function classSpread(at: Anchors, edges: readonly [string, string][]): number {
  const vectors = edges.map(([from, to]) => [at[to].x - at[from].x, at[to].y - at[from].y]);
  let spread = 0;
  for (const one of vectors) {
    for (const other of vectors) spread = Math.max(spread, Math.hypot(one[0] - other[0], one[1] - other[1]));
  }
  return spread;
}

function worstSpread(at: Anchors): number {
  return Math.max(...EDGE_CLASSES.map((edges) => classSpread(at, edges)));
}

/** Every vertex anchor inside the canvas, read against the canvas as it is now. */
async function expectFitted(page: Page, where: string): Promise<void> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not visible');
  const at = await settledAnchors(page);
  for (const name of ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']) {
    const { x, y } = at[name];
    expect(x, `${where}: ${name} is inside on x`).toBeGreaterThan(0);
    expect(x, `${where}: ${name} is inside on x`).toBeLessThan(box.width);
    expect(y, `${where}: ${name} is inside on y`).toBeGreaterThan(0);
    expect(y, `${where}: ${name} is inside on y`).toBeLessThan(box.height);
  }
}

const ORBITS: readonly [[number, number], [number, number]][] = [
  [[0.1, 0.9], [0.2, 0.8]],
  [[0.9, 0.9], [0.55, 0.7]],
  [[0.1, 0.15], [0.35, 0.3]],
];

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('a new board is drawn in perspective, where parallel edges converge', async ({ page }) => {
  const toggle = page.locator('.center-status').getByRole('button', { name: 'Оформление' });
  await toggle.click();
  await expect(page.locator('.popover__panel').locator('label.switch').filter({ hasText: 'Параллельная проекция' })
    .locator('input')).not.toBeChecked();
  await page.keyboard.press('Escape');
  // The control: it proves the measurement below has teeth.
  expect(worstSpread(await settledAnchors(page))).toBeGreaterThan(1);
});

test('parallel edges stay parallel and midpoints stay midpoints over every view and orbit', async ({ page }) => {
  // The points P, Q and the vertex C₁ lie on one ray from the centre of the cube, so a label's own outward
  // shift (it is anchored off its point, away from the centre) is one and the same world
  // vector for all three, and the anchors are an affine image of the
  // points: the midpoint of P and C₁ is Q = (3.5; 3.5; 3.5) in the drawing too.
  await addPointByCoords(page, '3', '3', '3');
  await addPointByCoords(page, '3.5', '3.5', '3.5');
  await setParallelProjection(page, true);
  const [p, q] = Object.keys(await anchors(page)).filter((id) => !/^[A-D]1?$/.test(id));

  const check = async (where: string): Promise<Anchors> => {
    const at = await settledAnchors(page);
    for (const edges of EDGE_CLASSES) {
      expect(classSpread(at, edges), `${where}: edges ${edges[0].join('')}…`).toBeLessThanOrEqual(1);
    }
    const midpoint = { x: (at[p].x + at.C1.x) / 2, y: (at[p].y + at.C1.y) / 2 };
    expect(Math.hypot(at[q].x - midpoint.x, at[q].y - midpoint.y), `${where}: the midpoint of ${p}C₁`).toBeLessThanOrEqual(1);
    return at;
  };

  for (const view of ['изометрия', 'сверху', 'снизу', 'спереди', 'сбоку']) {
    await chooseCameraView(page, view);
    const at = await check(view);
    if (view === 'сверху') {
      expect(Math.hypot(at.A.x - at.A1.x, at.A.y - at.A1.y), 'from above A and A₁ coincide').toBeLessThanOrEqual(1);
    }
  }
  await chooseCameraView(page, 'изометрия');
  for (const [index, [from, to]] of ORBITS.entries()) {
    await dragScene(page, from, to);
    await check(`after orbit ${index + 1}`);
  }

  // The control: the same continuum in perspective breaks the property somewhere.
  await setParallelProjection(page, false);
  expect(worstSpread(await settledAnchors(page))).toBeGreaterThan(1);
});

test('a fitted figure stays fitted through fit, a flat drawing beside it and both switch directions', async ({ page }) => {
  await setParallelProjection(page, true);
  await expectFitted(page, 'parallel, opening view');

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 600);
  await nextFrames(page, 4);
  await chooseCameraView(page, 'вписать');
  await expectFitted(page, 'parallel, after «вписать»');

  // The net opens beside the figure — side by side or stacked, depending on the room — so
  // the canvas gives up some of its area either way.
  const area = box.width * box.height;
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect.poll(async () => {
    const now = await canvas(page).boundingBox();
    return now ? now.width * now.height : area;
  }, { message: 'the figure gives room to the net' }).toBeLessThan(area * 0.9);
  await expectFitted(page, 'parallel, beside the net');

  await setParallelProjection(page, false);
  await expectFitted(page, 'perspective, beside the net');
  await setParallelProjection(page, true);
  await expectFitted(page, 'parallel again, beside the net');
});

test('parallel projection picks vertices, faces, points and round solids as perspective does', async ({ page }) => {
  await openObjectCatalog(page);
  await setParallelProjection(page, true);

  // A face: the preview promises a point on it, and a press places one.
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  const spot = await faceSpot(page);
  await clickScene(page, spot);
  await expect(pointDefs(page)).toHaveCount(1);

  // A point dragged along its face stays on it.
  const before = await pointDefs(page).first().textContent();
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const [moving] = await pointCentres(page, ['M']);
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  await dragScene(page, moving, [moving[0] + 0.06, moving[1] - 0.05]);
  expect(await pointDefs(page).first().textContent()).not.toBe(before);
  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();

  // A vertex: a press names it.
  const [b1] = await pointCentres(page, ['B1']);
  await clickScene(page, b1);
  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'point');
  await expect(inspector.locator('.context-panel__head')).toContainText('B₁');
  await page.keyboard.press('Escape');

  // The menu of a face carries the face's name.
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not visible');
  await page.mouse.click(box.x + box.width * spot[0], box.y + box.height * spot[1], { button: 'right' });
  await expect(page.getByRole('menu', { name: 'Действия с объектом' }).locator('.scene-context-menu__title'))
    .toHaveText(/^Грань /);
  await page.keyboard.press('Escape');
});

test('a round solid is picked by its silhouette in parallel projection', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await setParallelProjection(page, true);
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not visible');
  let outline: [number, number] | null = null;
  for (let fx = 0.3; fx < 0.9 && !outline; fx += 0.01) {
    await page.mouse.move(box.x + box.width * fx, box.y + box.height * 0.5);
    await nextFrames(page, 2);
    if (await canvas(page).getAttribute('data-hovered-body-surface')) outline = [fx, 0.5];
  }
  if (!outline) throw new Error('The silhouette of the cylinder was not found');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбрать' }).click();
  await clickScene(page, outline);
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'body');
});

test('a section is picked by its fill in parallel projection', async ({ page }) => {
  await setParallelProjection(page, true);
  await page.locator('.column--left').getByRole('button', { name: '+ Добавить', exact: true }).click();
  await page.locator('.add-object-panel').getByRole('button', { name: 'Сечение', exact: true }).click();
  await page.getByLabel('1-я точка секущей плоскости').selectOption('A');
  await page.getByLabel('2-я точка секущей плоскости').selectOption('B');
  await page.getByLabel('3-я точка секущей плоскости').selectOption('C1');
  await page.getByRole('button', { name: 'Построить сечение' }).click();
  await openObjectCatalog(page);
  await page.keyboard.press('Escape');
  await nextFrames(page);

  const [a, b, c1, d1] = await pointCentres(page, ['A', 'B', 'C1', 'D1']);
  const middle: [number, number] = [(a[0] + b[0] + c1[0] + d1[0]) / 4, (a[1] + b[1] + c1[1] + d1[1]) / 4];
  await clickScene(page, middle);
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'section');
});

test('folding and unfolding the figure leaves the parallel drawing where it was', async ({ page }) => {
  await openObjectCatalog(page);
  await setParallelProjection(page, true);
  const before = await settledAnchors(page);

  await page.getByRole('button', { name: 'Разложить' }).click();
  await expect(page.getByRole('button', { name: 'Сложить' })).toBeVisible();
  await page.getByRole('button', { name: 'Сложить' }).click();
  await expect(page.getByRole('button', { name: 'Разложить' })).toBeVisible();
  await expect(page.getByLabel('Степень раскрытия фигуры')).toHaveValue('0');

  const after = await settledAnchors(page);
  for (const name of Object.keys(before)) {
    expect(Math.hypot(after[name].x - before[name].x, after[name].y - before[name].y), `${name} is back`).toBeLessThanOrEqual(1);
  }
});

test('the projection is saved with the lesson, survives a reload and is offered in presentation', async ({ page }) => {
  await setParallelProjection(page, true);
  await waitForStoredWork(page);
  expect(await readDraft(page)).toContain('"projection":"parallel"');

  await page.reload();
  await waitForScene(page);
  const toggle = await (async () => {
    await page.locator('.center-status').getByRole('button', { name: 'Оформление' }).click();
    return page.locator('.popover__panel').locator('label.switch').filter({ hasText: 'Параллельная проекция' });
  })();
  await expect(toggle.locator('input')).toBeChecked();
  await page.keyboard.press('Escape');
  await nextFrames(page, 3);
  expect(worstSpread(await settledAnchors(page))).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: 'Режим показа' }).click();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  await nextFrames(page, 3);
  await setParallelProjection(page, false);
  expect(worstSpread(await settledAnchors(page))).toBeGreaterThan(1);
});
