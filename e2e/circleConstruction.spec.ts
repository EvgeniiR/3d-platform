import {
  chooseDrawingTool,
  chooseCameraView,
  clickScene,
  dragScene,
  findPointSpot,
  nextFrames,
  openCircleForm,
  openObjectCatalog,
  openUnavailableEntries,
  pointCentres,
  pointDefs,
  sceneSwitch,
  waitForScene,
  waitForStoredWork,
  openAppearance,
} from './helpers';
import { gestureSlop, pickRadiusPx } from '../src/input/gesture';
import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** The name a document keeps, from the name a person reads: «B₁» is written «B1». */
function documentName(shown: string): string {
  return shown.replace(/[₀-₉]/g, (digit) => String(digit.charCodeAt(0) - 0x2080));
}

/**
 * The vertices of the face the circle stands on, in the traversal the form names it by.
 *
 * Which face `buildCircle` takes depends on how the hull came out, and the line a test
 * needs — a side of that face or its diagonal — has to follow that face rather than a
 * guess. The form says which face it offers, so the names are read off it and turned back
 * into the identifiers the document and the flat drawings write.
 */
async function faceOfCircle(page: Page): Promise<string[]> {
  const label = await page.getByLabel('Грань для окружности').locator('option').nth(1).textContent();
  const shown =
    (label ?? '')
      .split('—')[0]
      .trim()
      .match(/[A-Z][₀-₉]*/g) ?? [];
  if (shown.length !== 4) throw new Error(`Could not parse the face name: «${label}»`);
  return shown.map(documentName);
}

/** Builds the circle on the first face the form offers, and says which face that is. */
async function buildCircle(page: Page, kind: 'face-incircle' | 'face-circumcircle'): Promise<string[]> {
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption(kind);
  const face = await faceOfCircle(page);
  await page.getByLabel('Грань для окружности').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Построить окружность' }).click();
  await openObjectCatalog(page);
  return face;
}

/** A place between two spots on the canvas, given as a share of the distance. */
function along(from: readonly [number, number], to: readonly [number, number], share: number): [number, number] {
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
}

/**
 * Where to aim so that the click names the line and not a point standing on it.
 *
 * The middle of a side holds the contact point and the middle of a diagonal holds the
 * circle's centre, and a point takes the press whatever the request asked for — it is
 * visibly hit, and being told «нужна прямая» beside it is honest. The contour itself is
 * no longer a rival here: while the request waits for a line, a circle does not take the
 * press (`chooseFlatObject`, and `operandPickOrder` in the spatial scene), which the test
 * below pins down at the very place they touch.
 */
const SIDE_SHARE = 0.15;
const DIAGONAL_SHARE = 0.3;

/**
 * The line of the outline drawing that joins these two points, wherever it is drawn.
 *
 * The flat drawings mark every line with the two points it runs between, so the line a
 * test means is named rather than counted — and an aim at a share of its length keeps the
 * click off the points standing at its ends and its middle.
 */
function flatLine(page: Page, [a, b]: readonly [string, string]): Locator {
  return page
    .getByTestId('projection')
    .locator(`[data-line-a="${a}"][data-line-b="${b}"], [data-line-a="${b}"][data-line-b="${a}"]`)
    .locator('line')
    .first();
}

async function clickAlongFlatLine(page: Page, line: Locator, share: number): Promise<void> {
  const at = await line.evaluate((element, fraction) => {
    const drawn = element as SVGLineElement;
    const matrix = drawn.getScreenCTM();
    if (!matrix) throw new Error('The line has no screen transform');
    const attr = (name: string) => Number(drawn.getAttribute(name));
    const point = new DOMPoint(
      attr('x1') + (attr('x2') - attr('x1')) * fraction,
      attr('y1') + (attr('y2') - attr('y1')) * fraction,
    ).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  }, share);
  await page.mouse.click(at.x, at.y);
}

/**
 * Name the line of the circle's own request on the 3D drawing.
 *
 * The construction is offered on the circle and asks for the line by pointing at a
 * drawing, so the caller aims at a share of its length rather than at its middle: the
 * middle of a side holds the contact point and the middle of a diagonal holds the centre,
 * and a click there would name a point instead of the line.
 */
async function intersectCircleWithLine(page: Page, spot: readonly [number, number]): Promise<void> {
  const inspector = await inspectCircle(page);
  await (await intersectionButton(inspector)).click();
  await expect(page.locator('.capture-bar')).toContainText('Пересечение окружности и прямой');
  await clickScene(page, spot);
}

/**
 * The circle's «intersection with a line» button. Further constructions are folded under
 * their result («Points and projections»), so the section is opened first — and only when
 * it is closed, because the inspector keeps it open for the same object.
 */
async function intersectionButton(inspector: Locator): Promise<Locator> {
  const section = inspector.locator('.panel-disclosure > button', { hasText: 'Точки и проекции' });
  if ((await section.getAttribute('aria-expanded')) !== 'true') await section.click();
  return inspector.getByRole('button', { name: 'Построить точки пересечения с прямой…', exact: true });
}

async function inspectCircle(page: Page): Promise<Locator> {
  await openObjectCatalog(page);
  await page.getByTestId('circle-row').click();
  return page.locator('.object-inspector');
}

/** Read the rendered contour, including the ellipse's own transform. */
async function contourAt(circle: Locator, degrees: number): Promise<{ x: number; y: number }> {
  return circle.evaluate((element, angle) => {
    const curve = element as SVGGraphicsElement;
    const matrix = curve.getScreenCTM();
    if (!matrix) throw new Error('The circle has no screen transform');
    const attr = (name: string) => Number(curve.getAttribute(name));
    const rx = curve.hasAttribute('r') ? attr('r') : attr('rx');
    const ry = curve.hasAttribute('r') ? attr('r') : attr('ry');
    const radians = (angle * Math.PI) / 180;
    const point = new DOMPoint(attr('cx') + rx * Math.cos(radians), attr('cy') + ry * Math.sin(radians)).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  }, degrees);
}

/** Bring this exact rendered contour point into the receiving area by ordinary flat pans. */
async function reachableContourAt(page: Page, circle: Locator, degrees: number): Promise<{ x: number; y: number }> {
  const svg = circle.locator('xpath=ancestor::*[local-name()="svg"][1]');
  await expect(svg).toHaveAttribute('data-native-pointer-stream', 'ready');
  const revision = page.locator('.save-status[data-revision]');
  const originalRevision = await revision.getAttribute('data-revision');
  const originalPoints = await pointDefs(page).count();
  const modes = page.locator('.toolrail .tool[aria-pressed="true"]');
  await expect(modes).toHaveCount(1);
  const originalModes = await modes.allTextContents();
  const pending = page.locator('.segment-end, .capture-bar, .construction-operation');
  const originalPending = await pending.allTextContents();
  const readBox = async () => (await svg.getAttribute('viewBox'))!.trim().split(/\s+/).map(Number);
  const originalBox = await readBox();
  const margin = pickRadiusPx('mouse');

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const target = await contourAt(circle, degrees);
    const receiving = await svg.evaluate(
      (element, { target, margin }) => {
        const svg = element as SVGSVGElement;
        const box = svg.getBoundingClientRect();
        const stage = svg.closest('.flat-stage')!.getBoundingClientRect();
        const left = Math.max(0, box.left, stage.left);
        const right = Math.min(innerWidth, box.right, stage.right);
        const top = Math.max(0, box.top, stage.top);
        const bottom = Math.min(innerHeight, box.bottom, stage.bottom);
        const inside = target.x >= left && target.x <= right && target.y >= top && target.y <= bottom;
        const hit = inside ? document.elementFromPoint(target.x, target.y) : null;
        const resize = inside && Boolean(hit?.closest('.panel-resize'));
        const own = Boolean(hit && svg.contains(hit));
        // Only the flat drawing's own known floating controls can require a pan around them.
        const flatControl = Boolean(hit?.closest('.canvas-overlay') && svg.closest('.flat-stage')!.contains(hit));
        const reachable =
          own && target.x >= left + margin && target.x <= right - margin && target.y >= top + margin && target.y <= bottom - margin;
        const candidates = [0.5, 0.25, 0.75].flatMap((y) =>
          [0.5, 0.25, 0.75].map((x) => ({
            x: left + margin + x * (right - left - 2 * margin),
            y: top + margin + y * (bottom - top - 2 * margin),
          })),
        );
        const start = candidates.find((point) => svg.contains(document.elementFromPoint(point.x, point.y)));
        return { left, right, top, bottom, inside, own, flatControl, resize, reachable, start, obstruction: hit?.tagName ?? 'none' };
      },
      { target, margin },
    );
    expect(receiving.resize, `contour ${degrees}° inside SVG is never owned by the splitter`).toBe(false);
    if (receiving.inside && !receiving.own && !receiving.flatControl) {
      throw new Error(`Contour ${degrees}° is obstructed by ${receiving.obstruction} inside its SVG`);
    }
    if (receiving.reachable) return target;
    const start = receiving.start;
    if (!start || receiving.right - receiving.left <= 2 * margin || receiving.bottom - receiving.top <= 2 * margin)
      throw new Error('The circle has no visible SVG-owned receiving area for a real pan');
    // The destination is a measured SVG-owned position, not a guessed contour coordinate.
    const dx = start.x - target.x,
      dy = start.y - target.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) throw new Error('The measured contour cannot be moved into an unobscured receiving area');
    const factor = 1 + gestureSlop('mouse', 'click') / length;
    const rawX = dx * factor,
      rawY = dy * factor;
    const bound = Math.min(
      1,
      rawX > 0 ? (receiving.right - margin - start.x) / rawX : rawX < 0 ? (receiving.left + margin - start.x) / rawX : 1,
      rawY > 0 ? (receiving.bottom - margin - start.y) / rawY : rawY < 0 ? (receiving.top + margin - start.y) / rawY : 1,
    );
    const end = { x: start.x + rawX * bound, y: start.y + rawY * bound };
    expect(Math.hypot(end.x - start.x, end.y - start.y), 'a pan exceeds the shared click slop').toBeGreaterThan(
      gestureSlop('mouse', 'click'),
    );
    const before = await svg.getAttribute('viewBox');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    try {
      await page.mouse.move(end.x, end.y, { steps: 8 });
    } finally {
      await page.mouse.up();
    }
    await expect(svg, 'the real drag pans the drawing').not.toHaveAttribute('viewBox', before!);
    expect((await readBox()).slice(2), 'panning preserves the double-zoom scale').toEqual(originalBox.slice(2));
    await expect(revision, 'a pan never edits the lesson').toHaveAttribute('data-revision', originalRevision!);
    await expect(pointDefs(page), 'a pan never adds an endpoint').toHaveCount(originalPoints);
    expect(await modes.allTextContents(), 'a pan preserves the drawing tool').toEqual(originalModes);
    expect(await pending.allTextContents(), 'a pan preserves any pending chord endpoint').toEqual(originalPending);
    // preserveAspectRatio can letterbox the SVG: re-read the actual CTM after each bounded
    // gesture rather than pretending one pointer pixel always moves one contour pixel.
  }
  throw new Error(`Could not bring contour ${degrees}° into its visible receiving area with bounded native pans`);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('incircle contact points and radii are exact constructions with one-step undo and durable recovery', async ({ page }) => {
  await buildCircle(page, 'face-incircle');
  const inspector = await inspectCircle(page);
  const intersection = await intersectionButton(inspector);
  for (const control of [
    inspector.getByRole('button', { name: 'Построить точки касания', exact: true }),
    inspector.getByRole('button', { name: 'Провести радиусы к точкам касания', exact: true }),
    intersection,
  ]) {
    const bounds = await control.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(40);
    expect(bounds?.width).toBeGreaterThanOrEqual(40);
  }
  await inspector.getByRole('button', { name: 'Провести радиусы к точкам касания', exact: true }).click();
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(5);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);

  await inspectCircle(page);
  await expect(inspector.getByRole('button', { name: 'Построить точки касания', exact: true })).toBeDisabled();
  await expect(inspector.getByRole('button', { name: 'Провести радиусы к точкам касания', exact: true })).toBeDisabled();
  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(0);
  await page.getByRole('button', { name: 'Вернуть', exact: true }).click();
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(5);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);
  await expect(page.locator('.coords__error')).toHaveCount(0);
});

for (const [tab, circleId, zoomIn] of [
  ['Развёртка', 'net-circle', 'Приблизить развёртку'],
  ['Проекция', 'projection-circle', 'Приблизить чертёж'],
] as const) {
  // The fit leaves room for labels at the readable size floor, so a fitted circle is small
  // and a probe 15 degrees from a vertex lands on the vertex's label; a teacher builds
  // on a drawing zoomed in, and so does this test.
  const zoomDrawing = async (page: Page) => {
    for (let press = 0; press < 2; press += 1) await page.getByRole('button', { name: zoomIn, exact: true }).click();
    await nextFrames(page);
  };
  test(`a circumcircle accepts points outside its square face throughout the contour on ${tab}`, async ({ page }) => {
    test.setTimeout(Math.max(test.info().timeout, 60_000));
    await buildCircle(page, 'face-circumcircle');
    await page.getByRole('button', { name: tab, exact: true }).click();
    await chooseDrawingTool(page, 'Поставить точку');
    const circle = page.getByTestId(circleId);
    await expect(circle).toHaveCount(1);
    await zoomDrawing(page);

    // These twelve positions miss the original square vertices, and all lie outside
    // its face. Every probe starts with the same scene so old points cannot mask a miss.
    for (let degrees = 0; degrees < 360; degrees += 30) {
      const at = await reachableContourAt(page, circle, degrees);
      await page.mouse.click(at.x, at.y);
      await nextFrames(page);
      await expect(pointDefs(page), `contour at ${degrees} degrees`).toHaveCount(2);
      await expect(pointDefs(page).last(), `circle relation at ${degrees} degrees`).toContainText('окружности');
      await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
      await expect(pointDefs(page)).toHaveCount(1);
    }
  });

  test(`a chord uses new circle endpoints and survives reload on ${tab}`, async ({ page }) => {
    await buildCircle(page, 'face-circumcircle');
    await page.getByRole('button', { name: tab, exact: true }).click();
    await chooseDrawingTool(page, 'Строить отрезки');
    const circle = page.getByTestId(circleId);
    await zoomDrawing(page);
    for (const degrees of [0, 120]) {
      const at = await reachableContourAt(page, circle, degrees);
      await page.mouse.click(at.x, at.y);
      await nextFrames(page);
    }
    await expect(pointDefs(page)).toHaveCount(3);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
    await expect(pointDefs(page).nth(1)).toContainText('окружности');
    await expect(pointDefs(page).nth(2)).toContainText('окружности');
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(3);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
    await expect(page.getByTestId(circleId)).toHaveCount(1);
    await expect(page.locator('.coords__error')).toHaveCount(0);
  });
}

test('hidden circles stop accepting contour clicks and deleting a circle names its dependent chord', async ({ page }) => {
  await buildCircle(page, 'face-circumcircle');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const circle = page.getByTestId('projection-circle');
  await chooseDrawingTool(page, 'Строить отрезки');
  for (const degrees of [0, 120]) {
    const at = await contourAt(circle, degrees);
    await page.mouse.click(at.x, at.y);
    await nextFrames(page);
  }
  await expect(pointDefs(page)).toHaveCount(3);
  const untouched = await contourAt(circle, 270);
  const projection = page.locator('.proj-svg');
  const drawingPoint = await projection.evaluate((element, point) => {
    const svg = element as SVGSVGElement;
    const at = new DOMPoint(point.x, point.y).matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: at.x, y: at.y };
  }, untouched);
  const inspector = await inspectCircle(page);
  await openAppearance(inspector);
  await inspector.getByRole('button', { name: /^Скрыть/ }).click();
  await expect(circle).toHaveCount(0);
  await openObjectCatalog(page);
  await chooseDrawingTool(page, 'Поставить точку');
  const hiddenAt = await projection.evaluate((element, point) => {
    const svg = element as SVGSVGElement;
    const at = new DOMPoint(point.x, point.y).matrixTransform(svg.getScreenCTM()!);
    return { x: at.x, y: at.y };
  }, drawingPoint);
  await page.mouse.click(hiddenAt.x, hiddenAt.y);
  await nextFrames(page);
  // Preserve the drawing coordinate across the automatic frame change when the circle
  // disappears. This location stays outside the face; visible endpoints remain pickable.
  await expect(pointDefs(page)).toHaveCount(3);

  await inspectCircle(page);
  await openAppearance(inspector);
  await inspector.getByRole('button', { name: 'Показать окружность', exact: true }).click();
  await expect(circle).toHaveCount(1);
  await inspector.getByRole('button', { name: 'Удалить окружность', exact: true }).click();
  const confirmation = page.getByRole('dialog');
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText(/точк/);
  await expect(confirmation).toContainText(/отрез/);
  await confirmation.getByRole('button', { name: /Удалить/, exact: false }).click();
  await openObjectCatalog(page);
  await expect(page.getByTestId('circle-row')).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(0);
  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByTestId('circle-row')).toHaveCount(1);
  await expect(pointDefs(page)).toHaveCount(3);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
});

for (const camera of ['default', 'top', 'oblique'] as const)
  test(`dragging a circle point in 3D keeps exact membership and each gesture is undoable (${camera})`, async ({ page }) => {
    test.setTimeout(Math.max(test.info().timeout, 60_000));
    await buildCircle(page, 'face-circumcircle');
    await page.getByRole('button', { name: 'Проекция', exact: true }).click();
    await chooseDrawingTool(page, 'Поставить точку');
    const at = await contourAt(page.getByTestId('projection-circle'), 0);
    await page.mouse.click(at.x, at.y);
    await expect(pointDefs(page)).toHaveCount(2);
    const name = (await page.getByTestId('point-row').last().locator('strong').textContent())!;
    await page.getByRole('group', { name: 'Какой чертёж показывать' }).getByRole('button', { name: 'Фигура', exact: true }).click();
    await chooseDrawingTool(page, /^Выбрать —/);
    if (camera === 'top') await chooseCameraView(page, 'сверху');
    if (camera === 'oblique') await dragScene(page, [0.5, 0.3], [0.63, 0.37]);
    await page.getByTestId('point-row').last().click();
    const coordinates = page.getByTestId('measure-row');
    const original = await coordinates.allTextContents();
    await chooseDrawingTool(page, 'Двигать точки');
    await sceneSwitch(page, 'К характерным точкам').click();
    let changedDirections = 0;
    // Sweep actual directions and camera views. Returning to the same exact position
    // can retain a different collision-avoiding label placement after the drag.
    // A radial screen drag may leave the point unchanged, so require several real moves.
    for (const [dx, dy] of [
      [0.12, 0],
      [0, 0.12],
      [-0.12, 0],
      [0, -0.12],
      [0.09, 0.09],
      [-0.09, 0.09],
      [-0.09, -0.09],
      [0.09, -0.09],
    ]) {
      const start = await findPointSpot(page, name, { preferInterior: true });
      await dragScene(page, start, [start[0] + dx, start[1] + dy]);
      await expect(page.locator('.definition-card').first()).toContainText('окружности');
      await expect(page.locator('.object-inspector').getByRole('button', { name: /^Провести радиус/ })).toBeEnabled();
      if (JSON.stringify(await coordinates.allTextContents()) === JSON.stringify(original)) continue;
      changedDirections++;
      await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
      await expect.poll(() => coordinates.allTextContents()).toEqual(original);
    }
    expect(changedDirections).toBeGreaterThanOrEqual(4);
  });

/**
 * The circle and a line it is named together with: a secant and a tangent.
 *
 * The line is a line of the drawing, not a pair of names picked from two lists: the
 * diagonal of the face cuts the incircle in two points, and its side touches it in one.
 * The diagonal is nobody's edge, so it is drawn first — and that is the only difference
 * between the two runs.
 */
for (const [through, expectedPoints] of [
  ['diagonal', 3],
  ['side', 2],
] as const) {
  test(`a circle and the line along the face ${through} build exact intersection points in one undo step`, async ({ page }) => {
    const face = await buildCircle(page, 'face-incircle');
    const ends = through === 'diagonal' ? [face[0], face[2]] : [face[0], face[1]];
    const [from, to] = await pointCentres(page, ends);
    if (through === 'diagonal') {
      await chooseDrawingTool(page, 'Строить отрезки');
      await clickScene(page, from);
      await clickScene(page, to);
      await chooseDrawingTool(page, 'Выбор объектов');
    }

    await intersectCircleWithLine(page, along(from, to, through === 'diagonal' ? DIAGONAL_SHARE : SIDE_SHARE));
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(expectedPoints);
    await expect(pointDefs(page).last()).toContainText(/пересечени/);
    await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
    await expect(pointDefs(page)).toHaveCount(1);
    await page.getByRole('button', { name: 'Вернуть', exact: true }).click();
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(expectedPoints);
    await expect(page.locator('.coords__error')).toHaveCount(0);
  });
}

for (const first of ['face-incircle', 'face-circumcircle'] as const) {
  test(`both square face circles share a durable centre when ${first} is built first`, async ({ page }) => {
    await buildCircle(page, first);
    const originalName = await page.getByTestId('point-row').first().locator('strong').textContent();
    await buildCircle(page, first === 'face-incircle' ? 'face-circumcircle' : 'face-incircle');
    await expect(page.getByTestId('circle-row')).toHaveCount(2);
    await expect(pointDefs(page)).toHaveCount(1);
    await expect(page.getByTestId('point-row').first().locator('strong')).toHaveText(originalName!);
    for (const label of ['вписанная', 'описанная']) {
      await openObjectCatalog(page);
      await page
        .getByTestId('circle-row')
        .filter({ has: page.getByTestId('circle-def').filter({ hasText: new RegExp(`^${label}`) }) })
        .click();
      await page
        .getByRole('button', {
          name: label === 'вписанная' ? 'Провести радиусы к точкам касания' : 'Провести радиусы к вершинам',
          exact: true,
        })
        .click();
    }
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(5);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(8);
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    await openObjectCatalog(page);
    await expect(page.getByTestId('circle-row')).toHaveCount(2);
    await expect(pointDefs(page)).toHaveCount(5);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(8);
    await expect(page.locator('.coords__error')).toHaveCount(0);
  });
}

/**
 * Where the incircle touches a side, its contour runs within a finger's width of that
 * side. A press aimed at the side used to name the circle — which is already the object
 * the request started from, so the teacher was answered «этот объект уже назван» for
 * pointing exactly where they had been asked to. The aim is swept along the stretch where
 * the contour runs closest, because that is where the defect lived.
 */
test('while the request waits for a line, a press near the contact names the side', async ({ page }) => {
  const face = await buildCircle(page, 'face-incircle');
  const [from, to] = await pointCentres(page, [face[0], face[1]]);
  const chosen = page.locator('.column--left [data-inspects="several"] .several-inspector__objects li');
  // Along the stretch where the contour runs within the pick radius of the side, but outside the radius
  // of the contact point standing in the middle of it: nearer to the contact the press names that point,
  // which is a different (and honest) answer. At the drawing's size 0.4 is already inside that radius.
  for (const share of [0.2, 0.3, 0.35]) {
    await intersectCircleWithLine(page, along(from, to, share));
    await expect(chosen, `fraction ${share}`).toHaveCount(2);
    await expect(chosen.nth(0)).toContainText('окружность');
    await expect(chosen.nth(1), `fraction ${share}`).not.toContainText('окружность');
  }
});

for (const first of ['contacts', 'intersection'] as const) {
  test(`tangent intersection and contact constructions reuse the same point with ${first} first`, async ({ page }) => {
    const face = await buildCircle(page, 'face-incircle');
    const [from, to] = await pointCentres(page, [face[0], face[1]]);
    const side = along(from, to, SIDE_SHARE);
    const inspector = await inspectCircle(page);
    const contacts = async () => {
      await inspectCircle(page);
      await inspector.getByRole('button', { name: 'Построить точки касания', exact: true }).click();
    };
    if (first === 'contacts') {
      await contacts();
      await intersectCircleWithLine(page, side);
    } else {
      await intersectCircleWithLine(page, side);
      await contacts();
      await intersectCircleWithLine(page, side);
    }

    // Both routes reach the same point, and the platform says so out loud the moment the
    // line is named — and repeats it beside that very button (D-069).
    await expect(page.locator('.toast')).toContainText('Все точки пересечения уже отмечены.');
    await openUnavailableEntries(page.locator('.column--left .several-inspector'));
    const repeat = page
      .locator('.column--left .several-inspector .object-action-entry')
      .filter({ hasText: 'Построить точки пересечения прямой' });
    await expect(repeat.getByRole('button')).toBeDisabled();
    await expect(repeat.locator('.hint')).toContainText('Все точки пересечения уже отмечены.');

    await inspectCircle(page);
    await inspector.getByRole('button', { name: 'Провести радиусы к точкам касания', exact: true }).click();
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(5);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(5);
    await expect(page.locator('.coords__error')).toHaveCount(0);
  });
}

test('a circle point offers an antipode and their diameter reuses both endpoints as intersections', async ({ page }) => {
  await buildCircle(page, 'face-circumcircle');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await chooseDrawingTool(page, 'Поставить точку');
  const at = await contourAt(page.getByTestId('projection-circle'), 0);
  await page.mouse.click(at.x, at.y);
  await expect(pointDefs(page)).toHaveCount(2);
  await page.getByTestId('point-row').last().click();
  for (const name of [/^Провести радиус/, /^Построить диаметрально противоположную точку/]) {
    const control = page.getByRole('button', { name });
    const bounds = await control.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(40);
    expect(await control.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await page.getByRole('button', { name: /^Построить диаметрально противоположную точку/ }).click();
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(3);
  const names = await page.getByTestId('point-row').locator('strong').allTextContents();
  const diameter = [documentName(names[1]), documentName(names[2])] as const;

  // The line in question has to be on the drawing: it is drawn between both ends of the
  // diameter, and that line is what the circle is then named together with.
  await chooseDrawingTool(page, 'Строить отрезки');
  for (const id of diameter) {
    await page.getByTestId('projection').locator(`[data-point-id="${id}"]`).click({ force: true });
  }
  await chooseDrawingTool(page, 'Выбор объектов');

  const inspector = await inspectCircle(page);
  await (await intersectionButton(inspector)).click();
  await clickAlongFlatLine(page, flatLine(page, diameter), 0.25);

  await expect(page.locator('.toast')).toContainText('Все точки пересечения уже отмечены.');
  await openUnavailableEntries(page.locator('.column--left .several-inspector'));
  const repeat = page
    .locator('.column--left .several-inspector .object-action-entry')
    .filter({ hasText: 'Построить точки пересечения прямой' });
  await expect(repeat.getByRole('button')).toBeDisabled();
  await expect(repeat.locator('.hint')).toContainText('Все точки пересечения уже отмечены.');
});
