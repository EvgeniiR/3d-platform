import {
  chooseDrawingTool,
  expectDrawingToolState,
  openConstructionForm,
  openStatementEditor,
  addPointByCoords,
  canvas,
  clickScene,
  closeDisplayMenu,
  copyShareLink,
  displaySwitch,
  findPointSpot,
  openBodyForm,
  openFigureEditor,
  openObjectCatalog,
  pointDefs,
  previewAt,
  waitForScene,
  openTaskFields,
  openTaskField,
  taskFieldLabel,
  taskFieldToken,
  openWalkthrough,
  walkthroughCard,
  walkthroughEntry,
  exitWalkthrough,
} from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';

const ROUND_BODY_PROBES: readonly [number, number][] = [
  [0.5, 0.5],
  [0.55, 0.5],
  [0.45, 0.5],
  [0.5, 0.42],
  [0.5, 0.58],
  [0.6, 0.44],
  [0.4, 0.56],
  [0.6, 0.56],
  [0.4, 0.44],
];

async function findRoundBodyPreview(
  page: Parameters<typeof canvas>[0],
  probes: readonly [number, number][] = ROUND_BODY_PROBES,
): Promise<{
  spot: [number, number];
  label: string;
  surface: string;
}> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not visible');
  for (const spot of probes) {
    const label = await previewAt(page, spot, box);
    const surface = await canvas(page).getAttribute('data-hovered-body-surface');
    if (label && surface) return { spot, label, surface };
  }
  throw new Error('No round-solid surface preview was found');
}

/**
 * A place on the outline of a round solid.
 *
 * Inside a filled face a click goes to the nearest fill, while the outline is a thin target and
 * wins at any depth (D-073). Where it runs, the scene itself knows: it names the
 * surface of the solid under the pointer. Requires the “Place point” mode.
 */
async function bodyOutlineSpot(page: Page, fy = 0.5): Promise<[number, number]> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not visible');
  for (let fx = 0.52; fx < 0.95; fx += 0.01) {
    await previewAt(page, [fx, fy], box);
    if (await canvas(page).getAttribute('data-hovered-body-surface')) return [fx, fy];
  }
  throw new Error('The outline of a round solid was not found');
}

/**
 * Round solids: cylinder, cone and sphere.
 *
 * The solid itself lives in WebGL, and there are no pixels to check. This checks what is visible
 * from outside: a blank builds a solid, not an empty scene; a solid assembled from scene points
 * names itself by its definition; an inscribed sphere does not complain; and all of this survives
 * a link.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page);
});

test('a cone blank gives a solid and no vertices', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cone');
  // A cone has no vertices, and the stage does not invent them for the sake of a non-empty hull.
  await expect(page.locator('.coords tbody tr')).toHaveCount(0);

  await openObjectCatalog(page);
  await expect(page.getByTestId('body-def')).toHaveText(['конус с вершиной S и центром основания O, радиус 2']);
  await expect(page.locator('.object-row__error')).toHaveCount(0);
});

test('round-solid vertices start a separate polyhedron explicitly', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');

  await expect(page.getByRole('heading', { name: 'Параметры круглого тела' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Вершины отдельного многогранника' })).toBeVisible();
  await expect(page.getByText(/Вершины в этой таблице относятся к отдельному многограннику/)).toBeVisible();
  await expect(page.getByRole('button', { name: '+ вершина многогранника' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Начать отдельный многогранник' }).click();
  await expect(page.locator('.coords tbody tr')).toHaveCount(1);
  // What the table does is read on request, from the "?" of its heading.
  await expect(page.getByText(/Эти вершины построят отдельный многогранник/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Пояснение: Вершины отдельного многогранника', exact: true }).click();
  await expect(page.getByText(/Эти вершины построят отдельный многогранник/)).toBeVisible();
  await expect(page.getByRole('button', { name: '+ вершина многогранника' })).toBeVisible();

  await openObjectCatalog(page);
  await expect(page.getByTestId('body-def')).toHaveCount(1);
});

test('round solids preview the snapped surface in point and segment modes', async ({ page }) => {
  const expectedSurfaces: Record<string, RegExp> = {
    cylinder: /^body-1:(base|top|side)$/,
    cone: /^body-1:(base|side)$/,
    sphere: /^body-1:sphere$/,
  };

  for (const template of ['cylinder', 'cone', 'sphere'] as const) {
    await page.getByLabel('Заготовка фигуры').selectOption(template);
    await chooseDrawingTool(page, 'Поставить точку');
    const pointPreview = await findRoundBodyPreview(page);
    expect(pointPreview.label).toMatch(/^\(.+; .+; .+\)$/);
    expect(pointPreview.surface).toMatch(expectedSurfaces[template]);

    await chooseDrawingTool(page, 'Построить отрезок');
    const segmentPreview = await findRoundBodyPreview(page);
    expect(segmentPreview.label).toMatch(/^\(.+; .+; .+\)$/);
    expect(segmentPreview.surface).toMatch(expectedSurfaces[template]);
  }

  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await chooseDrawingTool(page, 'Поставить точку');
  const preview = await findRoundBodyPreview(page);
  await clickScene(page, preview.spot);
  await openObjectCatalog(page);
  await expect(page.getByTestId('point-def').filter({ hasText: /поверхности|основании/ })).toHaveCount(1);
});

/**
 * The menu of a round solid acts on the surface it was opened on: the point appears
 * where the pointer was, the tool stays “Select”, and one Ctrl+Z takes it back.
 */
test('“Place point here” places a point on the surface of a round solid', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('sphere');
  await openObjectCatalog(page);
  await chooseDrawingTool(page, 'Поставить точку');
  // Not the very middle of the outline: the sphere's centre stands there, and the click would go to the point.
  const preview = await findRoundBodyPreview(page, ROUND_BODY_PROBES.slice(1));

  await chooseDrawingTool(page, 'Выбор объектов');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not visible');
  await page.mouse.click(box.x + box.width * preview.spot[0], box.y + box.height * preview.spot[1], { button: 'right' });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Шар');
  await menu.getByRole('menuitem', { name: 'Поставить точку здесь' }).click();

  await expectDrawingToolState(page, 'Выбор объектов', true);
  await openObjectCatalog(page);
  // The point is described by the sphere itself: “on the sphere …” or, at a pole, “top point of the sphere …”.
  const onSphere = page.getByTestId('point-def').filter({ hasText: 'шар' });
  await expect(onSphere).toHaveCount(1);

  await page.keyboard.press('Control+z');
  await expect(onSphere).toHaveCount(0);
});

test('a sphere is built from a scene point and stays inscribed when the size changes', async ({ page }) => {
  await addPointByCoords(page, '2', '2', '2');

  await openBodyForm(page);
  await page.getByLabel('Вид тела').selectOption('sphere');
  await page.getByLabel('Центр').selectOption({ label: 'M' });
  await page.getByLabel('Способ задания радиуса').selectOption('to-point');
  await page.getByLabel('Точка на поверхности').selectOption({ label: 'A' });
  await page.getByRole('button', { name: 'Построить тело' }).click();

  await openObjectCatalog(page);
  await expect(page.getByTestId('body-def')).toHaveText(['шар с центром M, описанный около куба ABCDA₁B₁C₁D₁']);
  await expect(page.locator('.object-row__error')).toHaveCount(0);

  // The radius is a definition, not a number, so it follows the cube. The centre M is a typed point and stays
  // where it was: the sphere is no longer circumscribed, and the name stops saying so instead of keeping a false relation.
  await openFigureEditor(page);
  await page.getByLabel('Длина ребра', { exact: true }).fill('8');
  await openObjectCatalog(page);
  await expect(page.getByTestId('body-def')).toHaveText(['шар с центром M, радиус MA']);
  await expect(page.locator('.object-row__error')).toHaveCount(0);
});

test('a sphere inside a cube keeps its whole outline both on the scene and on the detached drawing', async ({ page }) => {
  await addPointByCoords(page, '2', '2', '2');

  await openBodyForm(page);
  await page.getByLabel('Вид тела').selectOption('sphere');
  await page.getByLabel('Центр').selectOption({ label: 'M' });
  await page.getByLabel('Радиус тела').fill('2');
  await page.getByRole('button', { name: 'Построить тело' }).click();

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection-body')).toHaveCount(1);
  // The sphere's silhouette is a conceptual outline the cube's faces do not dash: one solid circle.
  // This view looks along the equator axis. Its projection would overlap the outline,
  // so the equator is omitted.
  await expect(page.getByTestId('projection-body-hidden')).toHaveCount(0);
  await expect(page.getByTestId('projection-body-arc')).toHaveCount(1);
});

test('a round body supplies transverse and axial projection bases with its complete givens', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();

  // The solid has its own base: it has no faces and no vertices, but it has two views.
  const base = page.locator('.proj-panel select').first();
  await expect(base.locator('option')).toHaveText([
    'цилиндр OO₁ радиуса 2, высота равна 5: перпендикулярно оси',
    'цилиндр OO₁ радиуса 2, высота равна 5: вдоль оси',
  ]);
  // Seen perpendicular to the axis, a cylinder is a rectangle: two generatrices and two bases seen edge-on.
  await expect(page.getByTestId('projection-body')).toHaveCount(1);
  await expect(page.locator('.proj-empty')).toHaveCount(0);

  // A cylinder's net is a rectangle and two bases, not a refusal.
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-solid-rect')).toHaveCount(1);
  await expect(page.getByTestId('net-solid-circle')).toHaveCount(2);
  await expect(page.locator('.net-empty')).toHaveCount(0);
});

test('an unavailable sphere net does not take half of the scene area', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('sphere');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  await expect(page.locator('.flat-unavailable')).toContainText(/шара|сфер/i);
  await expect(page.locator('.center-views')).toHaveClass(/center-views--figure/);
  await expect(page.locator('.net-panel')).toHaveCount(0);
  await expect(canvas(page)).toBeVisible();
});

test('a round-solid net pairs conventional symbols with exact values', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  await expect(page.getByTestId('net-solid-measure')).toHaveText(['2πr = 4π', 'h = 5']);
});

test('a straight segment on a developable solid piece gets one exact net label', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const rect = page.getByTestId('net-solid-rect');
  const box = await rect.boundingBox();
  if (!box) throw new Error('The cylinder side net is not visible');

  await chooseDrawingTool(page, 'Строить отрезки');
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.25);
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.75);

  const measurement = page.getByTestId('net-drawn-length');
  await expect(measurement).toHaveCount(1);
  await expect(measurement).not.toHaveText('');
  await expect(measurement).not.toContainText('≈');
  const drawnParts = await page.locator('.net-drawn').count();
  expect(drawnParts).toBeGreaterThan(0);

  // Visibility does not propagate from an endpoint to its dependent segment (D-055).
  // The hidden marker still supplies the exact surface chart used to place the line.
  await expect(page.getByTestId('net-point')).toHaveCount(2);
  await openObjectCatalog(page);
  await page
    .locator('[data-catalog-group="aux"] .object-row-line')
    .filter({ hasText: 'боковой поверхности' })
    .getByTestId('visibility-toggle')
    .first()
    .click();
  await expect(page.getByTestId('net-point')).toHaveCount(1);
  await expect(page.locator('.net-drawn')).toHaveCount(drawnParts);
  await expect(measurement).toHaveCount(1);
});

test('surface points can be created on the projection and the net', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openObjectCatalog(page);
  await chooseDrawingTool(page, 'Поставить точку');

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const projected = page.getByTestId('projection-body');
  const projectionBox = await projected.boundingBox();
  if (!projectionBox) throw new Error('The projected cylinder is not visible');
  await page.mouse.click(projectionBox.x + projectionBox.width * 0.6, projectionBox.y + projectionBox.height * 0.5);
  // O and O1 are template anchors; the third entry is the new dependent surface point.
  await expect(page.getByTestId('point-def')).toHaveCount(3);
  await expect(page.getByTestId('point-def').filter({ hasText: 'боковой поверхности' })).toHaveCount(1);

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-point')).toHaveCount(1);
  const rect = page.getByTestId('net-solid-rect');
  const netBox = await rect.boundingBox();
  if (!netBox) throw new Error('The cylinder net is not visible');
  await page.mouse.click(netBox.x + netBox.width * 0.25, netBox.y + netBox.height * 0.65);
  await expect(page.getByTestId('point-def')).toHaveCount(4);
  await expect(page.getByTestId('net-point')).toHaveCount(2);
  await expect(page.getByTestId('point-def').filter({ hasText: 'угол' })).toHaveCount(2);
});

/**
 * A point dividing a generatrix 1 : 2 is a common statement and must be placeable by a
 * click. It must also survive the definition-to-chart conversion onto the net.
 */
test('a click places a 1-to-2 generatrix point and carries it onto the net', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openObjectCatalog(page);
  await chooseDrawingTool(page, 'Поставить точку');

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const projected = page.getByTestId('projection-body');
  const box = await projected.boundingBox();
  if (!box) throw new Error('The projected cylinder is not visible');
  // The SVG frame includes the projected caps, so one fixed screen fraction is not a
  // stable mathematical share when the workspace aspect ratio changes. Probe the visible
  // generatrix through the UI and undo any point whose displayed definition is not 1 : 2.
  const definitions = page.getByTestId('point-def');
  const before = await definitions.count();
  const wanted = definitions.filter({ hasText: '1 : 2 по образующей' });
  for (let offset = 0; offset <= 0.2 && (await wanted.count()) === 0; offset += 0.02) {
    const probes = offset === 0 ? [0.6] : [0.6 - offset, 0.6 + offset];
    for (const fy of probes) {
      await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * fy);
      if ((await wanted.count()) > 0) break;
      if ((await definitions.count()) > before) {
        await page.keyboard.press('Control+z');
        await expect(definitions).toHaveCount(before);
      }
    }
  }
  await expect(wanted).toHaveCount(1);

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-point')).toHaveCount(1);
});

test('volume and total surface area solve the selected round solid', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cone');
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('solid-volume');
  // Choose the body through the linked field in the statement.
  await openTaskFields(page);
  await (await openTaskField(page, 'Тело')).getByRole('combobox').selectOption({ index: 1 });
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value')).toContainText('20,944');

  await exitWalkthrough(page);
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('solid-surface-area');
  const confirm = page.getByRole('dialog', { name: 'Изменить тип задачи?' });
  await confirm.getByRole('button', { name: 'Заменить условие и данные' }).click();
  await openTaskFields(page);
  await (await openTaskField(page, 'Тело')).getByRole('combobox').selectOption({ index: 1 });
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value')).toContainText('46,4024');
});

test('replacing a sole round-solid template keeps its volume task ready', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('solid-volume');

  for (const [templateId, bodyWord] of [
    ['cylinder', 'цилиндр'],
    ['cone', 'конус'],
    ['sphere', 'шар'],
  ] as const) {
    await openFigureEditor(page, false);
    if ((await page.getByLabel('Заготовка фигуры').inputValue()) !== templateId) {
      await page.getByLabel('Заготовка фигуры').selectOption(templateId);
      // The task data names the solid that is leaving, so the replacement is asked about first.
      await page.getByRole('dialog', { name: 'Это другая фигура' }).getByRole('button', { name: 'Собрать заново' }).click();
    }

    await openTaskFields(page);
    const bodyRow = page.locator('.question-field:visible').filter({ has: page.getByText('Тело', { exact: true }) });
    const editBody = bodyRow.getByRole('button', { name: 'Изменить поле «Тело»', exact: true });
    if (await editBody.isVisible()) await editBody.click();
    await expect(page.getByLabel('Тело', { exact: true })).toHaveValue(/^body-/);
    await expect(walkthroughEntry(page)).toBeEnabled();
    await expect(page.locator('.capture-bar')).toHaveCount(0);
    await expect(page.locator('.statement-editor')).toContainText(bodyWord);
    await expect(page.locator('.statement-editor')).not.toContainText('тело не выбрано');
  }
});

test('the scene statement with a solid begins with the solid itself', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cone');

  // Not «the figure is not set»: the figure is set, it is just not a polyhedron.
  const statement = page.locator('.statement-editor');
  await expect(statement).toContainText('конус с вершиной S');
  await expect(statement).not.toContainText('фигура не задана');
});

test('a click on a solid inserts it into the statement', async ({ page }) => {
  // A cube with an inscribed sphere: the starting statement speaks of a polyhedron and does not
  // name the sphere — so any text that appears can come only from the click.
  await addPointByCoords(page, '2', '2', '2');
  await openBodyForm(page);
  await page.getByLabel('Вид тела').selectOption('sphere');
  await page.getByLabel('Центр').selectOption({ label: 'M' });
  await page.getByLabel('Радиус тела').fill('2');
  await page.getByRole('button', { name: 'Построить тело' }).click();

  const statement = page.locator('.statement-editor');
  await expect(statement).not.toContainText('шар с центром M');

  // The fill of the inscribed sphere stands behind the cube's face, and a click into it goes to the nearest
  // fill — the face itself. The sphere is named by its outline: the cube does not cover it (D-073).
  await chooseDrawingTool(page, 'Поставить точку');
  const spot = await bodyOutlineSpot(page);
  await chooseDrawingTool(page, 'Выбрать');

  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре', exact: true }).click();
  await expect(page.locator('.capture-bar')).toContainText('Выберите точку, линию, грань или тело на любом чертеже');
  await clickScene(page, spot);

  await expect(page.locator('.statement-token--body')).toHaveCount(1);
  await expect(statement).toContainText('шар с центром M');
});

test('a transverse cylinder section produces a circle with pi in its exact area', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openObjectCatalog(page);
  await page.getByTestId('body-row').click();
  // The cut is an object of the drawing first (D-092); the task is stated from it by the
  // same press a section of the polyhedron offers.
  await page.getByRole('button', { name: 'Построить поперечное сечение' }).click();
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  await page.locator('.column--left .object-inspector').getByRole('button', { name: 'Найти площадь этого сечения' }).click();

  await openTaskFields(page);
  await expect(taskFieldToken(page, 'Рассекаемое тело')).toContainText('цилиндр');
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Секущая плоскость')).toHaveText(/^([A-Z][₀-₉]*){3}$/);
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();

  // Radius 2 gives area 4π; retain the exact value beside its decimal approximation.
  await expect(page.locator('.answer__value')).toContainText('12,5664');
  // The geometric explanation belongs to the revealed steps, separate from the answer.
  await page.getByRole('button', { name: 'Показать все шаги' }).click();
  await expect(walkthroughCard(page)).toContainText('Плоскость, параллельная основаниям');
  await expect(walkthroughCard(page)).toContainText('Сечение — круг');
});

test('catalogue body hover highlights the body on the projection', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openObjectCatalog(page);
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();

  await page.getByTestId('body-row').hover();
  await expect(page.getByTestId('projection-body')).toHaveAttribute('data-focused', 'true');
});

test('a solid survives a link', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openObjectCatalog(page);
  const before = await page.getByTestId('body-def').allTextContents();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const url = await copyShareLink(page);
  await page.goto(url);
  const dialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Открыть', exact: true }).click();
  // Not `waitForScene`: it waits for the eight vertices of the starting cube, and a cylinder has none at all.
  await expect(canvas(page)).toBeVisible();

  await openObjectCatalog(page);
  await expect(page.getByTestId('body-def')).toHaveText(before);
});

test('a sphere has poles: exact points that are removed by the same button', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('sphere');
  await openObjectCatalog(page);
  await page.getByTestId('body-row').click();

  const inspector = page.locator('.column--left .object-inspector');
  await inspector.getByRole('button', { name: 'Добавить верхнюю точку' }).click();
  // A construction either exists or not: the button offers to remove, not to create a duplicate.
  await expect(inspector.getByRole('button', { name: /^Убрать верхнюю точку/ })).toBeVisible();

  // The point names itself by its definition, not as «a point on a sphere». Next to it in the list
  // stands the centre O — a sphere blank has it from the very start.
  await openObjectCatalog(page);
  await expect(page.getByTestId('point-def').filter({ hasText: 'верхняя точка' })).toHaveCount(1);

  await page.getByTestId('body-row').click();
  await inspector.getByRole('button', { name: /^Убрать верхнюю точку/ }).click();
  await expect(inspector.getByRole('button', { name: 'Добавить верхнюю точку' })).toBeVisible();
});

test('a cylinder axis is drawn with one button and removed by it too', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openObjectCatalog(page);
  await page.getByTestId('body-row').click();

  const inspector = page.locator('.column--left .object-inspector');
  await inspector.getByRole('button', { name: /^Провести ось/ }).click();
  await expect(inspector.getByRole('button', { name: 'Убрать ось' })).toBeVisible();

  await openObjectCatalog(page);
  await expect(page.getByTestId('segment-row')).toHaveCount(1);

  await page.getByTestId('body-row').click();
  await inspector.getByRole('button', { name: 'Убрать ось' }).click();
  await expect(inspector.getByRole('button', { name: /^Провести ось/ })).toBeVisible();
});

test('an axial section of a cylinder is an object, and gives its own four letters', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openObjectCatalog(page);
  await page.getByTestId('body-row').click();

  const inspector = page.locator('.column--left .object-inspector');
  await inspector.getByRole('button', { name: 'Построить осевое сечение' }).click();
  // The column is handed the section it built, as after every other route to a section
  // (D-093) — its properties, not the body's, are what the teacher looks at next.
  await expect(inspector).toHaveAttribute('data-inspects', 'section');
  await inspector.getByRole('button', { name: 'Параллельный перенос', exact: true }).click();
  await expect(page.getByTestId('section-shift-refusal')).toContainText('только у сечения, перпендикулярного оси');
  // The body's own toggle turned into the way back, one selection away.
  await openObjectCatalog(page);
  await page.getByTestId('body-row').click();
  await expect(inspector.getByRole('button', { name: 'Убрать осевое сечение' })).toBeVisible();
  await expect
    .poll(() =>
      inspector
        .locator('.object-inspector__body > .btn')
        .evaluateAll((buttons) => buttons.every((button) => button.scrollWidth <= button.clientWidth + 1)),
    )
    .toBe(true);

  // The press builds the object, not a set of loose lines: one rim point names the plane
  // and nothing is drawn until the letters are asked for — by the object's own press.
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(1);
  await expect(page.getByTestId('segment-row')).toHaveCount(0);
  await page.getByTestId('section-row').click();
  await inspector.getByRole('button', { name: 'Построить вершины и стороны' }).click();

  // The rectangle the retired command used to materialise directly: four rim points and
  // four sides, in one undoable step.
  await openObjectCatalog(page);
  await expect(page.getByTestId('point-def').filter({ hasText: /окружности .* основания/ })).toHaveCount(4);
  await expect(page.getByTestId('segment-row')).toHaveCount(4);

  // Removing the cut removes the object. Its letters are ordinary points and lines now, so
  // they stay — and the status line says so rather than letting the drawing look unchanged.
  await page.getByTestId('body-row').click();
  await inspector.getByRole('button', { name: 'Убрать осевое сечение' }).click();
  await expect(page.getByTestId('removal-notice')).toContainText('вершины и стороны остались');
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(0);
  await expect(page.getByTestId('segment-row')).toHaveCount(4);
});

test('a recognized cube centre is semantic and cannot be duplicated', async ({ page }) => {
  await page.locator('.column--left .context-panel__head .btn').first().click();
  await page.getByRole('button', { name: 'Добавить построение', exact: true }).click();
  await openConstructionForm(page, 'point');
  await page.getByLabel('Способ задания точки').selectOption('polyhedron-center');

  await expect(page.getByText('центр симметрии многогранника', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Добавить точку', exact: true }).click();
  await expect(page.getByText(/Центр уже построен:/)).toBeVisible();

  await openObjectCatalog(page);
  await expect(page.getByTestId('point-def').filter({ hasText: 'центр симметрии многогранника' })).toHaveCount(1);
});

/**
 * The sphere's centre stands exactly in the middle of its outline, so the most natural click — on
 * the middle of the sphere — goes to the point, not to the solid. There must be a path from the point to the solid:
 * otherwise the sphere's inspector with its poles is unreachable from where a person pressed.
 */
test('a click on the middle of a sphere gives its centre, and there is a path from the centre to the solid', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('sphere');
  await clickScene(page, [0.5, 0.5]);

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector.locator('.context-panel__head')).toContainText('Точка O');
  await inspector.getByRole('button', { name: 'Открыть шар' }).click();

  await expect(inspector.locator('.context-panel__head')).toContainText('Шар');
  await expect(inspector.getByRole('button', { name: 'Добавить верхнюю точку' })).toBeVisible();
});

test('a click on the sphere itself selects the solid', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('sphere');
  await clickScene(page, [0.5, 0.62]);

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector.locator('.context-panel__head')).toContainText('Шар');
});

test('deleting a point that a construction depends on asks first', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openObjectCatalog(page);
  await page.getByTestId('body-row').click();

  const inspector = page.locator('.column--left .object-inspector');
  await inspector.getByRole('button', { name: /^Добавить точку на окружности основания/ }).click();
  await inspector.getByRole('button', { name: /^Провести ось/ }).click();

  // The base centre holds the solid, the axis and the circle point: it cannot be carried off silently.
  await openObjectCatalog(page);
  await page
    .locator('[data-catalog-group="aux"] .object-row, [data-catalog-group="vertices"] .object-row')
    .filter({ hasText: 'O' })
    .first()
    .click();
  await inspector.getByRole('button', { name: /^Удалить точку/ }).click();

  const dialog = page.getByRole('dialog', { name: /^Удалить точку O\?$/ });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Вместе с ней исчезнет');
  await expect(dialog).toContainText('цилиндр');
});

/**
 * Picking by what is drawn (D-073).
 *
 * A thin target — a line, a point, the outline of a solid — is picked at any depth: it is drawn
 * where one aims. Fills compete by depth: the nearest one covers the rest.
 * None of these rules is checked in a unit test — there is neither a ray nor a camera there.
 */

/** A sphere centred at a new point M: a cube of edge 4 stands in the scene from the very start. */
async function addSphere(page: Page, centre: [string, string, string], radius: string): Promise<void> {
  await addPointByCoords(page, ...centre);
  await openBodyForm(page);
  await page.getByLabel('Вид тела').selectOption('sphere');
  await page.getByLabel('Центр').selectOption({ label: 'M' });
  await page.getByLabel('Радиус тела').fill(radius);
  await page.getByRole('button', { name: 'Построить тело' }).click();
}

/** Screen positions of vertices are found by their labels — by the same device as the segment checks. */
async function vertexSpots(page: Page, names: string[]): Promise<[number, number][]> {
  await chooseDrawingTool(page, 'Перенести точку');
  const spots: [number, number][] = [];
  for (const name of names) spots.push(await findPointSpot(page, name));
  return spots;
}

test('a point is placed on a segment drawn inside a sphere', async ({ page }) => {
  await addSphere(page, ['2', '2', '2'], '2');

  const [a, c1] = await vertexSpots(page, ['A', 'C1']);
  await chooseDrawingTool(page, 'Построить отрезок');
  await clickScene(page, a);
  await clickScene(page, c1);

  // A third of the diagonal from A lies inside the inscribed sphere, and in front of it stand both the sphere's
  // surface and the cube's face. The segment is drawn through both of them — so it is also picked.
  await chooseDrawingTool(page, 'Поставить точку');
  await clickScene(page, [a[0] + (c1[0] - a[0]) / 3, a[1] + (c1[1] - a[1]) / 3]);

  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'AC₁' })).toHaveCount(1);
  await expect(pointDefs(page).filter({ hasText: /сфере|на грани/ })).toHaveCount(0);
});

test('a sphere in front of a polyhedron wins over the face behind it', async ({ page }) => {
  // The sphere's centre is moved out of the cube along the view — towards the viewer. On screen the sphere
  // therefore stands where the cube does, but nearer than it.
  await addSphere(page, ['3.535', '-0.181', '3.373'], '1.5');
  await chooseDrawingTool(page, 'Поставить точку');

  // Behind the spot stands the cube's face: the hidden solid reveals it. A line within the pick radius
  // of the spot would answer instead of the face (an edge is found by its distance on the screen,
  // dashed or not), so the spot is taken among the probes where only the face stands behind the sphere.
  const body = page.locator('.object-row-line').filter({ has: page.getByTestId('body-row') });
  await openObjectCatalog(page);
  let spot: [number, number] | null = null;
  for (const probe of ROUND_BODY_PROBES) {
    if (!(await previewAt(page, probe)) || !(await canvas(page).getAttribute('data-hovered-body-surface'))) continue;
    await body.getByTestId('visibility-toggle').click();
    const behind = await previewAt(page, probe);
    await body.getByTestId('visibility-toggle').click();
    if (/ по /.test(behind ?? '')) {
      spot = probe;
      break;
    }
  }
  expect(spot, 'a probe with only the cube face behind the sphere').not.toBeNull();
  await body.getByTestId('visibility-toggle').click();
  expect(await previewAt(page, spot!)).toMatch(/ по /);

  // The sphere returned and won: it is nearer, and the click goes to it, not to the face behind it.
  await body.getByTestId('visibility-toggle').click();
  await clickScene(page, spot!);
  await expect(pointDefs(page).filter({ hasText: /шар|сфер/ })).toHaveCount(1);
  await expect(pointDefs(page).filter({ hasText: 'на грани' })).toHaveCount(0);
});

test("removing the fill leaves the solid's outline and makes it selectable", async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('sphere');
  await chooseDrawingTool(page, 'Поставить точку');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not visible');

  // Where the outline runs, the scene itself knows: with a fill it promises a point inside the disc
  // and stays silent outside. The boundary between «promises» and «stays silent» is the outline.
  let inside = 0.5;
  let outside = 0.99;
  for (let step = 0; step < 7; step += 1) {
    const middle = (inside + outside) / 2;
    if (await previewAt(page, [middle, 0.5], box)) inside = middle;
    else outside = middle;
  }
  const outline: [number, number] = [inside, 0.5];
  const within: [number, number] = [(0.5 + inside) / 2, 0.5];
  expect(await previewAt(page, within, box)).not.toBeNull();

  await (await displaySwitch(page, 'Заливка поверхностей')).click();
  await closeDisplayMenu(page);

  // No fill — the inside of the outline stopped being a click area, the outline itself remained.
  expect(await previewAt(page, within, box)).toBeNull();
  await clickScene(page, within);
  await openObjectCatalog(page);
  // The catalogue keeps only the blank's single centre O: a click past the drawing created no point.
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(pointDefs(page).filter({ hasText: /сфер|шар/ })).toHaveCount(0);
  expect(await previewAt(page, outline, box)).not.toBeNull();

  // And the solid in wireframe is picked precisely by its outline.
  await chooseDrawingTool(page, 'Выбрать');
  await clickScene(page, outline);
  await expect(page.locator('.column--left .object-inspector .context-panel__head')).toContainText('Шар');
});
