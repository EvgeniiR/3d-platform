import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { SPOT, canvas, chooseCameraView, clickScene, pointLabelAnchors, steadyReading, nextFrames, openObjectCatalog, pointCentres, pointDefs, waitForScene } from './helpers';

/**
 * A line through a point parallel to another line, and the projection of a point along a
 * line — the constructions of a textbook drawing that need no coordinates.
 *
 * The unit tests sweep the mathematics; what only a browser answers is whether the two
 * requests can be run from where a teacher stands: start at a point, name the line, name the
 * plane, and get one step of history that the drawing shows and Undo takes back whole.
 */

/** A document with the given template and derived points, written by names. */
function lesson(
  template: string,
  params: Record<string, string>,
  extraPoints: object[],
  more: { segments?: object[]; sections?: object[] } = {},
) {
  return {
    format: 'stereometry-document',
    version: 19,
    scene: {
      template: { id: template, params },
      extraPoints,
      segments: more.segments ?? [],
      sections: more.sections ?? [],
    },
    taskKind: 'section',
    slots: {},
    statement: 'Дан {figure}. Постройте сечение плоскостью {field:plane} и найдите его площадь.',
  };
}

async function openLesson(page: Page, document: object, vertex: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл' }).click();
  await (await chooser).setFiles({
    name: 'lesson.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(document)),
  });
  const replacement = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  // The vertex that only the new figure has: the drawing is the new one.
  await expect(page.locator('.viewport-labels .scene-label__name', { hasText: new RegExp(`^${vertex}$`) })).toBeVisible();
  await nextFrames(page);
}

const middle = (one: readonly [number, number], two: readonly [number, number]): [number, number] =>
  [(one[0] + two[0]) / 2, (one[1] + two[1]) / 2];

const objectInspector = (page: Page): Locator => page.locator('.column--left .object-inspector');
const severalGroup = (page: Page): Locator => page.locator('.column--left [data-action-group="several"]');
const captureBar = (page: Page): Locator => page.locator('.capture-bar');

/** A point of the scene chosen from the catalogue: derived points are not under a cursor. */
async function chooseFromCatalog(page: Page, name: string): Promise<void> {
  await openObjectCatalog(page);
  await page.getByTestId('point-row').filter({ has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) }).click();
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'point');
}

const drawnSegments = (page: Page): Locator =>
  page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('from K on SB, a line parallel to SC is drawn to the edge BC, in one undoable step', async ({ page }) => {
  await openLesson(page, lesson('pyramid', { n: '4', a: '6', h: '6' }, [
    { name: 'K', def: { kind: 'midpoint', a: 'S', b: 'B' } },
  ]), 'S');
  const [s, c] = await pointCentres(page, ['S', 'C']);
  await chooseFromCatalog(page, 'K');

  await severalGroup(page)
    .getByRole('button', { name: 'Провести через эту точку прямую, параллельную…', exact: true })
    .click();
  await expect(captureBar(page).locator('strong')).toHaveText('Прямая через точку параллельно прямой');
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');

  await clickScene(page, middle(s, c));
  await expect(captureBar(page)).toHaveCount(0);
  // The line is the segment the platform hands over, and its far end is the point the line
  // meets the edge BC in — an intersection the model already had a definition for.
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'segment');
  await expect(page.getByText('Прямая через K параллельно CS: отрезок KM')).toBeVisible();
  await openObjectCatalog(page);
  await expect(drawnSegments(page)).toHaveCount(1);
  await expect(pointDefs(page).filter({ hasText: 'пересечение прямой через K ∥ CS с прямой BC' })).toHaveCount(1);

  // One request is one step.
  await page.keyboard.press('Control+z');
  await expect(drawnSegments(page)).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('from K on SB, a line parallel to SD is a chord through the interior ending inside the base', async ({ page }) => {
  await openLesson(page, lesson('pyramid', { n: '4', a: '6', h: '6' }, [
    { name: 'K', def: { kind: 'on-line', a: 'S', b: 'B', t: '1/3' } },
  ]), 'S');
  const [s, d] = await pointCentres(page, ['S', 'D']);
  await chooseFromCatalog(page, 'K');
  await severalGroup(page)
    .getByRole('button', { name: 'Провести через эту точку прямую, параллельную…', exact: true })
    .click();
  await clickScene(page, middle(s, d));
  await expect(captureBar(page)).toHaveCount(0);

  await openObjectCatalog(page);
  await expect(drawnSegments(page)).toHaveCount(1);
  // K is an end of the chord, so a single new point is built — the one inside the base face.
  await expect(pointDefs(page)).toHaveCount(2);
  await expect(pointDefs(page).filter({ hasText: /^проекция K на плоскость ABCD вдоль (DS|SD)$/ })).toHaveCount(1);
});

test('a line through K parallel to SB itself is refused and nothing is built', async ({ page }) => {
  await openLesson(page, lesson('pyramid', { n: '4', a: '6', h: '6' }, [
    { name: 'K', def: { kind: 'midpoint', a: 'S', b: 'B' } },
  ]), 'S');
  const [s, b] = await pointCentres(page, ['S', 'B']);
  await chooseFromCatalog(page, 'K');
  await severalGroup(page)
    .getByRole('button', { name: 'Провести через эту точку прямую, параллельную…', exact: true })
    .click();
  // Not the middle of the edge: that is where K stands, and a press there names K.
  await clickScene(page, [s[0] + (b[0] - s[0]) * 0.8, s[1] + (b[1] - s[1]) * 0.8]);
  await expect(page.locator('.toast')).toContainText('K лежит на прямой BS: прямая через K параллельно BS — сама BS');
  await openObjectCatalog(page);
  await expect(drawnSegments(page)).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('the projection of A₁ along AB onto BB₁C₁C is B₁, which stands there already, and builds nothing', async ({ page }) => {
  const [a, b, a1] = await pointCentres(page, ['A', 'B', 'A1']);
  await clickScene(page, a1);
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'point');
  await severalGroup(page)
    .getByRole('button', { name: 'Спроектировать точку на плоскость вдоль прямой…', exact: true })
    .click();
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 3');

  await clickScene(page, middle(a, b));
  await expect(page.locator('.capture-bar__progress')).toHaveText('2 из 3');
  await expect(captureBar(page)).toContainText('Укажите грань или сечение — плоскость проекции');

  // The right-hand face of the cube in the standard view.
  await clickScene(page, SPOT.rightFace);
  await expect(captureBar(page)).toHaveCount(0);
  await expect(page.locator('.toast')).toContainText('Проекция точки A₁ на плоскость BB₁C₁C вдоль AB — точка B₁');
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(0);
});

test('the projection of a point of A₁D₁ along AB onto BB₁C₁C is a new point, one undoable step', async ({ page }) => {
  await openLesson(page, lesson('cube', { a: '4' }, [
    { name: 'N', def: { kind: 'midpoint', a: 'A1', b: 'D1' } },
  ]), 'N');
  const [a, b] = await pointCentres(page, ['A', 'B']);
  await chooseFromCatalog(page, 'N');
  await severalGroup(page)
    .getByRole('button', { name: 'Спроектировать точку на плоскость вдоль прямой…', exact: true })
    .click();
  await clickScene(page, middle(a, b));
  await clickScene(page, SPOT.rightFace);
  await expect(captureBar(page)).toHaveCount(0);
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'point');
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: /^проекция N на плоскость BB₁C₁C вдоль (AB|BA)$/ })).toHaveCount(1);

  await page.keyboard.press('Control+z');
  await expect(pointDefs(page)).toHaveCount(1);
});

test('a projection along a line parallel to the face is refused in the platform’s words', async ({ page }) => {
  const [a, b, a1] = await pointCentres(page, ['A', 'B', 'A1']);
  await clickScene(page, a1);
  await severalGroup(page)
    .getByRole('button', { name: 'Спроектировать точку на плоскость вдоль прямой…', exact: true })
    .click();
  // AB is perpendicular to BB₁C₁C but parallel to the top face A₁B₁C₁D₁.
  await clickScene(page, middle(a, b));
  await clickScene(page, SPOT.topFace);
  await expect(page.locator('.toast')).toContainText(/Прямая AB параллельна плоскости .+: проекции вдоль неё нет/);
});

test('the segment between two skew medians of a tetrahedron, parallel to a third median: P, Q and PQ', async ({ page }) => {
  // Two medians of the faces ABC and ACD, and a median of the tetrahedron as the direction.
  await openLesson(page, lesson('tetrahedron', { a: '4' }, [
    { name: 'L', def: { kind: 'midpoint', a: 'B', b: 'C' } },
    { name: 'N', def: { kind: 'midpoint', a: 'A', b: 'C' } },
    { name: 'T', def: { kind: 'midpoint', a: 'B', b: 'D' } },
  ], { segments: [{ a: 'A', b: 'L' }, { a: 'D', b: 'N' }, { a: 'C', b: 'T' }] }), 'D');
  // The medians are lines of the drawing: L, N and T are the midpoints of BC, AC and BD.
  // In the opening view the median CT runs almost along the edge AC, and a line is found by its distance on the
  // screen, so an aim a few pixels off would name the edge. From above the two lines are apart. The aims come from
  // the label anchors, which stand a little off the midpoints (the midpoints themselves stand behind the faces and
  // no cursor can be taught to find them).
  await chooseCameraView(page, 'сверху');
  // The press is aimed near C: further along, in the middle, CT crosses AL, which is already named.
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Scene canvas has no bounds');
  // The camera turns to the new view over some frames: the anchors are read once it has come to rest.
  const anchors = await steadyReading(page, () => pointLabelAnchors(page), 'the labels settle after the camera turn');
  const at = (id: string): [number, number] => {
    const anchor = anchors.find((item) => item.id === id);
    if (!anchor) throw new Error(`Point ${id} has no label`);
    return [anchor.x / box.width, anchor.y / box.height];
  };
  const [c, d, n, t] = [at('C'), at('D'), at('N'), at('T')];
  const along = (from: readonly [number, number], to: readonly [number, number], share: number): [number, number] =>
    [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
  await openObjectCatalog(page);
  await expect(drawnSegments(page)).toHaveCount(3);
  await drawnSegments(page).filter({ hasText: /^AL/ }).click();
  await severalGroup(page)
    .getByRole('button', { name: 'Построить отрезок между этой и другой прямой параллельно прямой…', exact: true })
    .click();
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 3');
  await clickScene(page, along(d, n, 0.6));
  await expect(page.locator('.capture-bar__progress')).toHaveText('2 из 3');
  await expect(captureBar(page)).toContainText('Укажите прямую, которой параллелен отрезок');
  await clickScene(page, along(c, t, 0.3));
  await expect(captureBar(page)).toHaveCount(0);

  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'segment');
  await openObjectCatalog(page);
  await expect(drawnSegments(page)).toHaveCount(4);
  // P is where AL meets the plane through DN parallel to CT; Q is where the line through P
  // parallel to CT meets DN. Both are the model's own intersections.
  await expect(pointDefs(page).filter({ hasText: /^пересечение .+ с плоскостью \(.+ ∥ .+\)$/ })).toHaveCount(1);
  await expect(pointDefs(page).filter({ hasText: /^пересечение прямой через .+ ∥ .+ с прямой .+$/ })).toHaveCount(1);
  await expect(pointDefs(page)).toHaveCount(5);

  await page.keyboard.press('Control+z');
  await expect(drawnSegments(page)).toHaveCount(3);
  await expect(pointDefs(page)).toHaveCount(3);
});

test('a segment is projected along AB onto BB₁C₁C by its ends, in one undoable step', async ({ page }) => {
  await openLesson(page, lesson('cube', { a: '4' }, [
    { name: 'N', def: { kind: 'midpoint', a: 'A1', b: 'D1' } },
  ], { segments: [{ a: 'N', b: 'C' }] }), 'N');
  const [a, b] = await pointCentres(page, ['A', 'B']);
  await openObjectCatalog(page);
  await drawnSegments(page).filter({ hasText: /^CN/ }).click();
  await severalGroup(page)
    .getByRole('button', { name: 'Спроектировать отрезок на плоскость вдоль прямой…', exact: true })
    .click();
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 3');
  await clickScene(page, middle(a, b));
  await clickScene(page, SPOT.rightFace);
  await expect(captureBar(page)).toHaveCount(0);
  await expect(page.getByText(/Проекция отрезка CN на плоскость BB₁C₁C вдоль AB: отрезок/)).toBeVisible();
  await openObjectCatalog(page);
  // C lies in the plane and is its own image; N goes to the middle of B₁C₁, a new point.
  await expect(drawnSegments(page)).toHaveCount(2);
  await expect(pointDefs(page).filter({ hasText: /^проекция N на плоскость BB₁C₁C вдоль (AB|BA)$/ })).toHaveCount(1);

  await page.keyboard.press('Control+z');
  await expect(drawnSegments(page)).toHaveCount(1);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('a section is projected along a diagonal onto the top face by its corners, in one undoable step', async ({ page }) => {
  await openLesson(page, lesson('cube', { a: '4' }, [
    { name: 'K', def: { kind: 'midpoint', a: 'A', b: 'B' } },
    { name: 'L', def: { kind: 'midpoint', a: 'B', b: 'C' } },
  ], {
    segments: [{ a: 'A1', b: 'B' }],
    sections: [{ plane: ['K', 'L', 'B', 'B1'], form: 'parallel-line' }],
  }), 'K');
  const [a1, b, c1] = await pointCentres(page, ['A1', 'B', 'C1']);
  await openObjectCatalog(page);
  await page.getByTestId('section-row').first().click();
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'section');
  // The document holds one drawn line, the diagonal A₁B; the section's own sides are not drawn yet.
  const before = 1;
  await severalGroup(page)
    .getByRole('button', { name: 'Спроектировать сечение на плоскость вдоль прямой…', exact: true })
    .click();
  // The diagonal A₁B of the front face — not parallel to the cut, whose plane holds the
  // direction of BB₁ and of KL — and then the top face.
  await clickScene(page, [a1[0] + (b[0] - a1[0]) * 0.3, a1[1] + (b[1] - a1[1]) * 0.3]);
  await expect(page.locator('.capture-bar__progress')).toHaveText('2 из 3');
  // The middle of the top face's diagonal A₁C₁, clear of the request bar over the drawing.
  await clickScene(page, middle(a1, c1));
  await expect(captureBar(page)).toHaveCount(0);
  await expect(page.getByText(/Проекция сечения .+ на плоскость A₁B₁C₁D₁ вдоль (A₁B|BA₁) построена/)).toBeVisible();
  await openObjectCatalog(page);
  expect(await drawnSegments(page).count()).toBeGreaterThan(before);

  await page.keyboard.press('Control+z');
  await expect(drawnSegments(page)).toHaveCount(before);
});
