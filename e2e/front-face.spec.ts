import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  canvas,
  nextFrames,
  openObjectCatalog,
  pointLabelAnchors,
  setParallelProjection,
  steadyReading,
  waitForScene,
} from './helpers';

/**
 * «Сделать эту грань передней»: the camera flies to the way a textbook draws a solid with
 * the chosen face in front — the standard rectangular dimetry with that face as the frontal
 * plane. On the cube of edge 4 (A at the origin) the face ABB₁A₁ then reads: AA₁ vertical
 * with A₁ above A, AB a little below the horizontal (7.2°), AD receding up and to the right
 * (41.4°) at half the length of AB, and |AA₁| = |AB|.
 *
 * The drawing is measured on the label anchors. Each label stands off its point along the
 * line from the centre of the figure, which for the corners of a cube stretches every edge
 * by the same amount — so angles and ratios of edges read true.
 *
 * The board project runs the first test again with a finger only: the action must not need
 * a keyboard or a hover.
 */

type Anchors = Record<string, { x: number; y: number }>;
type Point = { x: number; y: number };

const FACES = {
  top: ['A1', 'B1', 'C1', 'D1'],
  bottom: ['A', 'B', 'C', 'D'],
  front: ['A', 'B', 'B1', 'A1'],
  right: ['B', 'C', 'C1', 'B1'],
  back: ['C', 'D', 'D1', 'C1'],
  left: ['D', 'A', 'A1', 'D1'],
} as const;

async function settledAnchors(page: Page): Promise<Anchors> {
  const read = async (): Promise<Anchors> =>
    Object.fromEntries((await pointLabelAnchors(page)).map((anchor) => [anchor.id, { x: anchor.x, y: anchor.y }]));
  return steadyReading(page, read, 'the vertex anchors settled');
}

const vector = (at: Anchors, from: string, to: string): Point => ({ x: at[to].x - at[from].x, y: at[to].y - at[from].y });
const size = (v: Point): number => Math.hypot(v.x, v.y);
/** Degrees below the horizontal of a vector read left to right (the screen's y grows down). */
const below = (v: Point): number => (Math.atan2(v.y, v.x) * 180) / Math.PI;
/** Degrees above the horizontal of a vector that rises to the right. */
const above = (v: Point): number => (Math.atan2(-v.y, v.x) * 180) / Math.PI;

function area(at: Anchors, names: readonly string[]): number {
  let twice = 0;
  for (let i = 0; i < names.length; i += 1) {
    const one = at[names[i]];
    const two = at[names[(i + 1) % names.length]];
    twice += one.x * two.y - two.x * one.y;
  }
  return Math.abs(twice) / 2;
}

/** The face that covers the most of the screen. */
function largestFace(at: Anchors): string {
  const areas = Object.entries(FACES).map(([name, corners]) => [name, area(at, corners)] as const);
  return areas.sort((one, other) => other[1] - one[1])[0][0];
}

/** The four vertices' labels of a face, in any order and any traversal: «ABB₁A₁» is «AA₁B₁B». */
async function faceRow(page: Page, corners: readonly string[]): Promise<Locator> {
  const wanted = corners.map((name) => name.replace('1', '₁')).sort().join(',');
  const group = page.locator('[data-catalog-group="faces"]');
  const toggle = group.locator('.catalog-group__toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  const rows = group.locator('.object-row');
  const titles = await rows.locator('strong').allTextContents();
  const index = titles.findIndex((title) => (title.match(/[A-Z]₁?/g) ?? []).sort().join(',') === wanted);
  if (index < 0) throw new Error(`No face ${wanted} in the catalogue: ${titles.join(', ')}`);
  return rows.nth(index);
}

async function press(target: Locator, touch: boolean): Promise<void> {
  if (touch) await target.tap();
  else await target.click();
}

async function selectFace(page: Page, corners: readonly string[], touch: boolean): Promise<void> {
  await openObjectCatalog(page);
  await press(await faceRow(page, corners), touch);
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'face');
}

const TURN = 'Сделать эту грань передней';

/** The action in the inspector, pressed, and the flight it starts waited out. */
async function turnFromInspector(page: Page, touch: boolean): Promise<Anchors> {
  await press(page.locator('.column--left .object-inspector').getByRole('button', { name: TURN, exact: true }), touch);
  return settledAnchors(page);
}

/**
 * The textbook drawing of a face standing in front, read from the anchors: `across` runs
 * along the front (to the right), `up` is vertical, `depth` recedes.
 */
function expectTextbook(at: Anchors, corner: string, across: string, depth: string, up: string, where: string): void {
  const front = vector(at, corner, across);
  const receding = vector(at, corner, depth);
  const vertical = vector(at, corner, up);
  expect(Math.abs(vertical.x), `${where}: the vertical edge is vertical`).toBeLessThanOrEqual(1);
  expect(vertical.y, `${where}: and points up`).toBeLessThan(0);
  expect(below(front), `${where}: the front edge slopes down to the right by 7.2 degrees`).toBeGreaterThan(7.2 - 1.5);
  expect(below(front), where).toBeLessThan(7.2 + 1.5);
  expect(above(receding), `${where}: the receding edge rises to the right by 41.4 degrees`).toBeGreaterThan(41.4 - 2);
  expect(above(receding), where).toBeLessThan(41.4 + 2);
  expect(Math.abs(size(receding) / size(front) - 0.5), `${where}: the receding edge is half as long`).toBeLessThanOrEqual(0.03);
  expect(Math.abs(size(vertical) / size(front) - 1), `${where}: the vertical edge is as long as the front one`).toBeLessThanOrEqual(0.03);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('a lateral face is turned to the textbook view from the inspector', async ({ page }, testInfo) => {
  const touch = testInfo.project.name === 'board';
  await setParallelProjection(page, true);

  await selectFace(page, FACES.front, touch);
  expectTextbook(await turnFromInspector(page, touch), 'A', 'B', 'D', 'A1', 'ABB₁A₁');

  // The same for a face on the other side of the cube, with its own edges: BC in front,
  // BB₁ up, BA receding.
  await selectFace(page, FACES.right, touch);
  expectTextbook(await turnFromInspector(page, touch), 'B', 'C', 'A', 'B1', 'BCC₁B₁');
});

test('a base turned from the context menu keeps the teacher\'s side', async ({ page }) => {
  await setParallelProjection(page, true);
  const before = await settledAnchors(page);
  // The nearest corner of the opening view: the one the camera stands over.
  const nearest = 'B1';
  expect(before[nearest], 'the opening view stands over B₁').toBeDefined();

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not visible');
  // The middle of the top face as the scene draws it, from its own corners.
  const middle = FACES.top.reduce((sum, name) => ({ x: sum.x + before[name].x / 4, y: sum.y + before[name].y / 4 }), { x: 0, y: 0 });
  await page.mouse.click(box.x + middle.x, box.y + middle.y, { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Грань /);
  await menu.getByRole('menuitem', { name: TURN }).click();

  const after = await settledAnchors(page);
  expect(largestFace(after), 'the top face is the largest one').toBe('top');
  expect(after[nearest].y, 'the corner nearest the viewer stays in the lower half').toBeGreaterThan(box.height / 2);
});

test('in perspective the turned face is the largest one on the screen', async ({ page }) => {
  await selectFace(page, FACES.front, false);
  const after = await turnFromInspector(page, false);
  expect(largestFace(after)).toBe('front');
});

test('the read-only inspector of a presentation turns the view too', async ({ page }) => {
  await page.getByRole('button', { name: 'Режим показа' }).click();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  await nextFrames(page, 3);

  await openObjectCatalog(page);
  await (await faceRow(page, FACES.front)).click();
  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-read-only', 'true');
  // Nothing else that acts is on offer: the turn edits no lesson.
  await expect(inspector.getByRole('button', { name: TURN, exact: true })).toHaveCount(1);
  await expect(inspector.getByRole('button', { name: 'Смотреть на эту грань' })).toHaveCount(0);

  await inspector.getByRole('button', { name: TURN, exact: true }).click();
  expect(largestFace(await settledAnchors(page))).toBe('front');
});
