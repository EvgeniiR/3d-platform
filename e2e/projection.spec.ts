import {
  chooseDrawingTool,
  canvas,
  chooseScale,
  clickScene,
  copyShareLink,
  displaySwitch,
  flatSwitch,
  faceSpot,
  findPointSpot,
  nextFrames,
  openCircleForm,
  openConstructionForm,
  openFigureEditor,
  openObjectCatalog,
  pointDefs,
  revealMeasures,
  sceneSwitch,
  svgTouchCancel,
  svgTouchDrag,
  viewBoxOf,
  waitForScene,
  waitForStoredWork,
  SHOWN_NAME_PATTERN,
  openTaskFields,
  openTaskField,
  fillTaskField,
  openAppearance,
} from './helpers';
import { expect, test } from './fixtures';

/**
 * The detached drawing. Checks what the module does not see: that the drawing reached the screen,
 * that changing the base rebuilds it and that a click on it places the same point
 * as a click on the figure.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
});

async function openProjection(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
}

/** The base picker list: faces and vertices. */
function basePicker(page: import('@playwright/test').Page) {
  return page.getByLabel('Относительно чего строить чертёж');
}

test('a view onto a cube face is a square of four solid lines', async ({ page }) => {
  await openProjection(page);

  // Of the twelve edges four lateral ones converged into points, and the four upper ones lay
  // exactly on the lower ones: a square remains, and not one dashed line under it.
  await expect(page.getByTestId('projection-edge')).toHaveCount(4);
  await expect(page.getByTestId('projection-hidden')).toHaveCount(0);

  // A cube with side 4: all labelled lengths are fours.
  const lengths = await page.getByTestId('projection-length').allTextContents();
  expect(lengths.length).toBeGreaterThan(0);
  expect(new Set(lengths)).toEqual(new Set(['4']));

  // The square's angles are right, and the drawing shows them as such.
  await expect(page.getByTestId('projection-right-angle')).toHaveCount(4);
});

/**
 * Hovering a list row answers the question «which object is this»: the list knows the name,
 * while only the drawing can show it. Checked on the detached drawing — there the hint
 * is drawn in SVG, and a measurement can see it.
 */
test('hovering a list row highlights the object on the drawing', async ({ page }) => {
  await openProjection(page);
  const cues = page.locator('.proj-cue-line');
  await expect(cues).toHaveCount(0);

  const edges = page.locator('[data-catalog-group="edges"]');
  await edges.getByRole('button').first().click();
  const row = edges.locator('.object-row').first();
  await row.hover();
  await expect(cues).toHaveCount(1);

  // Hovering opens nothing: the inspector appears only on a click.
  await expect(page.locator('.column--left .object-inspector')).toHaveCount(0);

  await page.mouse.move(0, 0);
  await expect(cues).toHaveCount(0);
});

test('a statement reference is highlighted on both flat drawings', async ({ page }) => {
  // Fill the mathematical fields directly in the linked statement.
  await openTaskFields(page);
  await fillTaskField(page, 'Первая прямая', ['A', 'B']);
  const token = page.locator('.statement-token--taskField').first();

  await openProjection(page);
  await token.hover();
  await expect(page.locator('.proj-cue-line')).toHaveCount(1);

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await token.hover();
  await expect(page.locator('.net-cut[data-focused="true"], .net-fold[data-focused="true"]')).not.toHaveCount(0);
});

test('context fit controls the projection rather than the 3D scene', async ({ page }) => {
  await openProjection(page);
  const projection = page.getByTestId('projection');
  const fitted = await viewBoxOf(projection);
  await page.getByRole('button', { name: 'Приблизить чертёж' }).click();
  expect(await viewBoxOf(projection)).not.toEqual(fitted);

  const box = await projection.boundingBox();
  if (!box) throw new Error('The drawing is not rendered');
  await projection.dispatchEvent('contextmenu', {
    clientX: box.x + 4,
    clientY: box.y + 4,
    button: 2,
  });
  await page.getByRole('menuitem', { name: 'Вписать чертёж' }).click();
  await expect.poll(() => viewBoxOf(projection)).toEqual(fitted);
});

test('object selection is shared by the projection and the net', { tag: '@smoke' }, async ({ page }) => {
  await openProjection(page);
  const projectedPoint = page.getByTestId('projection-point').nth(1);
  const pointId = await projectedPoint.getAttribute('data-point-id');
  if (!pointId) throw new Error('Projected point has no semantic id');

  await projectedPoint.click({ force: true });
  await expect(projectedPoint.locator('..')).toHaveAttribute('data-selected', 'true');
  await expect(page.locator('.column--left .object-inspector')).toBeVisible();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const netPoint = page.locator(`[data-point-id="${pointId}"]`).first();
  await expect(netPoint.locator('..')).toHaveAttribute('data-selected', 'true');

  await netPoint.click({ button: 'right', force: true });
  await expect(page.getByRole('menu', { name: 'Действия с объектом' })).toBeVisible();
  const contextAction = page.getByRole('menuitem', { name: 'Начать отрезок отсюда' });
  await expect(contextAction).toBeVisible();
  // The keyboard enters the menu on its first entry — today a statement field the
  // vertex fills.
  await expect(page.getByRole('menuitem').first()).toBeFocused();
  await expect(page.getByRole('menuitem', { name: 'Свойства…' })).toBeVisible();
});

/**
 * A right click selects an object the same way as a left one: the menu and the inspector speak of one and
 * the same thing. It is also checked that a menu item still does its job.
 */
test('right click selects the object the menu speaks about', async ({ page }) => {
  await expect(page.locator('.column--left .figure-overview')).toBeVisible();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  await page.getByTestId('net-face').first().click({ button: 'right', force: true });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu).toBeVisible();
  const title = await menu.locator('.scene-context-menu__title').textContent();
  expect(title).toMatch(new RegExp(`^Грань ${SHOWN_NAME_PATTERN}$`));
  // The left inspector speaks about the object the menu put its own name on.
  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'face');
  await expect(inspector.locator('.context-panel__head')).toContainText(title ?? '');

  // The entry does its own work: the centre of this very face appears, and the same
  // entry in the inspector at once offers to take it back.
  await menu.getByRole('menuitem', { name: 'Добавить центр грани' }).click();
  await expect(inspector.getByRole('button', { name: /^Убрать центр грани \(/ })).toBeVisible();
});

/**
 * The last construction is a semantic accelerator, not a stored effect. The second face
 * receives its own ordinary centre action, and one undo removes only that second centre.
 */
test('the first menu entry repeats the last construction on the current face', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const faces = page.getByTestId('net-face');
  await expect(faces).toHaveCount(6);

  await faces.nth(0).click({ button: 'right', force: true });
  let menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await menu.getByRole('menuitem', { name: 'Добавить центр грани' }).click();
  await expect(page.locator('.column--left .object-inspector').getByRole('button', { name: /^Убрать центр грани \(/ })).toBeVisible();
  const pointsAfterFirst = await page.getByTestId('net-point').count();

  await faces.nth(1).click({ button: 'right', force: true });
  menu = page.getByRole('menu', { name: 'Действия с объектом' });
  const repeat = menu.getByRole('menuitem', { name: 'Повторить: центр грани' });
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await expect(menu.getByRole('menuitem').first()).toHaveText('Повторить: центр грани');
  await expect(menu.locator('.scene-context-menu__split').first()).toBeVisible();
  await repeat.click();

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector.getByRole('button', { name: /^Убрать центр грани \(/ })).toBeVisible();
  await expect(page.getByTestId('net-point')).toHaveCount(pointsAfterFirst + 1);
  await page.keyboard.press('Control+z');
  await expect(inspector.getByRole('button', { name: 'Добавить центр грани' })).toBeVisible();
  await expect(page.getByTestId('net-point')).toHaveCount(pointsAfterFirst);
});

/** «Свойства…» is the door between the menu and the inspector, onto the same object. */
test('the menu opens the inspector of the object it names', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await page.getByTestId('net-point').first().click({ button: 'right', force: true });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  const title = await menu.locator('.scene-context-menu__title').textContent();
  expect(title).toMatch(new RegExp(`^Вершина ${SHOWN_NAME_PATTERN}$`));
  await menu.getByRole('menuitem', { name: 'Свойства…' }).click();

  await expect(menu).toHaveCount(0);
  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'point');
  await expect(inspector.locator('.context-panel__head')).toContainText(title ?? '');
});

/**
 * An edge is not deletable, but it is not actionless either: its menu is the menu of a
 * line. Whatever `lineActions` offers a drawn segment — its middle, its continuation past
 * both ends, its thickness — an edge is offered too, in the same order and under its own
 * noun, because what the two share is a presentation and not a construction (D-030).
 * The one thing it is not offered is a way to remove itself: the faces define it.
 */
test('an edge menu offers everything a line offers, and nothing that removes it', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const edge = page.locator('.net-cut, .net-fold').first();
  await edge.click({ button: 'right', force: true });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(new RegExp(`^Ребро ${SHOWN_NAME_PATTERN}$`));
  await expect(menu.getByRole('menuitem')).toHaveText([
    // The statement fields a line fills with both ends stand ahead of the constructions.
    'В условие: Первая прямая (0/2)',
    'В условие: Вторая прямая (0/2)',
    // What a line offers, in the order `lineActions` builds it.
    'Добавить середину',
    'Продолжить прямую',
    'Сделать ребро жирным',
    // What it can do together with another object stands after everything it does alone,
    // in its own group, and each entry ends in the ellipsis of a request to be answered.
    'Построить сечение через эту прямую и точку…',
    'Построить сечение через эту прямую параллельно другой прямой…',
    'Построить пару параллельных сечений через эту и скрещивающуюся с ней прямую…',
    'Построить точку пересечения с другой прямой…',
    'Провести через точку прямую, параллельную этой…',
    'Спроектировать отрезок на плоскость вдоль прямой…',
    'Построить отрезок между этой и другой прямой параллельно прямой…',
    'Свойства…',
  ]);
  // There is one rule here, and it sets off the group of actions over several objects.
  // Nothing destructive stands behind it: the faces define the edge, so there is nothing
  // to delete.
  await expect(menu.locator('.scene-context-menu__split')).toHaveCount(1);
  await expect(menu.locator('[role="menuitem"].btn--danger')).toHaveCount(0);

  // The entry builds the midpoint and at once offers to take it back — through the same
  // entry in the inspector, because the menu and the inspector share one list.
  await menu.getByRole('menuitem', { name: 'Добавить середину' }).click();
  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'edge');
  await expect(inspector.getByRole('button', { name: /^Убрать середину \(/ })).toBeVisible();
  await openAppearance(inspector);
  await expect(inspector.getByRole('button', { name: 'Сделать ребро жирным' })).toBeVisible();
});

/** Destructive entries stand last, behind a rule — not reachable on the way down. */
test('removal stands behind a separator, below every ordinary action', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await page.getByTestId('net-point').first().click({ button: 'right', force: true });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  // Two rules: one above the group of actions over several objects and one above the
  // removal. Below the last rule stands the removal alone, so a hand travelling down the
  // list meets it last.
  const items = menu.getByRole('menuitem');
  await expect(menu.locator('.scene-context-menu__split')).toHaveCount(2);
  await expect(items.last()).toHaveText(/^Удалить вершину$/);
  await expect(menu.locator('.scene-context-menu__split:last-of-type ~ [role="menuitem"]')).toHaveCount(1);
});

test('context-menu deletion cannot bypass the vertex confirmation', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await page.getByTestId('net-point').first().click({ button: 'right', force: true });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await menu.getByRole('menuitem', { name: 'Удалить вершину' }).click();
  await expect(page.getByRole('dialog', { name: /Удалить вершину .+\?/ })).toBeVisible();
});

/**
 * A face centre and a point on a face are different constructions, and each one's button speaks of its own.
 * The main thing is checked: both are removed by the same button that created them, and the second does not place
 * a point at the centre — otherwise two different objects would coincide on the drawing.
 */
test('face constructions are removed by the same button and are not confused with each other', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await page.getByTestId('net-face').first().click({ force: true });
  const inspector = page.locator('.column--left .object-inspector');

  await inspector.getByRole('button', { name: 'Добавить центр грани' }).click();
  await expect(inspector.getByRole('button', { name: /^Убрать центр грани/ })).toBeVisible();

  await inspector.getByRole('button', { name: 'Добавить точку на грани' }).click();
  await expect(inspector.getByRole('button', { name: /^Убрать точку на грани/ })).toBeVisible();

  // Two points, not one: a point on a face stands at a quarter, not at the centre.
  await openObjectCatalog(page);
  const defs = page.getByTestId('point-def');
  await expect(defs).toHaveCount(2);
  await expect(defs.filter({ hasText: 'центр грани' })).toHaveCount(1);
  await expect(defs.filter({ hasText: '1/4' })).toHaveCount(1);

  // Back to the face — through the list: a point now stands at the face centre, and a click on
  // the same place of the drawing would go to it, not to the face.
  const faces = page.locator('[data-catalog-group="faces"]');
  await faces.getByRole('button').first().click();
  await faces.locator('.object-row').first().click();
  await inspector.getByRole('button', { name: /^Убрать центр грани/ }).click();
  await inspector.getByRole('button', { name: /^Убрать точку на грани/ }).click();
  await expect(inspector.getByRole('button', { name: 'Добавить центр грани' })).toBeVisible();
  await openObjectCatalog(page);
  await expect(page.getByTestId('point-def')).toHaveCount(0);
});

test('face inspector toggles existing circles and keeps back controls aligned', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await page.getByTestId('net-face').first().click({ force: true });

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toBeVisible();
  // The area and perimeter of a cube face with edge 4 are exact numbers, not approximations. The inspector
  // gives them on a press: by themselves they do not catch the class's eye.
  await expect(inspector.getByTestId('measure-row')).toHaveCount(0);
  await revealMeasures(inspector);
  await expect(inspector.getByTestId('measure-row')).toHaveText(['Площадь16', 'Периметр16']);
  const build = inspector.getByRole('button', { name: 'Построить вписанную окружность' });
  await build.click();
  const remove = inspector.getByRole('button', { name: 'Убрать вписанную окружность' });
  await expect(remove).toBeVisible();
  await expect(remove).toHaveAttribute('aria-pressed', 'true');
  await remove.click();
  await expect(build).toBeVisible();

  const back = inspector.locator('.context-panel__head .btn').first();
  const alignment = await back.evaluate((button) => {
    const icon = button.querySelector<HTMLElement>('.context-panel__back-icon');
    const label = icon?.nextElementSibling as HTMLElement | null;
    if (!icon || !label) return Number.POSITIVE_INFINITY;
    const iconBox = icon.getBoundingClientRect();
    const labelBox = label.getBoundingClientRect();
    return Math.abs(iconBox.top + iconBox.height / 2 - (labelBox.top + labelBox.height / 2));
  });
  expect(alignment).toBeLessThanOrEqual(1);
});

test('topology edges open a real inspector instead of an unavailable object', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const edge = page.locator('.net-cut, .net-fold').first();
  await edge.click({ force: true });

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toBeVisible();
  await expect(inspector.locator('.context-panel__head')).toContainText('Ребро');
  await expect(inspector).not.toContainText('Объект недоступен');
  await expect(edge).toHaveAttribute('data-selected', 'true');

  // The inspector answers with a size too, when asked: the starting cube's edge is 4.
  await revealMeasures(inspector);
  await expect(inspector.getByTestId('measure-row').first()).toHaveText('Длина4');
});

test('task capture does not replace the inspector with an overlapping circle', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await page.getByTestId('net-face').first().click({ force: true });
  const inspector = page.locator('.column--left .object-inspector');
  const heading = inspector.locator('.context-panel__head strong');
  const faceHeading = await heading.textContent();
  await inspector.getByRole('button', { name: 'Построить вписанную окружность' }).click();

  // Fill the mathematical fields directly in the linked statement.
  await openTaskFields(page);
  await openTaskField(page, 'Первая прямая');
  await expect(page.locator('.capture-bar')).toBeVisible();
  await page.locator('[data-circle-id]').first().click({ force: true });

  await expect(heading).toHaveText(faceHeading ?? '');
  await expect(page.locator('.capture-bar')).toBeVisible();
});

test('a view from a vertex gives a hexagon with three hidden edges', async ({ page }) => {
  await openProjection(page);
  await basePicker(page).selectOption({ label: 'A' });

  // Looking along the diagonal AC₁: twelve edges, three of them covered by the solid.
  await expect(page.getByTestId('projection-hidden')).toHaveCount(3);
  await expect(page.getByTestId('projection-edge')).toHaveCount(9);

  // The global mode applies to the detached drawing too: geometric hiddenness
  // remains known, but at the user's request the lines become solid.
  await expect(page.getByTestId('projection-hidden').locator('.proj-hidden')).toHaveCount(3);
  await (await displaySwitch(page, 'Невидимые линии — штриховые')).click();
  await expect(page.getByTestId('projection-hidden').locator('.proj-hidden')).toHaveCount(0);
});

test('a positive scale a applies to coordinates and dimension labels', async ({ page }) => {
  await openFigureEditor(page, false);
  const scale = page.getByLabel('Единица длины', { exact: true });
  await expect(scale).toHaveValue('plain');
  await chooseScale(page, 'масштаб a');
  await expect(scale).toHaveValue('symbol');
  await openFigureEditor(page);
  await expect(page.locator('.coords thead')).toContainText('x/ay/az/a');

  await openProjection(page);
  const lengths = await page.getByTestId('projection-length').allTextContents();
  expect(new Set(lengths)).toEqual(new Set(['4a']));
  await expect(page.getByTestId('projection-height').first()).toHaveText('4a');

  // The scale is part of the task, not local panel state.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const url = await copyShareLink(page);
  expect(url).toContain('#s=');
  await page.goto(url);
  // The dialog does not arrive at once: hydration first, then the link is parsed. A
  // «visible right now?» check outran it on a slow machine, the click was skipped, and
  // the dialog that surfaced next muted the rest of the test behind its backdrop.
  const incoming = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(incoming).toBeVisible();
  await incoming.getByRole('button', { name: 'Открыть', exact: true }).click();
  await expect(incoming).toHaveCount(0);
  await waitForScene(page);
  await openFigureEditor(page, false);
  await expect(page.getByLabel('Единица длины', { exact: true })).toHaveValue('symbol');
});

test('the unit of length labels the dimensions on the drawing', async ({ page }) => {
  await chooseScale(page, 'см');
  await openFigureEditor(page);
  await expect(page.locator('.coords thead')).toContainText('x, смy, смz, см');

  await openProjection(page);
  const lengths = await page.getByTestId('projection-length').allTextContents();
  // The space between the number and the unit is non-breaking: they must not drift onto separate lines.
  expect(new Set(lengths)).toEqual(new Set(['4\u00a0см']));
});

test('a click on the drawing places a point on a face, like a click on the figure', async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await openProjection(page);

  const box = await page.getByTestId('projection').boundingBox();
  if (!box) throw new Error('The drawing is not drawn');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await expect(pointDefs(page)).toHaveCount(1);
  // A face centre is recognised separately and is called by its own name — the same binding
  // as in 3D: the drawing does not introduce its own mathematics.
  await expect(pointDefs(page).first()).toHaveText(new RegExp(`^центр грани ${SHOWN_NAME_PATTERN}$`));
});

test('a point from the drawing is visible on the figure, and vice versa', async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await openProjection(page);
  await expect(page.getByTestId('projection')).toBeVisible();

  const labels = page.locator('.viewport-labels .scene-label');
  const labelsBefore = await labels.count();
  const box = await page.getByTestId('projection').boundingBox();
  if (!box) throw new Error('The drawing is not drawn');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await expect(pointDefs(page)).toHaveCount(1);
  // The point appeared in the 3D scene too: the label is drawn by the scene, not by the drawing.
  await expect(labels).toHaveCount(labelsBefore + 1);

  // Place it in the scene — the drawing picks it up.
  const before = await page.getByTestId('projection-name').count();
  await clickScene(page, await faceSpot(page));
  await expect(pointDefs(page)).toHaveCount(2);
  expect(await page.getByTestId('projection-name').count()).toBeGreaterThan(before);
});

test.describe('finger gesture', () => {
  test.use({ hasTouch: true });

  /** The centre of a cube projection canvas. */
  async function center(page: import('@playwright/test').Page): Promise<{ x: number; y: number }> {
    const box = await page.getByTestId('projection').boundingBox();
    if (!box) throw new Error('The drawing is not drawn');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  test.beforeEach(async ({ page }) => {
    await chooseDrawingTool(page, 'Поставить точку');
    await openProjection(page);
  });

  test('a deliberate drag pans and does not place a point', async ({ page }) => {
    const projection = page.getByTestId('projection');
    const before = await viewBoxOf(projection);
    await svgTouchDrag(projection, await center(page), 60, 0);

    await expect(pointDefs(page)).toHaveCount(0);
    expect((await viewBoxOf(projection))[0]).not.toBeCloseTo(before[0], 6);
  });

  test('panning starts from zero and does not jump by the threshold amount', async ({ page }) => {
    const projection = page.getByTestId('projection');
    const box = await projection.boundingBox();
    const before = await viewBoxOf(projection);
    if (!box) throw new Error('The drawing is not drawn');

    await svgTouchDrag(projection, await center(page), 15, 0);

    const after = await viewBoxOf(projection);
    const shiftPx = (Math.abs(after[0] - before[0]) / before[2]) * box.width;
    expect(shiftPx).toBeLessThan(2);
  });

  test('an interrupted touch does not leave a gesture hanging', async ({ page }) => {
    await svgTouchCancel(page.getByTestId('projection'), await center(page), 40, 0);
    await svgTouchDrag(page.getByTestId('projection'), await center(page), 0, 0, 1);
    await expect(pointDefs(page)).toHaveCount(1);
  });
});

test('beside the figure the drawing changes while the scene stays in place', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(sceneSwitch(page, 'фигура рядом').locator('input')).toBeChecked();
  await expect(canvas(page)).toBeVisible();
  await expect(page.getByTestId('net')).toBeVisible();

  // One click on the ribbon changes only the drawing: the scene does not blink and does not disappear,
  // and the ribbon highlight tells the truth about what is on screen now.
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(canvas(page)).toBeVisible();
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect(page.getByTestId('net')).toHaveCount(0);

  // The toggle was not reset by switching the drawing — there is no hidden memory in the ribbon any more.
  await sceneSwitch(page, 'фигура рядом').click();
  await expect(canvas(page)).toHaveCount(0);
  await expect(page.getByTestId('projection')).toBeVisible();
});

test('with a figure selected the “figure alongside” toggle is hidden but keeps its place', async ({ page }) => {
  // Its place remains: otherwise the panel would change height and the drawing would jump on
  // every switch of view.
  await expect(sceneSwitch(page, 'фигура рядом')).toBeHidden();
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(sceneSwitch(page, 'фигура рядом')).toBeVisible();
  await page.locator('.center-tabs').getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(sceneSwitch(page, 'фигура рядом')).toBeHidden();
});

test('the cursor shows what will appear on click', { tag: '@mouse' }, async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await openProjection(page);
  await expect(page.getByTestId('projection-preview')).toHaveCount(0);

  const box = await page.getByTestId('projection').boundingBox();
  if (!box) throw new Error('The drawing is not drawn');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // The same function as the click — the highlight cannot diverge from the action.
  await expect(page.getByTestId('projection-preview')).toHaveCount(1);
  await expect(page.getByTestId('projection-preview')).toContainText(/центр/);
});

test('the height toggle removes the distance-to-plane labels', async ({ page }) => {
  await openProjection(page);
  // For the cube the upper base is raised above the drawing plane by exactly 4.
  await expect(page.getByTestId('projection-height').first()).toBeVisible();
  expect(await page.getByTestId('projection-height').first().textContent()).toBe('4');

  await flatSwitch(page, 'высоты', '.proj-panel').click();
  await expect(page.getByTestId('projection-height')).toHaveCount(0);
});

/**
 * Ф10. The base of the drawing could be named only by the list, although a face is
 * already chosen by a click in the figure. The whole road is checked: a right click on a
 * face, the menu entry, the «Проекция» tab open, the drawing built on that very face and
 * the same face marked in the list.
 */
test('“View this face” builds the drawing on the face that was clicked', async ({ page }) => {
  await openProjection(page);
  // The default base is the bottom face: the drawing starts there on its own.
  const defaultBase = await page.getByLabel('Относительно чего строить чертёж').inputValue();
  await page.locator('.center-tabs').getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(page.getByTestId('projection')).toHaveCount(0);

  // The scene finds the spot itself: in «Поставить точку» it promises a point on a face
  // under the pointer, which means a face is there rather than an edge or a vertex.
  await chooseDrawingTool(page, 'Поставить точку');
  const spot = await faceSpot(page);
  await chooseDrawingTool(page, 'Выбор объектов');
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  const title = await menu.locator('.scene-context-menu__title').textContent();
  expect(title).toMatch(/^Грань /);
  const faceName = (title as string).replace('Грань ', '').trim();
  await menu.getByRole('menuitem', { name: 'Смотреть на эту грань' }).click();

  // The tab is on and the drawing is built: a look perpendicular to a face of the cube
  // gives a square of four solid lines with nothing hidden beneath it.
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect(page.getByTestId('projection-edge')).toHaveCount(4);
  await expect(page.getByTestId('projection-hidden')).toHaveCount(0);

  // The list shows the same face under the same name the menu heading used.
  const picker = page.getByLabel('Относительно чего строить чертёж');
  expect(await picker.inputValue()).not.toBe(defaultBase);
  const selected = await picker.evaluate((node) => (node as HTMLSelectElement).selectedOptions[0]?.textContent ?? '');
  expect(selected).toBe(faceName);

  // The right click selected the face, and its inspector offers the same action. The
  // drawing now stands on it, so there is nothing to offer and the entry is gone.
  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'face');
  await expect(inspector.getByRole('button', { name: 'Смотреть на эту грань' })).toHaveCount(0);
});

/** The same door at a vertex: the drawing stands on the look out of it. */
test('“View from this vertex” opens the drawing on that vertex', async ({ page }) => {
  await chooseDrawingTool(page, 'Двигать точки');
  const spot = await findPointSpot(page, 'A');
  await chooseDrawingTool(page, 'Выбор объектов');
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Вершина A');
  await menu.getByRole('menuitem', { name: 'Смотреть из этой вершины' }).click();

  await expect(page.getByTestId('projection')).toBeVisible();
  const picker = page.getByLabel('Относительно чего строить чертёж');
  const selected = await picker.evaluate((node) => (node as HTMLSelectElement).selectedOptions[0]?.textContent ?? '');
  expect(selected).toBe('A');
});

/** The same rule on the detached drawing: a hidden point is not drawn there either. */
test('a hidden point disappears from the detached drawing too', async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await clickScene(page, await faceSpot(page));
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(1);
  const name = ((await page.getByTestId('point-row').locator('strong').textContent()) ?? '').trim();

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const mark = page.getByTestId('projection-name').filter({ hasText: new RegExp(`^${name}$`) });
  await expect(mark).toHaveCount(1);

  await openObjectCatalog(page);
  await page.getByTestId('visibility-toggle').first().click();
  await expect(mark).toHaveCount(0);
  await expect(page.getByTestId('point-row')).toContainText('не на чертеже');
});

test('an edge-on circumcircle remains visible and refuses ambiguous points across face projections', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 60_000));
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption('face-circumcircle');
  await page.getByLabel('Грань для окружности').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Построить окружность' }).click();
  await openObjectCatalog(page);
  await openProjection(page);
  await chooseDrawingTool(page, 'Поставить точку');
  const bases = await basePicker(page)
    .locator('option')
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value).filter((value) => value.startsWith('f:')));
  let collapsed = 0;
  for (const base of bases) {
    await basePicker(page).selectOption(base);
    const contour = page.getByTestId('projection').locator('[data-circle-id]');
    await expect(contour).toHaveCount(1);
    if ((await contour.evaluate((element) => element.tagName.toLowerCase())) !== 'line') continue;
    collapsed += 1;
    const probes = await contour.evaluate((element) => {
      const line = element as SVGLineElement;
      const matrix = line.getScreenCTM();
      if (!matrix) throw new Error('The collapsed circle has no screen transform');
      return [0.025, 0.975].map((share) => {
        const x = line.x1.baseVal.value + (line.x2.baseVal.value - line.x1.baseVal.value) * share;
        const y = line.y1.baseVal.value + (line.y2.baseVal.value - line.y1.baseVal.value) * share;
        const point = new DOMPoint(x, y).matrixTransform(matrix);
        return { x: point.x, y: point.y };
      });
    });
    // Both probes lie beyond the square's outline, away from its existing vertices.
    // A collapsed circle must neither disappear nor invent a depth for a new point.
    for (const probe of probes) {
      await page.mouse.move(probe.x, probe.y);
      await expect(page.getByTestId('projection-preview')).toHaveCount(0);
      await page.mouse.click(probe.x, probe.y);
      await nextFrames(page);
      await expect(page.locator('.toast')).toContainText('Точку на этой окружности нельзя задать точно');
      await expect(pointDefs(page)).toHaveCount(1);
    }
  }
  expect(collapsed).toBe(4);
});

/** A drawn line between two vertices, continued past both of its ends. */
async function continuedLine(page: import('@playwright/test').Page, from: string, to: string): Promise<void> {
  await chooseDrawingTool(page, 'Двигать точки');
  const first = await findPointSpot(page, from);
  const second = await findPointSpot(page, to);
  await chooseDrawingTool(page, 'Строить отрезки');
  await clickScene(page, first);
  await clickScene(page, second);

  await openObjectCatalog(page);
  await page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row').first().click();
  await openAppearance(page.locator('.column--left'));
  await page.getByRole('button', { name: 'Продолжить прямую' }).click();
  await expect(page.locator('.column--left .context-panel__head strong')).toHaveText(/^Прямая /);
}

/**
 * «Прямая AC» is drawn here as a line, not as a segment.
 *
 * The drawing is where a teacher works through the trace method, and its first move is a
 * point beyond an end. Until the dashes reached this drawing, that point stood on it
 * alone, with nothing leading to it — and there was no way to put it here at all.
 */
test('the drawing continues a line past its ends, and the dashes take a press', async ({ page }) => {
  await continuedLine(page, 'A', 'C');
  await openProjection(page);

  const dashes = page.getByTestId('projection-continuation');
  await expect(dashes).toHaveCount(1);
  await expect(dashes.locator('line')).toHaveCount(2);

  // The drawing is fitted to the figure, so the far edge of the dashes runs past the frame:
  // we zoom out, the way a teacher does who wants to see where the line goes.
  await page.getByRole('button', { name: 'Отдалить чертёж' }).click();
  await page.getByRole('button', { name: 'Отдалить чертёж' }).click();

  // Aim at the middle of a dash: right by the end of the line a press would land on the
  // vertex, and past the frame it would miss the drawing altogether. The element's own
  // bounding box is no help here — it knows nothing about the frame.
  await chooseDrawingTool(page, 'Поставить точку');
  const spot = await dashes
    .locator('line')
    .first()
    .evaluate((element) => {
      const line = element as SVGLineElement;
      const matrix = line.getScreenCTM();
      const svg = line.ownerSVGElement;
      if (!matrix || !svg) throw new Error('The continuation is not drawn');
      const share = 0.5;
      const x = line.x1.baseVal.value + (line.x2.baseVal.value - line.x1.baseVal.value) * share;
      const y = line.y1.baseVal.value + (line.y2.baseVal.value - line.y1.baseVal.value) * share;
      const point = new DOMPoint(x, y).matrixTransform(matrix);
      const frame = svg.getBoundingClientRect();
      const inside = point.x > frame.left + 8 && point.x < frame.right - 8 && point.y > frame.top + 8 && point.y < frame.bottom - 8;
      if (!inside) throw new Error('The middle of the dash stayed outside the drawing');
      return { x: point.x, y: point.y };
    });
  await page.mouse.click(spot.x, spot.y);

  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'на прямой' })).toHaveCount(1);
});

/**
 * Two lines in one place: the teacher's own is the one that stays.
 *
 * Looking at the cube along its base, the diagonal AB₁ lands exactly on the edge AB. The
 * place keeps the solid line the visible edge gives it, and the line drawn there keeps
 * its own colour — the catalogue and the drawing may not disagree about what exists.
 */
test('a drawn line that lands on an edge stays on the drawing', async ({ page }) => {
  await chooseDrawingTool(page, 'Двигать точки');
  const a = await findPointSpot(page, 'A');
  const b1 = await findPointSpot(page, 'B1');
  await chooseDrawingTool(page, 'Строить отрезки');
  await clickScene(page, a);
  await clickScene(page, b1);

  await openProjection(page);
  // Four lines of the square: three edges and the drawn line in the fourth one's place.
  await expect(page.getByTestId('projection-edge')).toHaveCount(4);
  await expect(page.locator('[data-testid="projection-edge"] .proj-drawn')).toHaveCount(1);
  await expect(page.getByTestId('projection-hidden')).toHaveCount(0);
});

test('opens a shifted cut in true shape beside the cube and restores the drawing after reload', async ({ page }, testInfo) => {
  await openConstructionForm(page, 'section');
  await page.getByLabel('1-я точка секущей плоскости').selectOption('B');
  await page.getByLabel('2-я точка секущей плоскости').selectOption('D');
  await page.getByLabel('3-я точка секущей плоскости').selectOption('A1');
  await page.getByRole('button', { name: 'Построить сечение' }).click();
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  const inspector = page.locator('.column--left .object-inspector');
  const open = inspector.getByRole('button', { name: 'Вынести на плоскость', exact: true });
  if (testInfo.project.name === 'board') await open.tap();
  else await open.click();

  const projection = page.getByTestId('projection');
  await expect(projection).toHaveAttribute('data-true-shape', 'true');
  await expect(canvas(page)).toBeVisible();
  await expect(projection.getByTestId('projection-name')).toHaveCount(3);
  expect((await projection.getByTestId('projection-name').allTextContents()).sort()).toEqual(['A₁', 'B', 'D']);
  await expect(projection.getByTestId('projection-face')).toHaveCount(0);
  await expect(projection.getByTestId('projection-section-side')).toHaveCount(3);
  await expect(page.locator('.proj-panel').getByRole('checkbox', { name: 'длины', exact: true })).not.toBeChecked();
  await expect(page.locator('.proj-panel').getByRole('checkbox', { name: 'высоты', exact: true })).not.toBeChecked();

  const movement = inspector.getByRole('button', { name: 'Параллельный перенос', exact: true });
  if ((await movement.getAttribute('aria-expanded')) !== 'true') await movement.click();
  const forward = inspector.getByRole('button', { name: 'Перенести плоскость на шаг вперёд' });
  await forward.click();
  await forward.click();
  await expect(projection.getByTestId('projection-section-side')).toHaveCount(6);
  await expect(projection.getByTestId('projection-name')).toHaveCount(0);
  await expect(inspector.getByTestId('measure-row')).toHaveCount(0);

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(projection).toHaveAttribute('data-true-shape', 'true');
  await expect(projection.getByTestId('projection-section-side')).toHaveCount(6);
  const picker = basePicker(page);
  const face = await picker.locator('option[value^="f:"]').first().getAttribute('value');
  await picker.selectOption({ value: face! });
  await expect(projection).not.toHaveAttribute('data-true-shape', 'true');
  await expect(projection.getByTestId('projection-face')).not.toHaveCount(0);
});

test('an auxiliary triangle isolates its vertices and keeps exact lengths opt-in across views and reload', async ({ page }, testInfo) => {
  await openConstructionForm(page, 'segment');
  await page.getByLabel('Первая точка отрезка', { exact: true }).selectOption('B');
  await page.getByLabel('Вторая точка отрезка', { exact: true }).selectOption('A1');
  await page.getByRole('button', { name: 'Построить отрезок', exact: true }).click();
  await openConstructionForm(page, 'polygon');
  await page.getByLabel('Вершина 1', { exact: true }).selectOption('A');
  await page.getByLabel('Вершина 2', { exact: true }).selectOption('B');
  await page.getByLabel('Вершина 3', { exact: true }).selectOption('A1');
  await page.getByRole('button', { name: 'Построить многоугольник', exact: true }).click();
  await openObjectCatalog(page);
  await page.getByTestId('polygon-row').click();
  const inspector = page.locator('.column--left .object-inspector');
  const open = inspector.getByRole('button', { name: 'Вынести на плоскость', exact: true });
  if (testInfo.project.name === 'board') await open.tap();
  else await open.click();

  const projection = page.getByTestId('projection');
  await expect(projection).toHaveAttribute('data-true-shape', 'true');
  await expect(projection.getByTestId('projection-polygon')).toHaveCount(1);
  await expect(projection.getByTestId('projection-name')).toHaveCount(3);
  expect((await projection.getByTestId('projection-name').allTextContents()).sort()).toEqual(['A', 'A₁', 'B']);
  const point = projection.locator('circle[data-point-id="A"]');
  if (testInfo.project.name === 'board') await point.tap();
  else await point.click();
  await expect(inspector).toHaveAttribute('data-inspects', 'point');
  await expect(inspector.locator('.context-panel__head strong')).toHaveText('Вершина A');

  const lengths = page.locator('.proj-panel').getByRole('checkbox', { name: 'длины', exact: true });
  const heights = page.locator('.proj-panel').getByRole('checkbox', { name: 'высоты', exact: true });
  const labels = projection.getByTestId('projection-length');
  const diagonal = labels.filter({ hasText: /^4\s*√2$/ });
  const picker = basePicker(page);
  const triangle = await picker.inputValue();
  const face = await picker.locator('option[value^="f:"]').first().getAttribute('value');
  await expect(lengths).not.toBeChecked();
  await expect(heights).not.toBeChecked();
  await expect(labels).toHaveCount(0);
  await flatSwitch(page, 'длины', '.proj-panel').click();
  await expect(diagonal).toHaveCount(1);
  await flatSwitch(page, 'высоты', '.proj-panel').click();

  await picker.selectOption({ value: face! });
  await expect(lengths).toBeChecked();
  await expect(heights).toBeChecked();
  await flatSwitch(page, 'длины', '.proj-panel').click();
  await flatSwitch(page, 'высоты', '.proj-panel').click();
  await picker.selectOption(triangle);
  await expect(lengths).toBeChecked();
  await expect(heights).toBeChecked();
  await expect(diagonal).toHaveCount(1);

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(projection).toHaveAttribute('data-true-shape', 'true');
  await expect(lengths).toBeChecked();
  await expect(heights).toBeChecked();
  await expect(diagonal).toHaveCount(1);
  await picker.selectOption({ value: face! });
  await expect(lengths).not.toBeChecked();
  await expect(heights).not.toBeChecked();
});
