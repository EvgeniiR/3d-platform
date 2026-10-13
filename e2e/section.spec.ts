import { inspectorAction } from './helpers';
import { expect, test } from './fixtures';
import { canvas, clickScene, findPointSpot, openFigureRoute, openObjectCatalog, waitForScene, waitForStoredWork } from './helpers';
import { createInitialState, reducer, toDocumentState, type AppState } from '../src/app/store';

/** The drawing tabs above the centre column; “Figure” also names a filter in the catalogue. */
const view = (page: import('@playwright/test').Page, name: string) =>
  page.locator('.center-tabs').getByRole('button', { name, exact: true });

/**
 * A section as an object of the scene, end to end.
 *
 * The unit tests own the mathematics — the polygon, its corners' supports and every
 * refusal. What they cannot see is whether the object a teacher builds through the form
 * actually reaches a drawing, leaves it when hidden, and is still there after a reload.
 * The orthographic drawing is the witness: it is SVG, so the section is visible to an
 * assertion, and it is assembled from the very `RenderFigure` the 3D scene draws.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Build the section of the initial cube through A, B and C₁. */
async function buildSection(page: import('@playwright/test').Page): Promise<void> {
  await openFigureRoute(page, 'add');
  await page.locator('.add-object-panel').getByRole('button', { name: 'Сечение', exact: true }).click();
  await page.getByLabel('1-я точка секущей плоскости').selectOption('A');
  await page.getByLabel('2-я точка секущей плоскости').selectOption('B');
  await page.getByLabel('3-я точка секущей плоскости').selectOption('C1');
  await page.getByRole('button', { name: 'Построить сечение' }).click();
}

test('a section is built by the form, lands on the drawing, hides and survives a reload', async ({ page }) => {
  await buildSection(page);

  // The object appeared in the catalogue under its pronounceable name.
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-def')).toHaveText(['сечение ABC₁']);

  // And on the detached drawing: a polygon with a fill and sides.
  await view(page, 'Проекция').click();
  await expect(page.getByTestId('projection-section')).toHaveCount(1);
  await expect(page.locator('[data-testid="projection-section"] .proj-section-fill')).toHaveCount(1);
  // Quadrilateral ABC₁D₁: sides AB and C₁D₁ run along cube edges, and the section does not
  // draw them — two coinciding lines would read as one inexplicably bold one. Two face
  // diagonals remain, each with its own piece of visibility; the one inside the solid is dashed.
  const sides = page.locator('[data-testid="projection-section"] .proj-drawn, [data-testid="projection-section"] .proj-hidden');
  expect(await sides.count()).toBeGreaterThanOrEqual(2);
  expect(await page.getByTestId('projection-section-hidden').count()).toBeGreaterThan(0);

  // “Hide” removes it from the drawing entirely, leaving the row in the catalogue.
  await view(page, 'Фигура').click();
  await openObjectCatalog(page);
  const row = page.locator('.object-row-line', { has: page.getByTestId('section-row') });
  await row.getByTestId('visibility-toggle').click();
  await expect(row).toHaveAttribute('data-hidden', 'true');
  await view(page, 'Проекция').click();
  await expect(page.getByTestId('projection-section')).toHaveCount(0);

  // Bring it back onto the drawing and reload: the section is stored in the document.
  await view(page, 'Фигура').click();
  await openObjectCatalog(page);
  await row.getByTestId('visibility-toggle').click();
  await expect(row).not.toHaveAttribute('data-hidden', 'true');

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-def')).toHaveText(['сечение ABC₁']);
  await view(page, 'Проекция').click();
  await expect(page.getByTestId('projection-section')).toHaveCount(1);
});

test('the form explains a refusal before pressing, rather than building an object with a reason', async ({ page }) => {
  await openFigureRoute(page, 'add');
  await page.locator('.add-object-panel').getByRole('button', { name: 'Сечение', exact: true }).click();
  // While three points are not named, there is nothing to build — and the button says so itself.
  await page.getByLabel('1-я точка секущей плоскости').selectOption('A');
  await page.getByLabel('2-я точка секущей плоскости').selectOption('B');
  await expect(page.getByRole('button', { name: 'Построить сечение' })).toBeDisabled();

  await page.getByLabel('3-я точка секущей плоскости').selectOption('C1');
  await expect(page.getByRole('button', { name: 'Построить сечение' })).toBeEnabled();
  await page.getByRole('button', { name: 'Построить сечение' }).click();

  // Choosing the same plane again — the same object, not a second identical one (D-039).
  await page.getByLabel('1-я точка секущей плоскости').selectOption('C1');
  await page.getByLabel('2-я точка секущей плоскости').selectOption('B');
  await page.getByLabel('3-я точка секущей плоскости').selectOption('A');
  await expect(page.getByTestId('section-refusal')).toHaveText('Такое сечение уже построено.');
  await expect(page.getByRole('button', { name: 'Построить сечение' })).toBeDisabled();
});

/**
 * The middle of the drawn edge AB — the one canvas click these tests need.
 *
 * Measured first, in “Move points”, because the hover probe behind `findPointSpot`
 * recognises a vertex by the grab cursor; the tool goes back to “Select” straight after,
 * and the spot does not move.
 */
async function edgeAB(page: import('@playwright/test').Page): Promise<[number, number]> {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/**
 * Choose the point in the catalogue, start the section from it, and name the edge AB on
 * the drawing.
 *
 * The section through a point and a line is offered on the point itself, and the request
 * it opens is answered by a click on any drawing. So the catalogue supplies the object
 * that is hard to aim at and the canvas supplies the one that is not — which is the route
 * a teacher takes as well. Naming the last object runs the construction: no second press.
 */
async function sectionThroughEdgeAB(
  page: import('@playwright/test').Page,
  spot: readonly [number, number],
  row: () => Promise<void>,
): Promise<void> {
  await openObjectCatalog(page);
  await row();
  await (await inspectorAction(page, 'Построить сечение через эту точку и прямую…')).click();
  await expect(page.locator('.capture-bar')).toContainText('Сечение через точку и прямую');
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');
  await clickScene(page, spot);
}

test('an «edge and point» pair builds a section, and its vertices and sides with one press', async ({ page }) => {
  const spot = await edgeAB(page);
  // A point off edge AB: the midpoint of CC₁, built by the form, without aiming at the drawing.
  await openFigureRoute(page, 'add');
  await page.locator('.add-object-panel').getByRole('button', { name: 'Точка', exact: true }).click();
  await page.getByLabel('Способ задания точки').selectOption('midpoint');
  await page.getByLabel('Первая точка', { exact: true }).selectOption('C');
  await page.getByLabel('Вторая точка', { exact: true }).selectOption('C1');
  await page.getByRole('button', { name: 'Добавить точку', exact: true }).click();

  await sectionThroughEdgeAB(page, spot, async () => {
    await page.locator('[data-catalog-group="aux"] .object-row').first().click();
  });

  /*
   * The construction ran on that very click, and the column is handed the section it
   * built — not the edge and the point that were named for it (D-093).
   *
   * It used to stay on that pair, whose recomputed list answered the finished press
   * “This section has already been constructed”: the words of a refusal at the moment of success, with
   * the object's own leading action nowhere on screen.
   */
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.column--left .several-inspector')).toHaveCount(0);
  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'section');
  await expect(inspector.locator('.context-panel__head strong')).toHaveText('Сечение ABM');
  await expect(page.locator('.center-status')).toContainText('Сечение ABM построено');

  // The object appeared under the same name that the button called it.
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-def')).toHaveText(['сечение ABM']);
  await page.getByTestId('section-row').click();
  await expect(inspector).toHaveAttribute('data-inspects', 'section');

  // The leading action gives letters that can be named aloud, and with one undo step.
  await inspector.getByRole('button', { name: 'Построить вершины и стороны', exact: true }).click();
  await expect(inspector.getByRole('button', { name: 'Вершины и стороны уже построены' })).toBeDisabled();
  await page.getByRole('button', { name: 'К обзору' }).click();
  // Side AB runs along a polyhedron edge and is not drawn as a second line (D-030), so
  // the section has one fewer drawn sides than vertices.
  await expect(page.getByTestId('segment-row')).toHaveCount(3);
  await page.getByLabel('История изменений').getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByTestId('segment-row')).toHaveCount(0);
});

test('a pair refuses in words when the point lies on the line itself', async ({ page }) => {
  const spot = await edgeAB(page);
  await sectionThroughEdgeAB(page, spot, async () => {
    const vertices = page.locator('[data-catalog-group="vertices"]');
    const toggle = vertices.locator('.catalog-group__toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await vertices.locator('.object-row').filter({ hasText: /^A(?!₁)/ }).first().click();
  });

  // The refusal is spoken the moment the last object is named, and it stays beside that
  // very button — both objects are deliberately left chosen (D-069).
  await expect(page.locator('.toast')).toContainText('лежит на этой прямой');
  const build = page.locator('.column--left .several-inspector .object-action-entry')
    .filter({ hasText: 'Построить сечение плоскостью' });
  await expect(build.getByRole('button')).toBeDisabled();
  await expect(build.locator('.hint')).toContainText('лежит на этой прямой');
});

/**
 * The two bridges between a section and its task, through the interface.
 *
 * The unit tests own what is built; what they cannot see is that the press exists on the
 * screen, that a disabled one says why, and that the object and the task afterwards name
 * each other. The refusal in particular lived nowhere before: the panel offered the press
 * for a task about a cylinder and put a cut of the *polyhedron* on the drawing.
 */
async function loadState(page: import('@playwright/test').Page, state: AppState): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const chooser = page.waitForEvent('filechooser');
  await modal.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (await chooser).setFiles({
    name: 'section-bridge.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(toDocumentState(state))),
  });
  await expect(modal).toBeHidden();
  // The imported scene brings its own vertices, and a cylinder has none of the cube's
  // eight: `waitForScene` would either catch the cube before the import landed — passing
  // for the wrong drawing — or wait out its budget for a count this document never has.
  // The drawing is what this wait is for; the objects on it are waited for by the checks.
  await expect(canvas(page)).toBeVisible();
}

const buildFromTask = (page: import('@playwright/test').Page) =>
  page.locator('[data-task-action="add-section"]').getByRole('button', { name: 'Построить сечение на чертеже' });

test('the task field puts the cut on the drawing, and the two then name each other', async ({ page }) => {
  await page.getByLabel('Что найти').selectOption('section');
  const data = page.locator('[data-practice-target="task-data"]');
  const unfold = data.getByRole('button', { name: 'Показать поля' });
  if (await unfold.count()) await unfold.click();
  for (const name of ['A', 'B', 'C1']) {
    await data.getByLabel('Добавить точку: Секущая плоскость').selectOption(name);
  }

  await buildFromTask(page).click();
  await expect(buildFromTask(page)).toBeDisabled();
  await expect(page.locator('[data-task-action="add-section"] .hint')).toContainText('сечение ABC₁');

  // And back the other way: the object says which field of the task asks about it.
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  await expect(page.getByTestId('section-task-field')).toContainText('Секущая плоскость');
});

test('a transverse cut of a cylinder is an object, a circle, with πr² behind the reveal', async ({ page }) => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
  state = reducer(state, { type: 'set-template-param', key: 'r', value: '3' });
  state = reducer(state, { type: 'add-transverse-section', bodyId: state.scene.bodies[0].id });
  await loadState(page, state);

  // It stands in the catalogue like any other section, and its inspector says what it is.
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(1);
  await page.getByTestId('section-row').click();
  const inspector = page.locator('.object-inspector');
  await expect(inspector).toContainText('перпендикулярно оси');

  // A circle has no corners, so the press a polygon gets is replaced by its own.
  await expect(inspector.getByRole('button', { name: 'Построить центр', exact: true })).toBeEnabled();
  await expect(inspector.getByRole('button', { name: 'Построить вершины и стороны' })).toHaveCount(0);

  // And the area is πr², not a sum of triangles — behind the deliberate reveal (D-059).
  await inspector.getByRole('button', { name: /Показать размеры/ }).click();
  await expect(inspector).toContainText('9π');
});
