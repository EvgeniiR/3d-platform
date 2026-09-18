import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { canvas, findPointSpot, nextFrames, openFigureRoute, openObjectCatalog, steadyReading, waitForScene } from './helpers';

/**
 * What a press inside a drawn section names.
 *
 * The defect this spec exists for was invisible to every assertion in the directory: a
 * section was built, drawn over the face it crosses in a colour the whole class could see,
 * and not one press inside its outline ever reached it. Fills competed by depth, the cut
 * lies inside the body, and a near face was always in front of it — so the press went to
 * the face. The existing tests asked whether the object appears on the drawings, which it
 * did; nobody asked whether it could be picked up again.
 *
 * So the property is swept over the region it lives in rather than checked at the one
 * point somebody chose: a grid strictly inside the polygon and points along its sides,
 * against the fill switch, against the sides having been built or not, and — through the
 * `board` project — with a finger as well as a mouse. The invariant is not a hit count but
 * a sentence:
 *
 *   **inside a drawn section a press names the section, or something thinner that is
 *   drawn there; never the surface underneath, and never nothing at all.**
 *
 * An edge of the figure crossing the polygon is a thin target and rightly wins (D-073),
 * which is why the sweep does not demand every point. It does demand that most of them
 * reach the object, because a section nobody can point at is the defect all over again.
 */

/** The cube's section through A, B and C₁ — the quadrilateral ABC₁D₁. */
const CORNERS = ['A', 'B', 'C1', 'D1'] as const;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

async function buildSection(page: Page): Promise<void> {
  await openFigureRoute(page, 'add');
  await page.locator('.add-object-panel').getByRole('button', { name: 'Сечение', exact: true }).click();
  await page.getByLabel('1-я точка секущей плоскости').selectOption('A');
  await page.getByLabel('2-я точка секущей плоскости').selectOption('B');
  await page.getByLabel('3-я точка секущей плоскости').selectOption('C1');
  await page.getByRole('button', { name: 'Построить сечение' }).click();
  // The form keeps the column — a teacher building objects by name builds several in a
  // row — so the object is confirmed in the catalogue, and Escape puts the column back in
  // the overview where the sweep below starts from nothing chosen.
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-def')).toHaveText(['сечение ABC₁']);
  await page.keyboard.press('Escape');
  await nextFrames(page);
  expect(await chosen(page)).toBeNull();
}

/** The inspector of whatever is chosen: its `data-inspects` is the kind, in one word. */
const inspects = (page: Page) => page.locator('.column--left [data-inspects]').first();

/** What the column is looking at right now, or null when nothing is chosen. */
async function chosen(page: Page): Promise<string | null> {
  const panel = inspects(page);
  return (await panel.count()) === 0 ? null : panel.getAttribute('data-inspects');
}

/**
 * Where the corners of the section stand on the canvas, read from the scene itself.
 *
 * In fractions of the canvas, the way every spot in this suite is written: the frame of
 * the camera and the size of the window both move the drawing, and a place written in
 * pixels would mean a different place on the next machine.
 */
async function cornerSpots(page: Page): Promise<[number, number][]> {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spots: [number, number][] = [];
  for (const name of CORNERS) spots.push(await findPointSpot(page, name));
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  return spots;
}

/**
 * Points strictly inside the quadrilateral, as a grid over its own parameters.
 *
 * Bilinear in the two diagonals rather than barycentric in a triangle, so the grid covers
 * the whole shape and not half of it. The margins keep every sample away from the sides,
 * whose own presses are swept separately.
 */
function insideGrid(corners: [number, number][], steps = 4): [number, number][] {
  const [a, b, c, d] = corners;
  const points: [number, number][] = [];
  for (let i = 1; i <= steps; i += 1) {
    for (let j = 1; j <= steps; j += 1) {
      const u = i / (steps + 1);
      const v = j / (steps + 1);
      const top: [number, number] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      const bottom: [number, number] = [d[0] + (c[0] - d[0]) * u, d[1] + (c[1] - d[1]) * u];
      points.push([top[0] + (bottom[0] - top[0]) * v, top[1] + (bottom[1] - top[1]) * v]);
    }
  }
  return points;
}

/** Points along the sides, where the outline itself is the target. */
function sideSpots(corners: [number, number][]): [number, number][] {
  const points: [number, number][] = [];
  for (let index = 0; index < corners.length; index += 1) {
    const from = corners[index];
    const to = corners[(index + 1) % corners.length];
    for (const t of [0.35, 0.5, 0.65]) {
      points.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
    }
  }
  return points;
}

/** Everything that is drawn as a line or a dot: these may take a press over the polygon. */
const THIN = new Set(['point', 'edge', 'segment', 'circle', 'section']);

/**
 * Press at a place on the canvas the way this project's teacher does.
 *
 * A mouse and a finger are given different pick radii — 10 px and 20 px — and that
 * difference is keyed to the pointer type of the event, not to the media query, so the
 * board project has to press with the touchscreen for its own radius to be under test.
 */
async function press(page: Page, at: [number, number], touch: boolean): Promise<void> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('нет холста');
  const x = box.x + box.width * at[0];
  const y = box.y + box.height * at[1];
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await nextFrames(page);
}

/** The same press, at a place on the page rather than on the canvas. */
async function pressAt(page: Page, x: number, y: number, touch: boolean): Promise<void> {
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await nextFrames(page);
}

/**
 * Sweep a set of places and report what each press named.
 *
 * «Ничего» is a legitimate answer here — a press may land on empty space — so the reading
 * cannot be waited for by its value. It is waited for by standing still instead: the
 * column is read repeatedly, spaced in the frames the scene answers in, until the answer
 * repeats (`steadyReading`). A fixed sleep would be calibrated to this machine.
 */
async function sweep(page: Page, spots: [number, number][], touch: boolean): Promise<string[]> {
  const named: string[] = [];
  for (const spot of spots) {
    await press(page, spot, touch);
    named.push(await steadyReading(page, async () => (await chosen(page)) ?? 'ничего', 'the column settled'));
    await page.keyboard.press('Escape');
    await nextFrames(page);
  }
  return named;
}

/** The one sentence the whole spec is about, applied to a sweep. */
function expectReachable(named: string[], where: string): void {
  const surfaces = named.filter((kind) => !THIN.has(kind));
  expect(surfaces, `${where}: пресс внутри сечения назвал ${surfaces.join(', ')}`).toEqual([]);
  const reached = named.filter((kind) => kind === 'section').length;
  expect(reached, `${where}: сечение поймано ${reached} раз из ${named.length}`)
    .toBeGreaterThanOrEqual(Math.ceil(named.length / 2));
}

test('сечение выбирается по всей своей площади — при любой заливке', async ({ page }, testInfo) => {
  const touch = testInfo.project.name === 'board';
  await buildSection(page);
  const corners = await cornerSpots(page);
  await page.keyboard.press('Escape');
  await nextFrames(page);

  const grid = insideGrid(corners);
  expect(grid.length).toBeGreaterThanOrEqual(16);
  expectReachable(await sweep(page, grid, touch), 'заливка включена');

  // Without the surface fill the face is not a target at all, so the answer must not
  // change: the rule is «построение поверх фигуры», not «пока грань не мешает».
  await page.locator('.center-status').getByRole('button', { name: 'Оформление' }).click();
  await page.locator('.popover__panel').getByRole('button', { name: 'Каркас', exact: true }).click();
  await page.keyboard.press('Escape');
  await nextFrames(page);
  expectReachable(await sweep(page, grid, touch), 'каркас');
});

test('и остаётся выбираемым после того, как его стороны стали отрезками', async ({ page }, testInfo) => {
  const touch = testInfo.project.name === 'board';
  await buildSection(page);
  const corners = await cornerSpots(page);

  // The press the platform itself offers next: from here the outline is drawn by ordinary
  // segments and the section stops drawing its own line there. That is exactly when the
  // object used to disappear from the drawing as a target.
  // Reach the object the way a teacher now can: by pressing inside what is drawn.
  const [middleOfIt] = insideGrid(corners, 1);
  await press(page, middleOfIt, touch);
  await expect(inspects(page)).toHaveAttribute('data-inspects', 'section');
  await page.getByRole('button', { name: 'Построить вершины и стороны', exact: true }).click();
  await expect(page.locator('.center-status')).toContainText('вершины и стороны построены');
  await page.keyboard.press('Escape');
  await nextFrames(page);

  expectReachable(await sweep(page, insideGrid(corners), touch), 'стороны построены');

  // A press on a side names the side — its midpoint is a construction a teacher asks for —
  // and the side carries the way back up to the whole it belongs to.
  const named = await sweep(page, sideSpots(corners), touch);
  for (const kind of named) expect(THIN.has(kind), `сторона назвала ${kind}`).toBe(true);

  const [side] = sideSpots(corners);
  await press(page, side, touch);
  if ((await chosen(page)) === 'segment') {
    const up = page.getByRole('button', { name: /^Перейти к сечению/ });
    await expect(up).toHaveCount(1);
    await up.click();
    await expect(inspects(page)).toHaveAttribute('data-inspects', 'section');
  }
});

test('на выносном чертеже щелчок внутри сечения называет сечение, а не грань под ним', async ({ page }, testInfo) => {
  const touch = testInfo.project.name === 'board';
  await buildSection(page);
  await page.locator('.center-tabs').getByRole('button', { name: 'Проекция', exact: true }).click();
  const polygon = page.locator('[data-testid="projection-section"] .proj-section-fill');
  await expect(polygon).toHaveCount(1);
  await page.keyboard.press('Escape');
  await nextFrames(page);

  // The middle of the drawn polygon, taken from the drawing itself: on a flat drawing the
  // shape is SVG, so its own box is the honest place to press.
  const box = await polygon.boundingBox();
  if (!box) throw new Error('у сечения на чертеже нет области');
  await pressAt(page, box.x + box.width / 2, box.y + box.height / 2, touch);
  expect(await chosen(page)).toBe('section');
});

test('пустая сцена ничего не ломает: щелчок по грани без сечения по-прежнему грань', async ({ page }, testInfo) => {
  const touch = testInfo.project.name === 'board';
  // The counterweight to everything above: with no section in the scene a press on a face
  // must name that face exactly as before. The new order changes what wins, not what is
  // available.
  await press(page, [0.377, 0.675], touch);
  expect(await chosen(page)).toBe('face');
});
