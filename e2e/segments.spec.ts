import { inspectorAction } from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  canvas,
  clickScene,
  findPointSpot,
  openObjectCatalog,
  pointCentres,
  pointDefs,
  sceneSwitch,
  waitForScene,
  openTaskFields,
  openAppearance,
} from './helpers';

/**
 * Points on segments: along a face diagonal, along a segment inside the figure, at an intersection
 * and on a dashed extension. None of this is visible to unit tests — they have neither a ray
 * nor the order in which hits are resolved.
 */

/** A segment between two vertices: two clicks in the construction mode. */
async function drawSegment(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, from);
  await clickScene(page, to);
}

function drawnRows(page: Page) {
  return page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
});

test('a point is placed on a drawn diagonal, not on the face under it', async ({ page }) => {
  const [a, b1] = await pointCentres(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await expect(drawnRows(page)).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // The middle of the diagonal on screen: because of perspective the fraction may not come out exactly 1/2,
  // so we check the main thing — the point lay on the diagonal, not on the face under it.
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);

  await expect(pointDefs(page)).toHaveCount(1);
  await expect(pointDefs(page).first()).toHaveText(/AB₁/);
  await expect(pointDefs(page).first()).not.toHaveText(/на грани/);
});

test('a click at the intersection of diagonals gives the intersection point', async ({ page }) => {
  const [a, b1, b, a1] = await pointCentres(page, ['A', 'B1', 'B', 'A1']);
  await drawSegment(page, a, b1);
  await drawSegment(page, b, a1);
  await expect(drawnRows(page)).toHaveCount(2);

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);

  // The diagonals of a face intersect at its centre — the platform must name this an intersection.
  await expect(pointDefs(page).filter({ hasText: 'пересечение' })).toHaveCount(1);
});

test('the extension is switched on by the segment action and a point is placed on it', async ({ page }) => {
  const [a, c1] = await pointCentres(page, ['A', 'C1']);
  await drawSegment(page, a, c1);

  await drawnRows(page).filter({ hasText: 'AC₁' }).click();
  await openAppearance(page.locator('.column--left'));
  const extend = page.getByRole('button', { name: 'Продолжить прямую' });
  await expect(extend).toHaveAttribute('aria-pressed', 'false');
  await extend.click();
  await expect(page.getByRole('button', { name: 'Убрать продолжение' })).toHaveAttribute('aria-pressed', 'true');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // Beyond end C1 along the same line — outside the cube, on the dotted part. The dotted part is short (a tenth of
  // the diagonal), so the snapping to characteristic points, which reaches further than that, is switched off: it
  // would take the press for the vertex. The space diagonal is used because the line of a face diagonal continues
  // over an edge of the cube on this drawing, and where two lines coincide on the screen the nearer one answers.
  await sceneSwitch(page, 'К характерным точкам').click();
  await clickScene(page, [c1[0] + (c1[0] - a[0]) * 0.06, c1[1] + (c1[1] - a[1]) * 0.06]);

  // The segment inspector takes the whole column — the list of points waits in the catalogue.
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'на прямой' })).toHaveCount(1);
});

/**
 * “Extend edge AB” is the first move of the school trace method, and until now an edge could
 * not do this: only a drawn line could be extended, and the platform does not allow a second segment
 * over an edge. The extension became a styling of the edge itself: the line still
 * comes from the faces of the hull (D-030), and points can be placed on the dashed part beyond the vertex —
 * exactly as on the extension of a built segment.
 */
test('an edge is extended by an action, and a point is placed on the extension', async ({ page }) => {
  const [a, a1] = await pointCentres(page, ['A', 'A1']);

  await openObjectCatalog(page);
  const edges = page.locator('[data-catalog-group="edges"]');
  await edges.locator('.catalog-group__toggle').click();
  await edges.locator('.object-row').filter({ hasText: 'AA₁' }).first().click();

  // The object's name lives in the column route's header and follows what is drawn.
  const heading = page.locator('.context-panel__head strong');
  await expect(heading).toHaveText('Ребро AA₁');
  await openAppearance(page.locator('.column--left'));
  await page.getByRole('button', { name: 'Продолжить прямую' }).click();
  await expect(heading).toHaveText('Прямая AA₁');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // Beyond vertex A₁ along the same line — that is already outside the cube, on the dashed part.
  await clickScene(page, [a1[0] + (a1[0] - a[0]) * 0.3, a1[1] + (a1[1] - a[1]) * 0.3]);

  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'на прямой' })).toHaveCount(1);
});

/**
 * A line and another line build the point they meet at.
 *
 * This is the move a trace construction opens with, and aiming a click at a place beyond
 * the end of two lines is exactly what a finger at a board cannot do. The two lines here
 * are a drawn segment and an edge, and they meet past the end of both, so naming the
 * second line has to continue them and build the point — and one Ctrl+Z has to take all
 * of it back.
 */
test('a segment and an edge build the point they meet at beyond their ends', async ({ page }) => {
  const middle = (one: readonly [number, number], two: readonly [number, number]): [number, number] => [
    (one[0] + two[0]) / 2,
    (one[1] + two[1]) / 2,
  ];
  const [a, b, b1, a1] = await pointCentres(page, ['A', 'B', 'B1', 'A1']);

  // A line from A to a point on the edge BB₁ leaves the cube's own directions: whatever
  // share of that edge the click lands on, the line meets the line of the top edge A₁B₁
  // past the vertex B₁ and past its own end.
  const m = middle(b, b1);
  await drawSegment(page, a, m);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  await clickScene(page, middle(a, m));
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'segment');
  await (await inspectorAction(page, 'Построить точку пересечения с другой прямой…')).click();
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');
  await clickScene(page, middle(a1, b1));

  // Naming the second line runs the construction, and the platform says what it did:
  // both lines were continued to reach the point. The column is then handed that point
  // rather than the two lines that were named for it (D-093).
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.center-status')).toContainText('Прямые продолжены; точка пересечения:');
  await expect(page.locator('.column--left .several-inspector')).toHaveCount(0);
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'point');

  // The point is on the drawing, and it is named: the point on BB₁ took M, so this is N.
  await expect(page.locator('.viewport-labels .scene-label__name', { hasText: /^N$/ })).toBeVisible();
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'пересечение' })).toHaveCount(1);

  // One request is one construction: a single undo takes the point and both continuations
  // back, and stops there — the line drawn before it is still on the board.
  await page.keyboard.press('Control+z');
  await expect(pointDefs(page).filter({ hasText: 'пересечение' })).toHaveCount(0);
  await expect(drawnRows(page)).toHaveCount(1);
});

test('a point on a segment stays on it when a vertex is moved', async ({ page }) => {
  const [a, b1] = await pointCentres(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);
  const before = await pointDefs(page).first().textContent();

  // Drag a vertex: the point's definition does not change, only its place changes.
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  await page.mouse.move(box.x + box.width * spot[0], box.y + box.height * spot[1]);
  await page.mouse.down();
  for (let step = 1; step <= 6; step += 1) {
    await page.mouse.move(box.x + box.width * (spot[0] + 0.012 * step), box.y + box.height * spot[1]);
  }
  await page.mouse.up();

  await expect(pointDefs(page).first()).toHaveText(before ?? '');
});

/**
 * Esc is a ladder of exit. The order of the rungs is checked: while there is a begun action,
 * the press cancels only it and does not touch the tool; when there is nothing to cancel, the same
 * press returns the workspace to its initial position.
 */
test('Esc first cancels what was begun, then returns the workspace to its initial state', async ({ page }) => {
  const [a] = await pointCentres(page, ['A']);
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, a);
  await expect(page.locator('.center-status')).toContainText('Отрезок начат в');

  // The first press drops the begun segment but stays in the same tool.
  await page.keyboard.press('Escape');
  await expect(page.locator('.center-status')).not.toContainText('Отрезок начат в');
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' })).toHaveAttribute('aria-pressed', 'true');
  await expect(drawnRows(page)).toHaveCount(0);

  // The second one — there is nothing to cancel any more: the “Select” tool and the overview in the left column.
  await page.keyboard.press('Escape');
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.column--left [data-figure-route]').first()).toHaveAttribute('data-figure-route', 'overview');
});

test('Esc clears the object selection and closes its inspector', async ({ page }) => {
  const [a, b1] = await pointCentres(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await drawnRows(page).last().click();
  await expect(page.getByTestId('segment-inspector')).toHaveCount(1);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('segment-inspector')).toHaveCount(0);
  await expect(page.locator('.column--left [data-figure-route]').first()).toHaveAttribute('data-figure-route', 'overview');
});

/**
 * Waiting for task data is a begun undertaking, not a default state. Before, the platform
 * met the teacher with it both after a reload and after “New problem”: a plate over the drawing demanded
 * to pick a point, and a click on the figure went into the statement instead of selecting an object.
 */
test('a reload does not switch on picking of task data, and Esc stops it', async ({ page }) => {
  await expect(page.locator('.capture-bar')).toHaveCount(0);

  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.capture-bar')).toHaveCount(0);

  // Waiting for data is switched on by an explicit action — a click on a slot row in the right column.
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(page);
  await page
    .locator('.column--right')
    .getByRole('button', { name: /Выбрать на чертеже/ })
    .first()
    .click();
  await expect(page.locator('.capture-bar')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
});

/**
 * One line, one name — gathered from every surface that writes one down.
 *
 * The ends of a drawn segment are stored in the order the pencil went, and the surfaces
 * used to spell that order out one by one: a segment drawn from C to A read “segment CA”
 * in the strip, in the heading of its own menu and in the row of “All objects”, beside a
 * statement calling the same line AC. The names are compared with each other rather than
 * with a word written into the test, so a surface that forgets the rule is caught here
 * whatever the cube happens to be called.
 */
function sameNameEverywhere(names: Record<string, string>): void {
  const values = Object.values(names);
  expect(values[0], `collected: ${JSON.stringify(names)}`).not.toBe('');
  for (const [where, name] of Object.entries(names)) {
    expect(`${where}: ${name}`).toBe(`${where}: ${values[0]}`);
  }
}

test('a segment drawn in the opposite direction is named the same on all surfaces', async ({ page }) => {
  const [c, a] = await pointCentres(page, ['C', 'A']);
  await drawSegment(page, c, a);
  await expect(drawnRows(page)).toHaveCount(1);

  const names: Record<string, string> = {};
  names['catalogue row'] = (await drawnRows(page).first().locator('.object-row__copy strong').innerText()).trim();

  // The row opens the inspector of that very segment: its heading and its «Вектор» switch.
  await drawnRows(page).first().click();
  const inspector = page.getByTestId('segment-inspector');
  await expect(inspector).toHaveCount(1);
  names['inspector heading'] = (await page.locator('.context-panel__head strong').innerText()).replace('Отрезок ', '').trim();
  await openAppearance(page.locator('.column--left'));
  names['«Вектор» toggle'] = (
    await inspector
      .getByRole('radio', { name: /^Отрезок / })
      .or(inspector.getByRole('button', { name: /^Отрезок / }))
      .first()
      .innerText()
  )
    .replace('Отрезок ', '')
    .trim();

  // The strip under the drawing, for the same segment picked on the drawing itself.
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  const middle: [number, number] = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
  await clickScene(page, middle);
  await expect(page.locator('.center-status')).toContainText('Выбран отрезок');
  names['status row'] = (await page.locator('.center-status__text').first().innerText())
    .replace(/^.*Выбран отрезок /s, '')
    .replace(/ —.*$/s, '')
    .trim();

  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(bounds.x + bounds.width * middle[0], bounds.y + bounds.height * middle[1], { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  names['menu heading'] = (await menu.locator('.scene-context-menu__title').innerText()).replace('Отрезок ', '').trim();

  // The same line inside the sentence, filled from the object's own menu.
  await menu.getByRole('menuitem', { name: /В условие: Первая прямая/ }).click();
  names['statement token'] = (await page.locator('.statement-token--taskField .statement-token__value').first().innerText()).trim();

  sameNameEverywhere(names);
});

/**
 * A vector is named by its arrow — the word and the letters both — where React writes it.
 *
 * The row of the overview's object list and the «Вектор» switch of the inspector are the two surfaces the
 * unit sweep can only reach through the rule they call (`lineNaming`, `lineHeading` in
 * `src/app/segmentNames.ts`); here they are the real thing. The same line is read twice: as a
 * plain segment, where the undirected word keeps the canonical name whichever way the pencil
 * went, and with the arrow on, where «вектор» is a directed word and has to spell the ends
 * the arrow is drawn between. The letters are taken off the page, so the check does not have
 * to know what this cube's vertices are called — only that the two readings differ, which is
 * what says the arrow is being followed rather than the canon.
 */
test('a vector is named by its arrow — both in words and in letters — in the catalogue and in the toggle', async ({ page }) => {
  const [c, a] = await pointCentres(page, ['C', 'A']);
  // Drawn from C to A: the stored order runs against the name, so a surface that spells the
  // stored order out is telling on itself.
  await drawSegment(page, c, a);
  const row = () => drawnRows(page).first();
  await expect(drawnRows(page)).toHaveCount(1);
  const undirected = (await row().locator('.object-row__copy strong').innerText()).trim();
  await expect(row()).toContainText('построенный отрезок');

  await row().click();
  const inspector = page.getByTestId('segment-inspector');
  await expect(inspector).toHaveCount(1);
  await openAppearance(page.locator('.column--left'));
  const arrow = inspector
    .getByRole('radio', { name: /^Вектор .+ → .+$/ })
    .or(inspector.getByRole('button', { name: /^Вектор .+ → .+$/ }))
    .first();
  await arrow.click();

  const [from, to] = (await arrow.innerText())
    .replace('Вектор ', '')
    .split('→')
    .map((end) => end.trim());
  expect(from).not.toBe('');
  // The arrow reverses the canonical pair, and that is the whole point of reading it here.
  expect(`${from}${to}`).not.toBe(undirected);
  await expect(page.locator('.context-panel__head strong')).toHaveText(`Вектор ${from}${to}`);
  // The off position of the same switch keeps the undirected word and the canonical letters.
  await expect(
    inspector
      .getByRole('radio', { name: /^Отрезок / })
      .or(inspector.getByRole('button', { name: /^Отрезок / }))
      .first(),
  ).toHaveText(`Отрезок ${undirected}`);

  await openObjectCatalog(page);
  await expect(row().locator('.object-row__copy strong')).toHaveText(`${from}${to}`);
  await expect(row()).toContainText('построенный вектор');
  await expect(row()).toContainText(`${from} → ${to}`);
});

/**
 * The sentences about taking a line off the drawing name it too, and by the same rule: the
 * line the teacher is told about must be the line they see in the list they clicked.
 */
test('hide and delete messages name the segment the same way the catalogue does', async ({ page }) => {
  const [c, a] = await pointCentres(page, ['C', 'A']);
  await drawSegment(page, c, a);
  const row = drawnRows(page).first();
  const name = (await row.locator('.object-row__copy strong').innerText()).trim();

  // An undoable loss is announced under the drawing, beside its «Отменить».
  const notice = page.getByTestId('removal-notice');
  await row.locator('..').getByTestId('visibility-toggle').click();
  await expect(notice).toContainText(`Отрезок ${name} скрыт`);

  await row.locator('..').getByTestId('visibility-toggle').click();
  await expect(notice).toContainText(`Отрезок ${name} снова на чертеже`);

  await row.click();
  await page.getByRole('button', { name: 'Удалить отрезок' }).click();
  await expect(notice).toContainText(`Отрезок ${name} удалён`);
});

/**
 * The «Рёбра» group used to be titled by the winding of the face the row was walked out of
 * — DA, B₁B — while the heading that row opens said «Ребро AD». An edge is a row about the
 * edge itself, so the list says what the heading and the list of objects the statement
 * offers say; the three are compared with each other, not with names written down here.
 */
test('an edge is named the same in the catalogue, in the heading and in the list of statement objects', async ({ page }) => {
  const group = page.locator('[data-catalog-group="edges"]');
  await group.locator('.catalog-group__toggle').click();
  const rows = group.locator('.object-row');
  await expect(rows).toHaveCount(12);
  const titles = (await rows.locator('.object-row__copy strong').allInnerTexts()).map((title) => title.trim());

  await rows.first().click();
  const heading = (await page.locator('.context-panel__head strong').innerText()).replace('Ребро ', '').trim();
  expect(heading).toBe(titles[0]);

  // Every edge at once: the statement offers its own list of lines, built by the same rule.
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  const offered = (await page.locator('.statement-picker__group[aria-label="Прямые"] button').allInnerTexts()).map((label) =>
    label.replace('Прямая ', '').trim(),
  );
  for (const title of titles) expect(offered, title).toContain(title);
});
