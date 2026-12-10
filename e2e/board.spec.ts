import { pickRadiusPx } from '../src/input/gesture';
import { faceSpots, pointCentres } from './helpers';
import {
  chooseWalkthroughAction,
  chooseDrawingTool,
  expectDrawingToolState,
  canvas,
  chooseMethod,
  closeDisplayMenu,
  displaySwitch,
  expectMethod,
  findPointSpot,
  libraryButton,
  libraryDialog,
  inspectorAction,
  nextFrames,
  openCircleForm,
  openFigureEditor,
  openFigureRoute,
  openMoreViewSettings,
  openObjectCatalog,
  openTaskFields,
  openViewMenu,
  openWorkPanel,
  openWalkthrough,
  pointDefs,
  taskFieldLabel,
  touchDrag,
  touchFinger,
  touchTap,
  useCoarsePointer,
  vertexInputs,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
  walkthroughEntry,
} from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The platform is used from an interactive board and without a keyboard, so exactly that
 * is checked here: coordinates are visible without hovering, a point can be grabbed by a finger,
 * and undo is available as an on-screen button.
 */

test.use({ hasTouch: true });

async function dragByFinger(page: Page, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  await touchDrag(page, from, dx, dy);
}

test.beforeEach(async ({ page }) => {
  await useCoarsePointer(page);
  await page.goto('/');
  await waitForScene(page);
  expect(
    await page.evaluate(() => ({
      coarse: matchMedia('(pointer: coarse)').matches,
      noHover: matchMedia('(hover: none)').matches,
      touch: navigator.maxTouchPoints > 0,
    })),
  ).toEqual({ coarse: true, noHover: true, touch: true });
  await openFigureEditor(page);
});

test('the left column starts as a compact overview', async ({ page }) => {
  await openFigureRoute(page, 'overview');
  const overview = page.locator('.column--left .figure-overview');
  await expect(page.locator('.column--left [data-figure-route]').first()).toHaveAttribute('data-figure-route', 'overview');
  // Figure and construction summaries stay compact; dimensions and the unit belong to
  // the figure editor, and drawing tools keep their labeled horizontal controls.
  await expect(overview.locator('.overview-card')).toHaveCount(2);
  await expect(overview).toContainText('Объекты и построения');
  await expect(overview).not.toContainText('Быстрый старт');
  await expect(page.locator('.column--left .coords')).toHaveCount(0);
  // A clean board has nothing constructed, so no counter stands there reading zero.
  await expect(overview.locator('.object-counts')).toHaveCount(0);
  await expect(overview).not.toContainText(': 0');
  // Ordinary selection is the primary entry to contextual actions.
  await expect(overview).toContainText('Пока ничего не построено');
  await expect(overview).toContainText('выберите точку, ребро или грань на чертеже');
  await expect(overview.getByRole('combobox', { name: 'Единица длины' })).toHaveCount(0);
  await overview.getByRole('button', { name: 'Изменить фигуру', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Единица длины' })).toBeVisible();
});

test('the toggle shows the coordinates at every point', async ({ page }) => {
  const shown = page.locator('.viewport-labels .scene-label__coords:not([hidden])');
  await expect(shown).toHaveCount(0);

  await (await displaySwitch(page, 'координаты')).click();
  await expect(shown).toHaveCount(8);
  // Written exactly as in the table: parentheses, semicolon, fractions instead of approximations.
  await expect(shown.first()).toHaveText(/^\(-?[\d/√−]+; -?[\d/√−]+; -?[\d/√−]+\)$/);

  await (await displaySwitch(page, 'координаты')).click();
  await expect(shown).toHaveCount(0);
});

test('hovering shows the coordinates in the corner of the scene', async ({ page }) => {
  const readout = page.getByTestId('point-readout');
  await expect(readout).toBeHidden();

  await chooseDrawingTool(page, 'Перенести точку — двигать точки', { exact: true });
  await findPointSpot(page, 'A');

  await expect(readout).toContainText('A');
  await expect(readout).toContainText('(0; 0; 0)');
});

test('a point can be grabbed with a finger, and the coordinates stay visible after release', async ({ page }) => {
  await chooseDrawingTool(page, 'Перенести точку — двигать точки', { exact: true });
  await page.getByRole('button', { name: 'вверх и вниз' }).click();

  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  const before = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));

  await dragByFinger(page, { x: box.x + box.width * spot[0], y: box.y + box.height * spot[1] }, 0, -90);

  const after = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
  expect(after).not.toEqual(before);
  // A finger has no hover, so the coordinates stay shown after the point is released.
  await expect(page.getByTestId('point-readout')).toContainText('A');
});

test('a finger picks up a vertex even when it misses it by a dozen and a half pixels', async ({ page }) => {
  await chooseDrawingTool(page, 'Перенести точку — двигать точки', { exact: true });
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  const before = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));

  // Missing the vertex by 18 px: the hit zone used to be about 14 px on screen,
  // and such a miss rotated the scene instead of moving the point.
  await dragByFinger(page, { x: box.x + box.width * spot[0] + 18, y: box.y + box.height * spot[1] }, 0, -70);

  await expect(page.getByTestId('point-readout')).toContainText('A');
  const after = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
  expect(after).not.toEqual(before);
});

test('a finger dragged past the canvas edge does not cause an abrupt jump', async ({ page }) => {
  await chooseDrawingTool(page, 'Перенести точку — двигать точки', { exact: true });
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');

  // Fifty equal steps to the right, far past the canvas edge: the same as with a mouse.
  await touchDrag(page, { x: box.x + box.width * spot[0], y: box.y + box.height * spot[1] }, 600, 0, 50);

  const after = await vertexInputs(page).evaluateAll((nodes) =>
    nodes.map((node) => Number((node as HTMLInputElement).value)).filter((value) => Number.isFinite(value)),
  );
  // The cube takes four units: the point went away but stayed within reasonable limits.
  expect(Math.max(...after.map(Math.abs))).toBeLessThan(40);

  // And the whole drag is still undone by one press.
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('button', { name: 'Отменить' })).toBeDisabled();
});

test('a finger tap on a face places a point even though the finger trembles', { tag: '@smoke' }, async ({ page }) => {
  await chooseDrawingTool(page, 'Поставить точку');
  await openObjectCatalog(page);

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  const from = { x: box.x + box.width * 0.45, y: box.y + box.height * 0.45 };

  // Eight pixels is ordinary finger jitter on a board. With a mouse threshold such a tap
  // went into a camera rotation and did nothing.
  await touchTap(page, from, 6, 5);

  await expect(page.getByTestId('point-def')).toHaveCount(1);
});

test('undo and redo work with on-screen buttons', async ({ page }) => {
  await chooseDrawingTool(page, 'Перенести точку — двигать точки', { exact: true });
  const undo = page.getByRole('button', { name: 'Отменить' });
  const redo = page.getByRole('button', { name: 'Вернуть' });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();

  const before = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  await dragByFinger(page, { x: box.x + box.width * spot[0], y: box.y + box.height * spot[1] }, 70, 40);

  await expect(undo).toBeEnabled();
  await undo.click();
  expect(await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value))).toEqual(before);

  await expect(redo).toBeEnabled();
  await redo.click();
  expect(await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value))).not.toEqual(before);
});

/**
 * The state in which the platform meets a teacher. Checked as a whole, not piecewise:
 * exactly here lived two findings of the manual review — a switched-on wait for task data and
 * an unfinished polyhedron presented as a failure. No test of an individual function
 * saw them, because each one began with "first choose a task type".
 */
test('the first visit and a reload both give a neutral workspace', { tag: '@smoke' }, async ({ page }) => {
  for (const stage of ['first visit', 'reload'] as const) {
    // Opening from scratch, not over the state left by the shared beforeEach.
    if (stage === 'first visit') await page.goto('/');
    else await page.reload();
    await waitForScene(page);
    // The tool is “Select”: a click on the drawing inspects an object, and does not build.
    await expectDrawingToolState(page, 'Выбрать — выбор объектов', true, { exact: true });
    await expect(page.getByRole('button', { name: 'Рисовать поверх', exact: true }), stage).toBeVisible();
    await expect(page.locator('.scene-ink'), stage).toHaveCount(0);
    // Nobody awaits anything from the teacher: neither a pick of task data nor a repair of the figure.
    await expect(page.locator('.capture-bar'), stage).toHaveCount(0);
    const view = await openViewMenu(page);
    await openMoreViewSettings(page);
    for (const label of ['Оси', 'Сетка']) {
      await expect(view.locator('label.switch').filter({ hasText: label }).locator('input'), stage).not.toBeChecked();
    }
    await closeDisplayMenu(page);
    await expect(page.locator('.center-status'), stage).not.toContainText('Ошибка');
    await expect(page.locator('.center-status'), stage).not.toContainText('Вершин');
    await expect(page.getByRole('tab', { name: 'Построение', exact: true }), stage).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#work-problem'), stage).toBeHidden();
    // The construction panel opens at its overview.
    await expect(page.locator('.column--left [data-figure-route]').first(), stage).toHaveAttribute('data-figure-route', 'overview');
    // And the solution is not shown before it is asked for.
    await expect(page.locator('.answer__value'), stage).toHaveCount(0);
    await expectMethod(page, 'synthetic');
    await expect(page.locator('.step'), stage).toHaveCount(0);
    await expect(walkthroughEntry(page), stage).toBeDisabled();
    const variants = page.getByRole('button', { name: 'Варианты задачи', exact: true });
    await expect(variants, stage).toHaveCount(0);
    await expect(page.locator('.task-variants .hint'), stage).toHaveCount(0);
  }
});

/**
 * The object menu at an interactive board.
 *
 * There is no right button here, so a long press opens the same menu. Half a second is not
 * measured by a pause: the assertion about the menu repeats itself while the finger is held, and
 * waits exactly as long as this machine needs.
 */

/** Where a vertex stands on the canvas: the scene answers by itself, in the move mode. */
async function vertexAt(page: Page, name: string): Promise<{ x: number; y: number }> {
  await chooseDrawingTool(page, 'Перенести точку — двигать точки', { exact: true });
  const spot = await findPointSpot(page, name);
  await chooseDrawingTool(page, 'Выбрать — выбор объектов', { exact: true });
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  return { x: box.x + box.width * spot[0], y: box.y + box.height * spot[1] };
}

/**
 * An action over several objects, start to finish, with a finger alone.
 *
 * At a board there is no Ctrl and no keyboard to hold it with, so the whole route has to
 * live on the screen: the object's own inspector offers the action, the request bar says
 * what is still missing, and a tap on the next drawing names it. A slip of the finger is
 * the ordinary case there, and it must not throw the started construction away.
 */
test('an action over several objects is started and finished by finger alone', async ({ page }) => {
  await useCoarsePointer(page);
  await chooseDrawingTool(page, 'Перенести точку — двигать точки', { exact: true });
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  const b1 = await findPointSpot(page, 'B1');
  await chooseDrawingTool(page, 'Выбрать — выбор объектов', { exact: true });
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Scene canvas has no bounds');
  const at = (one: readonly [number, number], two: readonly [number, number]) => ({
    x: box.x + (box.width * (one[0] + two[0])) / 2,
    y: box.y + (box.height * (one[1] + two[1])) / 2,
  });
  const finger = await touchFinger(page);
  const tap = async (spot: { x: number; y: number }) => {
    await finger.down(spot);
    await finger.up();
  };

  await tap(at(a, b));
  // The first object chosen already says that actions over several objects exist.
  const group = page.locator('.column--left [data-action-group="find"]');
  await expect(group.locator('h4')).toHaveText('Задать задачу');
  const question = group.getByRole('button', { name: 'Найти угол с другой прямой…', exact: true });
  await expect(question).toBeVisible();
  expect((await question.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await question.tap();
  await expect(page.locator('.capture-bar')).toContainText('Найти угол с другой прямой');
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');

  // A miss keeps the first line and the explicit capture alive.
  await tap({ x: box.x + 12, y: box.y + box.height - 12 });
  await expect(page.locator('.toast')).toContainText('Объект не выбран. Нажмите на объект на чертеже или остановите выбор.');
  await expect(page.locator('.capture-bar')).toContainText('Укажите вторую прямую');
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'edge');

  await tap(at(b, b1));
  // Naming the last object runs the action itself — there is no second press to find.
  await openWorkPanel(page, 'construction');
  const several = page.locator('.column--left [data-inspects="several"]');
  await expect(several.locator('.several-inspector__objects li')).toHaveCount(2);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await openTaskFields(page);
  for (const [label, names, prose] of [
    ['Первая прямая', ['A', 'B'], 'AB'],
    ['Вторая прямая', ['B', 'B₁'], 'BB₁'],
  ] as const) {
    const field = page.locator('.question-field:visible').filter({ has: page.getByText(label, { exact: true }) });
    await expect(field.locator('.question-field__value')).toHaveText(prose);
    await expect(taskFieldLabel(page, label)).toHaveText(prose);
    await field.getByRole('button', { name: `Изменить поле «${label}»`, exact: true }).tap();
    await expect(field.locator('.chip')).toHaveCount(names.length);
    for (const name of names) {
      const remove = field.getByRole('button', { name: `Убрать точку ${name} из поля «${label}»`, exact: true });
      await expect(remove).toBeVisible();
      expect((await remove.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await field.getByRole('button', { name: `Убрать точку ${names[0]} из поля «${label}»`, exact: true }).tap();
    await expect(field.locator('.chip')).toHaveCount(1);
    await expect(field.locator('.slot__count')).toHaveText('1/2');
    await expect(walkthroughEntry(page)).toBeDisabled();
    // Clear the remaining endpoint before restoring the original ordered line by visible names.
    await field.getByRole('button', { name: `Очистить поле «${label}»`, exact: true }).tap();
    await field.getByRole('button', { name: `Выбрать по имени: ${label}`, exact: true }).tap();
    for (const name of names) {
      await field
        .locator('.question-operand-picker')
        .getByRole('button', { name: `Точка ${name}`, exact: true })
        .tap();
    }
    await expect(field.locator('.slot__count')).toHaveText('2/2');
    await expect(field.locator('.chip')).toHaveCount(2);
    await expect(taskFieldLabel(page, label)).toHaveText(prose);
  }
});

const objectMenu = (page: Page) => page.getByRole('menu', { name: 'Действия с объектом' });

test('a long press on a vertex opens a menu with its name', async ({ page }) => {
  await useCoarsePointer(page);
  const at = await vertexAt(page, 'A');

  const finger = await touchFinger(page);
  await finger.down(at);
  const menu = objectMenu(page);
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Вершина A');
  await finger.up();

  // The same touch did not also become a tap: the menu stayed rather than closing after it.
  await expect(menu).toBeVisible();
  // And the menu knows about the object the same as a right click: the inspector is open on it.
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'point');

  // The items are sized for a finger: with a coarse pointer the target is no lower than 48 px.
  const heights = await menu.getByRole('menuitem').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(48);
});

test('a moved finger rotates the scene and does not open the menu', async ({ page }) => {
  const at = await vertexAt(page, 'A');
  const label = () => page.locator('.viewport-labels .scene-label').filter({ has: page.locator('.scene-label__name', { hasText: /^A$/ }) });
  const before = await label().boundingBox();
  if (!before) throw new Error('The label of point A was not found');

  const finger = await touchFinger(page);
  await finger.down(at);
  await finger.moveTo({ x: at.x + 70, y: at.y + 20 });
  // The finger is still on the glass. The hold is waited out in scene frames, not by a measured
  // pause: forty-five frames take longer than half a second on any machine, and on a slow one
  // longer by as many times as it is slower.
  await nextFrames(page, 45);
  await expect(objectMenu(page)).toHaveCount(0);
  await finger.up();

  // The scene rotated: the vertex label moved together with the camera.
  const after = await label().boundingBox();
  if (!after) throw new Error('The label of point A was not found');
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(20);
  await expect(objectMenu(page)).toHaveCount(0);
});

test('a menu item chosen by touch takes effect', async ({ page }) => {
  // A finger searches a wider neighbourhood than the mouse used for hover previews.
  // Choose a real face interior clear of every projected cube edge, including dashed ones.
  const vertices = await pointCentres(page, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
  await chooseDrawingTool(page, 'Поставить точку');
  const candidates = await faceSpots(page);
  const box = (await canvas(page).boundingBox())!;
  const edges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const clearance = ([x, y]: readonly number[]) =>
    Math.min(
      ...edges.map(([i, j]) => {
        const [ax, ay] = vertices[i],
          [bx, by] = vertices[j];
        const dx = (bx - ax) * box.width,
          dy = (by - ay) * box.height;
        const px = (x - ax) * box.width,
          py = (y - ay) * box.height;
        const along = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
        return Math.hypot(px - along * dx, py - along * dy);
      }),
    );
  candidates.sort((a, b) => clearance(b) - clearance(a));
  expect(candidates.length).toBeGreaterThan(0);
  expect(clearance(candidates[0]), 'the face interior lies outside the finger edge-picking radius').toBeGreaterThan(pickRadiusPx('touch'));
  const at = { x: box.x + box.width * candidates[0][0], y: box.y + box.height * candidates[0][1] };
  await chooseDrawingTool(page, 'Выбрать — выбор объектов', { exact: true });

  const finger = await touchFinger(page);
  await finger.down(at);
  const menu = objectMenu(page);
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Грань /);
  await finger.up();

  const place = menu.getByRole('menuitem', { name: 'Поставить точку здесь' });
  await place.tap();
  await expect(menu).toHaveCount(0);

  // The tool did not change, and exactly one point appeared.
  await expectDrawingToolState(page, 'Выбрать — выбор объектов', true, { exact: true });
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('Tasks starts with useful content and resumes the whole prepared board after reload', async ({ page }) => {
  await useCoarsePointer(page);
  await page.goto('/');
  await waitForScene(page);
  await libraryButton(page).tap();
  const dialog = libraryDialog(page);
  await expect(dialog.getByRole('tab', { name: 'Задачник', exact: true })).toHaveAttribute('aria-selected', 'true');
  const firstTask = dialog.locator('.library-item').first();
  const title = await firstTask.locator('.library-item__title').innerText();
  await firstTask.tap();
  await expect(page.getByLabel('Название задачи')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Открыть копию', exact: true }).tap();
  await expect(dialog).toHaveCount(0);
  await expectDrawingToolState(page, 'Выбрать — выбор объектов', true, { exact: true });
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.getByLabel('Название задачи')).toHaveValue('');
  // The dialog closes before the task transition commits; an old nonempty title is not readiness.
  await expect(page.getByLabel('Название задачи')).toHaveAttribute('placeholder', title);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('');
  await expect(page.getByLabel('Название задачи')).toHaveAttribute('placeholder', title);
  await expectDrawingToolState(page, 'Выбрать — выбор объектов', true, { exact: true });
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await libraryButton(page).tap();
  await expect(dialog.getByRole('tab', { name: 'Мои задачи', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.locator('.current-work')).toContainText(title);
  await dialog.getByRole('button', { name: 'Продолжить работу', exact: true }).tap();
  await expect(dialog).toHaveCount(0);
});

/** Review the entire initial board, including the optional introduction, before authoring. */
test('first welcome, skip, and reload leave the whole board neutral', async ({ page }) => {
  await page.evaluate(() => localStorage.removeItem('stereometry.help-welcome.dismissed'));
  await page.goto('/');
  await waitForScene(page, false);
  const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
  await expect(welcome).toBeVisible();
  // An invitation nobody asked for must not open with the refusal already highlighted.
  await expect(welcome).toBeFocused();
  const choices = welcome.locator('.welcome-actions');
  await expect(choices.getByRole('button', { name: 'Начать знакомство', exact: true })).toBeInViewport({ ratio: 1 });
  await choices.getByRole('button', { name: 'Сразу к работе', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
  await page.reload();
  await waitForScene(page, false);
  await expect(welcome).toHaveCount(0);
  await expectDrawingToolState(page, 'Выбрать — выбор объектов', true, { exact: true });
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.column--left [data-figure-route]').first()).toHaveAttribute('data-figure-route', 'overview');
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
  // «More» is folded: the rarely used commands are one press away, not on the first screen.
  await expect(page.getByRole('button', { name: 'Ещё', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.topbar__panel')).toBeHidden();
});

test('blocked preference storage still permits the first welcome to be skipped for the session', async ({ page }) => {
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key) {
      if (key === 'stereometry.help-welcome.dismissed') throw new Error('blocked');
      return get.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (key === 'stereometry.help-welcome.dismissed') throw new Error('blocked');
      set.call(this, key, value);
    };
  });
  await page.goto('/');
  await waitForScene(page, false);
  await page.getByRole('button', { name: 'Сразу к работе', exact: true }).tap();
  await page.getByRole('button', { name: 'Справка', exact: true }).tap();
  await page.getByRole('button', { name: 'Закрыть', exact: true }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('circle tools are usable by touch and resume without an active construction tool', async ({ page }) => {
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption('face-incircle');
  await page.getByLabel('Грань для окружности').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Построить окружность', exact: true }).tap();
  await openObjectCatalog(page);
  await page.getByTestId('circle-row').tap();
  const inspector = page.locator('.object-inspector');
  const contacts = inspector.getByRole('button', { name: 'Построить точки касания', exact: true });
  const radii = inspector.getByRole('button', { name: 'Провести радиусы к точкам касания', exact: true });
  for (const control of [contacts, radii]) {
    const box = await control.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(40);
    expect(box?.height).toBeGreaterThanOrEqual(40);
  }
  await contacts.tap();
  await radii.tap();
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(5);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);
  await page.getByRole('button', { name: 'Проекция', exact: true }).tap();
  await chooseDrawingTool(page, 'Поставить точку', { tap: true });
  const at = await page.getByTestId('projection-circle').evaluate((element) => {
    const ellipse = element as SVGGraphicsElement;
    const attr = (name: string) => Number(ellipse.getAttribute(name));
    const position = new DOMPoint(
      attr('cx') + attr('rx') * Math.cos(Math.PI / 6),
      attr('cy') + attr('ry') * Math.sin(Math.PI / 6),
    ).matrixTransform(ellipse.getScreenCTM()!);
    return { x: position.x, y: position.y };
  });
  await page.touchscreen.tap(at.x, at.y);
  await expect(pointDefs(page)).toHaveCount(6);
  await expect(pointDefs(page).last()).toContainText('окружности');
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
  await page.reload();
  await waitForScene(page);
  await expectDrawingToolState(page, 'Выбрать — выбор объектов', true, { exact: true });
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.getByTestId('projection-circle')).toHaveCount(1);
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(6);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);
});

test(
  'the classroom board switches prepared methods with visible controls and reloads the chosen explanation',
  { tag: '@smoke' },
  async ({ page }) => {
    if (test.info().project.name === 'chromium') test.setTimeout(Math.max(test.info().timeout, 90_000));
    await useCoarsePointer(page);
    await page.goto('/');
    await waitForScene(page);
    await libraryButton(page).tap();
    const library = libraryDialog(page);
    await library.getByRole('tab', { name: 'Задачник', exact: true }).tap();
    await library.getByRole('button', { name: 'Готовые задачи', exact: true }).tap();
    await library.locator('.library-item').filter({ hasText: 'Куб: расстояние от A до плоскости BDC₁' }).tap();
    await library.getByRole('button', { name: 'Открыть копию', exact: true }).tap();
    await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute(
      'placeholder',
      'Куб: расстояние от A до плоскости BDC₁',
    );
    await chooseMethod(page, 'volume');
    const card = await openWalkthrough(page, { tap: true });
    // Solved, the choice is one line on the card; the list stands behind “Change”.
    await expect(card.locator('.method-line')).toContainText('Метод объёмов');
    await expect(card.getByRole('group', { name: 'Метод решения', exact: true })).toHaveCount(0);
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    // Saving an open walkthrough resumes it on reload, without choosing a work panel.
    const reopened = walkthroughCard(page);
    await expect(reopened.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible({ timeout: 30_000 });
    await expectMethod(page, 'volume');
    await expect(page.locator('.answer__value')).toHaveCount(0);
    // The same checked walkthrough resumes; no step or answer has been revealed yet.
    await reopened.getByRole('button', { name: 'Показать первый шаг', exact: true }).tap();
    await reopened.getByRole('button', { name: 'Показать ответ', exact: true }).tap();
    await expect(reopened.getByRole('checkbox', { name: 'Следить за ответом', exact: true })).toBeEnabled();
    const methods = reopened.getByRole('group', { name: 'Метод решения', exact: true });
    const change = reopened.getByRole('button', { name: /^Метод решения:/ });
    expect((await change.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await change.tap();
    for (const row of await reopened.locator('.method-option').all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await methods
      .locator('.method-option')
      .filter({ has: page.locator('input[value="coordinate"]') })
      .tap();
    await expect(reopened.locator('.answer__value')).toHaveCount(0);
    await expect(reopened.locator('.step')).toHaveCount(0);
    await expect(reopened.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();
    await reopened.getByRole('button', { name: 'Показать первый шаг', exact: true }).tap();
    await expect(reopened.locator('.step')).toHaveCount(1);
    await chooseWalkthroughAction(page, 'Вернуться к задаче', { exact: true, tap: true });
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    await expectMethod(page, 'coordinate');
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await expect(page.locator('.step')).toHaveCount(0);
    await expect(page.locator('.capture-bar')).toHaveCount(0);
    await expectDrawingToolState(page, 'Выбрать — выбор объектов', true, { exact: true });
    const resumed = await openWalkthrough(page, { tap: true });
    await expect(resumed.locator('.step')).toHaveCount(1);
    await expect(resumed.locator('.answer__value')).toHaveCount(0);
  },
);

test('a polygon image takes a center from the drawing and a negative factor by touch', async ({ page }) => {
  await openFigureRoute(page, 'add');
  await page.locator('[data-add-choice="polygon"]').tap();
  for (const [index, ref] of ['A', 'B', 'C'].entries()) {
    await page.getByLabel(`Вершина ${index + 1}`, { exact: true }).selectOption(ref);
  }
  await page.getByRole('button', { name: 'Построить многоугольник', exact: true }).tap();

  await openObjectCatalog(page);
  const polygons = page.getByTestId('polygon-row');
  await expect(polygons).toHaveCount(1);
  await polygons.first().tap();
  const inspector = page.locator('.column--left [data-inspects="polygon"]');
  await inspector.getByRole('button', { name: 'Показать размеры', exact: true }).tap();
  const area = inspector
    .getByTestId('measure-row')
    .filter({ has: page.getByText('Площадь', { exact: true }) })
    .locator('dd');
  await expect(area).toHaveText('8');

  await (await inspectorAction(page, 'Построить образ…')).tap();
  const form = inspector.getByRole('region', { name: 'Построение образа', exact: true });
  await form.getByLabel('Преобразование', { exact: true }).selectOption('homothety');
  const [spot] = await pointCentres(page, ['A']);
  await form.getByRole('button', { name: 'На чертеже', exact: true }).tap();
  await expect(page.locator('.capture-bar')).toContainText('Центр преобразования');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  await page.touchscreen.tap(box.x + box.width * spot[0], box.y + box.height * spot[1]);
  await expect(form.getByLabel('Центр преобразования', { exact: true })).toHaveValue('A');
  await form.getByRole('button', { name: '−2', exact: true }).tap();
  await form.getByRole('button', { name: 'Построить образ', exact: true }).tap();

  await expect(form).toHaveCount(0);
  await expect(inspector.locator('.context-panel__head')).not.toContainText('ABC');
  await expect(inspector.getByTestId('measure-list')).toHaveCount(0);
  await inspector.getByRole('button', { name: 'Показать размеры', exact: true }).tap();
  await expect(area).toHaveText('32');

  await page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true }).tap();
  await openObjectCatalog(page);
  await expect(polygons).toHaveCount(1);
  await expect(page.getByTestId('point-row')).toHaveCount(0);
});
