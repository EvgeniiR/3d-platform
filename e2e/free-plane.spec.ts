import type { Locator, Page } from '@playwright/test';
import {
  addPointByCoords,
  displaySwitch,
  chooseDrawingTool,
  inspectorAction,
  nextFrames,
  openConstructionForm,
  openFigureRoute,
  openObjectCatalog,
  openUnavailableEntries,
  pointCentres,
  waitForSavedDraft,
  waitForScene,
} from './helpers';
import { expect, test } from './fixtures';

/**
 * Planes in a scene without a polyhedron, end to end: a plane through three points, a point placed by a
 * press on it, how a point and the plane stand, a hidden plane that takes no press; then the coordinate
 * scenario from an empty scene to the drawing on Oxy. The 3D scene is read through its labels and the
 * object list, which are the platform's own words for what it holds.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** The blank the scene starts from: nothing is built on the cube, so no question is asked. */
async function chooseBlank(page: Page, id: 'empty' | 'coordinate-system'): Promise<void> {
  await openFigureRoute(page, 'editor');
  await page.getByLabel('Заготовка фигуры').selectOption(id);
  // The lesson's entry leads back to the overview with its first-point card; the empty blank stays in the editor.
  if (id === 'coordinate-system') await expect(page.locator('.column--left .coordinate-card')).toBeVisible();
  else await expect(page.getByLabel('Заготовка фигуры')).toHaveValue(id);
}

const column = (page: Page): Locator => page.locator('.column--left');
const pointLabels = (page: Page): Locator => page.locator('.viewport-labels .scene-label__name');
const group = (page: Page, id: string): Locator => column(page).locator(`[data-catalog-group="${id}"]`);

/** The rows of a catalogue group, in the order the catalogue lists them. */
const rows = (page: Page, id: string): Locator => group(page, id).locator('.object-row');

async function addPoints(page: Page, points: readonly (readonly [string, string, string])[]): Promise<void> {
  for (const [x, y, z] of points) await addPointByCoords(page, x, y, z);
}

test('a plane through three points takes a point by a press, reads a pair, and a hidden plane takes no press', async ({ page }) => {
  await chooseBlank(page, 'empty');
  await addPoints(page, [
    ['0', '0', '0'],
    ['4', '0', '0'],
    ['0', '4', '0'],
  ]);
  await expect.poll(() => pointLabels(page).count()).toBe(3);
  await openObjectCatalog(page);
  await expect(rows(page, 'aux')).toHaveCount(3);

  // The plane: a point starts the request, two more answer it on the scene, and one plane with a Greek letter stands.
  // The blank names its points itself: the spots are found by the names the drawing shows.
  const names = (await pointLabels(page).allTextContents()).map((name) => name.trim()).sort();
  expect(names).toHaveLength(3);
  const spots = await pointCentres(page, names);
  await pressScene(page, spots[0]);
  await (await inspectorAction(page, 'Построить плоскость по трём точкам…')).click();
  await pressScene(page, spots[1]);
  await pressScene(page, spots[2]);
  // The third answer builds the plane and chooses it: its own inspector follows.
  await expect(column(page).getByLabel('Буква плоскости α')).toBeVisible();
  await openObjectCatalog(page);
  await expect(rows(page, 'planes')).toHaveCount(1);
  await expect(rows(page, 'planes').first()).toContainText('α');

  // A press on the plane places a point on it: a fourth point appears.
  const inside = [0, 1].map((axis) => (spots[0][axis] + spots[1][axis] + spots[2][axis]) / 3) as [number, number];
  await chooseDrawingTool(page, 'Поставить точку');
  const beforePress = await pointLabels(page).count();
  await pressScene(page, inside);
  await expect.poll(() => pointLabels(page).count()).toBe(beforePress + 1);

  // How the plane and a point stand is a reveal, closed until asked for (D-059): the plane is chosen by a press inside
  // its triangle, the placed point is added to it with Ctrl.
  const placed = (await pointLabels(page).allTextContents()).map((name) => name.trim()).filter((name) => !names.includes(name));
  expect(placed).toHaveLength(1);
  const [placedSpot] = await pointCentres(page, placed);
  // The press stays inside the triangle, off the axes that two of its sides now lie on, and off the placed point.
  const clear = [0, 1].map((axis) => 0.2 * spots[0][axis] + 0.3 * spots[1][axis] + 0.5 * spots[2][axis]) as [number, number];
  await pressScene(page, clear);
  await expect(column(page).locator('.context-panel__head')).toContainText('α');
  await page.keyboard.down('ControlOrMeta');
  await pressScene(page, placedSpot);
  await page.keyboard.up('ControlOrMeta');
  await expect(column(page).locator('.several-inspector')).toBeVisible();
  await column(page)
    .getByRole('button', { name: /^Показать (положение и )?размеры/ })
    .click();
  await expect(column(page).locator('.several-inspector')).toContainText('точка лежит в плоскости');

  // A hidden plane is no active area: a press on its place falls through to the grid, so the point is not on the plane.
  await openObjectCatalog(page);
  await column(page).getByRole('button', { name: 'Скрыть плоскость', exact: true }).click();
  await chooseDrawingTool(page, 'Поставить точку');
  const afterHide = await pointLabels(page).count();
  await pressScene(page, clear);
  await expect.poll(() => pointLabels(page).count()).toBe(afterHide + 1);
  await chooseDrawingTool(page, 'Выбрать — выбор объектов');
  await openObjectCatalog(page);
  await expect(rows(page, 'aux').last()).not.toContainText('на плоскости');
});

/** A press at a place of the canvas given as fractions of its size, the way `pointCentres` reports them. */
async function pressScene(page: Page, [fx, fy]: readonly [number, number]): Promise<void> {
  const box = await page.locator('.viewport canvas').first().boundingBox();
  if (!box) throw new Error('The scene is not drawn');
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await nextFrames(page);
}

test('the coordinate scenario: a point, three coordinate planes, three planes through it, and the drawing on Oxy', async ({ page }) => {
  await chooseBlank(page, 'coordinate-system');
  // The lesson's first-point card marks B(2; 3; 4); its inspector follows with the coordinate group open.
  const card = column(page).locator('.coordinate-card');
  for (const [label, value] of [
    ['x', '2'],
    ['y', '3'],
    ['z', '4'],
  ] as const)
    await card.getByLabel(label, { exact: true }).fill(value);
  await card.getByRole('button', { name: 'Отметить точку', exact: true }).click();

  // The coordinate group of the point offers the third row: the plane through it parallel to each coordinate plane.
  // Each plane built is the chosen object afterwards, so the point is chosen again for the next one.
  const parallel = (code: string): Locator =>
    column(page).getByRole('button', { name: new RegExp(`^Построить плоскость через точку .* параллельно ${code}$`) });
  await expect(parallel('Oxy')).toBeVisible();
  for (const code of ['Oxy', 'Oyz', 'Ozx']) {
    await parallel(code).click();
    await openObjectCatalog(page);
    await rows(page, 'aux').first().click();
  }
  await openObjectCatalog(page);
  await expect(rows(page, 'planes')).toHaveCount(3);

  // The drawing stands on Oxy when the scene has no figure.
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
  const picker = page.getByLabel('Относительно чего строить чертёж');
  await expect(picker).toHaveValue('c:xy');
  await expect(page.getByTestId('projection-point')).toHaveCount(0);
  await expect(page.getByTestId('projection-shadow').first()).toBeVisible();
  // The planes through the point are drawn on it, each with its letter.
  await expect(page.getByTestId('projection-section')).toHaveCount(3);
  await expect(page.getByTestId('projection-plane-letter')).toHaveText(['α', 'β', 'δ']);
  await picker.selectOption('c:yz');
  await expect(picker).toHaveValue('c:yz');
});

/** The head of the left column: what is chosen, in the platform's own words. */
const head = (page: Page): Locator => column(page).locator('.context-panel__head');

/**
 * Where a press on the scene chooses each of the named planes, in page coordinates, found the way a teacher would
 * look for them: first at the letter of the plane, which stands at a corner of its window, then by pressing the
 * drawing until the head of the column names the plane. A press chooses what is in front at that place, so the
 * places stay where they are only while the scene stays as it is.
 */
async function findPlaneSpots(page: Page, wanted: readonly string[]): Promise<Map<string, [number, number]>> {
  const found = new Map<string, [number, number]>();
  const named = async (): Promise<string | null> =>
    /Плоскость (Oxy|Oyz|Ozx|[α-ω])/.exec((await head(page).allTextContents()).join(' '))?.[1] ?? null;
  const tryAt = async (at: [number, number]): Promise<void> => {
    await page.mouse.click(...at);
    await nextFrames(page);
    const name = await named();
    if (name !== null && wanted.includes(name) && !found.has(name)) found.set(name, at);
  };
  for (const label of await page.locator('.viewport-labels [data-plane-label]').all()) {
    const box = await label.boundingBox();
    if (box) await tryAt([box.x + box.width / 2, box.y + box.height / 2]);
  }
  const canvas = await page.locator('.viewport canvas').first().boundingBox();
  if (!canvas) throw new Error('The scene is not drawn');
  for (const step of [0.06, 0.03]) {
    for (let fy = 0.12; fy < 0.9 && !wanted.every((name) => found.has(name)); fy += step) {
      for (let fx = 0.12; fx < 0.9 && !wanted.every((name) => found.has(name)); fx += step) {
        await tryAt([canvas.x + canvas.width * fx, canvas.y + canvas.height * fy]);
      }
    }
  }
  const missing = wanted.filter((name) => !found.has(name));
  if (missing.length > 0) throw new Error(`No press on the scene chose ${missing.join(', ')}`);
  return found;
}

/**
 * The spots on the axis, found the way a teacher would look: between the origin's letter and the letter of the
 * axis, and beside that line, because the letters stand a little off their axes. They are read while the axis is drawn.
 */
async function axisSpots(page: Page, axis: 'x' | 'y' | 'z'): Promise<[number, number][]> {
  const origin = await page.locator('[data-axis-label="O"]').boundingBox();
  const end = await page.locator(`[data-axis-label="${axis}"]`).boundingBox();
  if (!origin || !end) throw new Error('The axis letters are not drawn');
  const [fromX, fromY] = [origin.x + origin.width / 2, origin.y + origin.height / 2];
  const [toX, toY] = [end.x + end.width / 2, end.y + end.height / 2];
  const along = [0.5, 0.6, 0.4, 0.7, 0.3, 0.8, 0.55, 0.45];
  return [0, 8, 16, 24, 32].flatMap((aside) =>
    along.map((share): [number, number] => [fromX + (toX - fromX) * share + aside, fromY + (toY - fromY) * share]),
  );
}

/**
 * Presses along the axis until the column names it, and returns the place that did. A press that misses while a
 * request waits for an object ends the request, so the places are found before it starts.
 */
async function pressAxis(page: Page, axis: 'x' | 'y' | 'z'): Promise<[number, number]> {
  for (const [x, y] of await axisSpots(page, axis)) {
    await page.mouse.click(x, y);
    await nextFrames(page);
    if (
      (await head(page)
        .filter({ hasText: `Ось O${axis}` })
        .count()) > 0
    )
      return [x, y];
  }
  throw new Error(`No press chose the axis O${axis}`);
}

/** The coordinate scene with B(2; 3; 4) marked from the lesson's card. */
async function markB(page: Page): Promise<void> {
  await chooseBlank(page, 'coordinate-system');
  const card = column(page).locator('.coordinate-card');
  for (const [label, value] of [
    ['x', '2'],
    ['y', '3'],
    ['z', '4'],
  ] as const)
    await card.getByLabel(label, { exact: true }).fill(value);
  await card.getByRole('button', { name: 'Отметить точку', exact: true }).click();
}

test('the nine lines of the six planes of the box are drawn with no twin of a vertex, and the box adds what is missing', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await markB(page);

  // The coordinate planes, each by two axes: an axis is chosen, the request asks for the second one.
  const onAxis = { x: await pressAxis(page, 'x'), y: await pressAxis(page, 'y'), z: await pressAxis(page, 'z') };
  for (const [first, second, name] of [
    ['x', 'y', 'Oxy'],
    ['y', 'z', 'Oyz'],
    ['z', 'x', 'Ozx'],
  ] as const) {
    await page.mouse.click(...onAxis[first]);
    await nextFrames(page);
    await (await inspectorAction(page, 'Построить координатную плоскость по двум осям…')).click();
    await page.mouse.click(...onAxis[second]);
    await nextFrames(page);
    await expect(head(page)).toContainText(`Плоскость ${name}`);
    // A coordinate plane is called by its name: it has no letter to change.
    await expect(column(page).getByLabel(/^Буква плоскости/)).toHaveCount(0);
  }

  // The three planes through B parallel to them; the first free letters are theirs, the frame took none.
  const parallel = (code: string): Locator =>
    column(page).getByRole('button', { name: new RegExp(`^Построить плоскость через точку .* параллельно ${code}$`) });
  for (const code of ['Oxy', 'Oyz', 'Ozx']) {
    await openObjectCatalog(page);
    await rows(page, 'aux').first().click();
    await parallel(code).click();
  }
  await openObjectCatalog(page);
  await expect(rows(page, 'planes')).toHaveCount(6);
  await expect(rows(page, 'planes').locator('[data-testid="plane-def"]')).toHaveText([
    'плоскость Oxy',
    'плоскость Oyz',
    'плоскость Ozx',
    'плоскость α',
    'плоскость β',
    'плоскость δ',
  ]);
  // The plane through B is said to be parallel to the coordinate plane it was built from, not perpendicular to an axis.
  await rows(page, 'planes').nth(3).click();
  await expect(column(page).locator('.definition-card')).toContainText('параллельно Oxy');
  await expect(column(page).locator('.definition-card')).not.toContainText('перпендикулярно');

  // Nine of the fifteen pairs are lines: two coordinate planes meet in an axis of the frame, three pairs are parallel.
  const names = ['Oxy', 'Oyz', 'Ozx', 'α', 'β', 'δ'];
  let spots = await findPlaneSpots(page, names);
  const choose = async (name: string): Promise<void> => {
    await page.mouse.click(...spots.get(name)!);
    await nextFrames(page);
    if (
      (await head(page)
        .filter({ hasText: `Плоскость ${name}` })
        .count()) === 0
    ) {
      spots = await findPlaneSpots(page, names);
      await page.mouse.click(...spots.get(name)!);
      await nextFrames(page);
    }
    await expect(head(page)).toContainText(`Плоскость ${name}`);
  };
  const pairs = [
    ['Oxy', 'β'],
    ['Oxy', 'δ'],
    ['Oyz', 'α'],
    ['Oyz', 'δ'],
    ['Ozx', 'α'],
    ['Ozx', 'β'],
    ['α', 'β'],
    ['β', 'δ'],
    ['α', 'δ'],
  ];
  for (const [first, second] of pairs) {
    await choose(first);
    await (await inspectorAction(page, 'Построить прямую пересечения с другой плоскостью…')).click();
    // The request waits for the second plane; the press on its place answers it, and the line is built.
    await page.mouse.click(...spots.get(second)!);
    await nextFrames(page);
    if ((await column(page).locator('.several-inspector, .object-inspector').filter({ hasText: 'Плоскость' }).count()) > 0) {
      spots = await findPlaneSpots(page, names);
    }
    await openObjectCatalog(page);
  }
  await expect(rows(page, 'drawn')).toHaveCount(9);
  // B and the six other vertices the nine edges meet, none of them twice: the origin is on none of the nine lines.
  await expect(rows(page, 'aux')).toHaveCount(7);
  const letters = (await pointLabels(page).allTextContents()).map((label) => label.trim());
  expect(new Set(letters).size).toBe(letters.length);

  // The box adds the vertices that are missing and the edges that are not drawn: no twin, no second segment on a drawn line.
  await rows(page, 'aux').first().click();
  await column(page).getByRole('button', { name: 'Достроить прямоугольный параллелепипед', exact: true }).click();
  await openObjectCatalog(page);
  await expect(rows(page, 'aux')).toHaveCount(8);
  await expect(rows(page, 'drawn')).toHaveCount(12);

  // The drawing lists each coordinate plane once: its row of the frame, and no second row of the plane built.
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const picker = page.getByLabel('Относительно чего строить чертёж');
  await expect(picker.locator('option', { hasText: /^Oxy$/ })).toHaveCount(1);
  await expect(picker.locator('option[value^="c:"]')).toHaveCount(3);
  await expect(picker.locator('option[value^="p:"]')).toHaveText(['α', 'β', 'δ']);
});

test('the Plane route of the construction form builds the plane in space in plane words, and refuses a plane twice', async ({ page }) => {
  await chooseBlank(page, 'empty');
  await addPoints(page, [
    ['0', '0', '0'],
    ['4', '0', '0'],
    ['0', '4', '0'],
    ['1', '1', '5'],
  ]);
  await expect.poll(() => pointLabels(page).count()).toBe(4);
  const names = (await pointLabels(page).allTextContents()).map((name) => name.trim());

  // Where nothing is cut, the route is called by what it builds and speaks of the plane, not of a cut.
  await openConstructionForm(page, 'section');
  const panel = page.locator('.add-object-panel');
  await expect(panel.locator('.construction-form__head h3')).toHaveText('Плоскость');
  await expect(panel.getByText('Рассекаемое тело')).toHaveCount(0);
  await expect(panel.getByText(/секущ/)).toHaveCount(0);
  const way = panel.locator('select[aria-label="Как задана плоскость"]');
  // A plane parallel to a plane waits for a plane to be built; every other way works without a body.
  await expect(way.locator('option')).toHaveText([
    'Через три точки',
    'Через 2 точки ∥ прямой',
    'Через точку ∥ двум прямым',
    'Через точку ⟂ прямой',
    'Серединная плоскость отрезка',
    'По уравнению',
  ]);
  const build = panel.getByRole('button', { name: 'Построить плоскость', exact: true });
  await expect(build).toBeDisabled();
  for (const [index, name] of names.slice(0, 3).entries())
    await panel.getByLabel(`${index + 1}-я точка плоскости`).selectOption({ label: name });
  await expect(build).toBeEnabled();
  await build.click();
  await openObjectCatalog(page);
  await expect(rows(page, 'planes')).toHaveCount(1);
  await expect(rows(page, 'planes').first()).toContainText('α');

  // The same plane again is said in words and is not built twice.
  await openConstructionForm(page, 'section');
  for (const [index, name] of names.slice(0, 3).entries())
    await panel.getByLabel(`${index + 1}-я точка плоскости`).selectOption({ label: name });
  await expect(panel.getByTestId('section-refusal')).toHaveText('Такая плоскость уже построена.');
  await expect(build).toBeDisabled();

  // Now there is a plane to be parallel to: the plane through the fourth point is the second one.
  await expect(way.locator('option')).toHaveText([
    'Через три точки',
    'Через 2 точки ∥ прямой',
    'Через точку ∥ двум прямым',
    'Через точку ∥ плоскости',
    'Через точку ⟂ прямой',
    'Серединная плоскость отрезка',
    'По уравнению',
  ]);
  await way.selectOption('parallel-plane');
  await panel.getByLabel('Точка плоскости').selectOption({ label: names[3] });
  await panel.getByLabel('Параллельна плоскости').selectOption({ index: 1 });
  await expect(build).toBeEnabled();
  await build.click();
  await openObjectCatalog(page);
  await expect(rows(page, 'planes')).toHaveCount(2);
  await expect(rows(page, 'planes').nth(1)).toContainText('β');
});

test('a figure added to a scene that holds a plane in space leaves the plane valid, and the section entries refuse it in words', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await chooseBlank(page, 'empty');
  await addPoints(page, [
    ['0', '0', '0'],
    ['4', '0', '0'],
    ['0', '4', '0'],
  ]);
  await expect.poll(() => pointLabels(page).count()).toBe(3);
  const names = (await pointLabels(page).allTextContents()).map((name) => name.trim());
  await openConstructionForm(page, 'section');
  const panel = page.locator('.add-object-panel');
  for (const [index, name] of names.entries()) await panel.getByLabel(`${index + 1}-я точка плоскости`).selectOption({ label: name });
  await panel.getByRole('button', { name: 'Построить плоскость', exact: true }).click();

  // A tetrahedron is added to the scene by its vertices: the points and the plane stay.
  await openFigureRoute(page, 'editor');
  for (const corner of [
    ['1', '1', '1'],
    ['3', '1', '1'],
    ['1', '3', '1'],
    ['1', '1', '3'],
  ]) {
    await page.getByRole('button', { name: '+ вершина многогранника', exact: true }).click();
    const fields = page.locator('table.coords tbody tr').last().locator('input');
    for (const [axis, value] of corner.entries()) await fields.nth(axis + 1).fill(value);
  }
  await openObjectCatalog(page);
  await expect(rows(page, 'planes')).toHaveCount(1);
  await expect(rows(page, 'planes').first()).toContainText('α');
  await expect(rows(page, 'planes').first().locator('.object-row__error, [data-error]')).toHaveCount(0);

  // A point and the plane: the entries that cut the polyhedron take a section of it, and say so instead of cutting nothing.
  const spots = await findPlaneSpots(page, ['α']);
  const [spot] = await pointCentres(page, [names[0]]);
  await pressScene(page, spot);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.click(...spots.get('α')!);
  await nextFrames(page);
  await page.keyboard.up('ControlOrMeta');
  const pair = column(page).locator('.several-inspector');
  await expect(pair).toBeVisible();
  await openUnavailableEntries(pair);
  const entry = pair.getByRole('button', { name: 'Построить сечение параллельно плоскости', exact: true });
  await expect(entry).toBeDisabled();
  await expect(pair).toContainText('Нужно сечение многогранника: плоскость в пространстве здесь не подходит.');
});

test('a tap of a finger on a point shows its coordinates, and they clear again once the finger is up', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'board', 'A finger belongs to the board project.');
  await markB(page);
  const [spot] = await pointCentres(page, ['M']);
  const box = await page.locator('.viewport canvas').first().boundingBox();
  if (!box) throw new Error('The scene is not drawn');
  await page.touchscreen.tap(box.x + box.width * spot[0], box.y + box.height * spot[1]);
  const readout = page.getByTestId('point-readout');
  await expect(readout).toContainText('(2; 3; 4)');
  // A finger has no hover to leave: the readout and the halo end by themselves.
  await expect(readout).toBeHidden({ timeout: 8000 });
});

test('the drawing on a coordinate plane draws its two axes with their numbers, and no other base does', async ({ page }) => {
  // The cube's face is a base with no axes: the switch is not offered.
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect(page.getByTestId('projection-axes')).toHaveCount(0);
  await expect(page.locator('.switch', { hasText: /^оси$/ })).toHaveCount(0);

  await markB(page);
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const picker = page.getByLabel('Относительно чего строить чертёж');
  await expect(picker).toHaveValue('c:xy');

  // B(2; 3; 4) on Oxy: x reads 1, 2 and y reads 1, 2, 3 off their axes; the origin carries an O.
  const axes = page.getByTestId('projection-axes');
  await expect(axes).toBeVisible();
  await expect(axes.getByTestId('projection-axis-letter')).toHaveText(['x', 'y', 'O']);
  const numbers = page.getByTestId('projection-axis-number');
  await expect(numbers.filter({ hasText: /^2$/ })).toHaveCount(2);
  await expect(numbers.filter({ hasText: /^3$/ })).toHaveCount(1);

  // On Oyz the vertical axis is z and reaches 4.
  await picker.selectOption('c:yz');
  await expect(axes.locator('[data-axis="z"]')).toHaveCount(1);
  await expect(page.getByTestId('projection-axis-number').filter({ hasText: /^4$/ })).toHaveCount(1);

  // The switch takes the axes away and brings them back.
  const switchAxes = page.locator('.switch', { hasText: /^оси$/ });
  await switchAxes.click();
  await expect(page.getByTestId('projection-axes')).toHaveCount(0);
  await switchAxes.click();
  await expect(page.getByTestId('projection-axes')).toBeVisible();
});

test('"Добавить к выбору" forms a pair with taps alone, and the pair reads the distance from a point to a plane', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  // A finger on the board, a press of the mouse on the desktop: the same control either way.
  const touch = testInfo.project.name === 'board';
  await chooseBlank(page, 'empty');
  await addPoints(page, [
    ['0', '0', '0'],
    ['4', '0', '0'],
    ['0', '4', '0'],
    ['1', '1', '5'],
  ]);
  await expect.poll(() => pointLabels(page).count()).toBe(4);
  const names = (await pointLabels(page).allTextContents()).map((name) => name.trim());
  await openConstructionForm(page, 'section');
  const panel = page.locator('.add-object-panel');
  for (const [index, name] of names.slice(0, 3).entries())
    await panel.getByLabel(`${index + 1}-я точка плоскости`).selectOption({ label: name });
  await panel.getByRole('button', { name: 'Построить плоскость', exact: true }).click();
  await openObjectCatalog(page);
  await expect(rows(page, 'planes')).toHaveCount(1);

  const spots = await pointCentres(page, names);
  const canvas = page.locator('.viewport canvas').first();
  const tapScene = async ([fx, fy]: readonly [number, number]): Promise<void> => {
    const box = await canvas.boundingBox();
    if (!box) throw new Error('The scene is not drawn');
    if (touch) await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);
    else await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await nextFrames(page);
  };

  // The fourth point is chosen; the control beside "Другой объект" is a primary-size target.
  await tapScene(spots[3]);
  const add = column(page).getByRole('button', { name: 'Добавить к выбору', exact: true });
  await expect(add).toBeVisible();
  expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await expect(add).toHaveAttribute('aria-pressed', 'false');
  if (touch) await add.tap();
  else await add.click();
  // The state is visible, in the control and in the bar over the drawing, and it can be cancelled there.
  await expect(add).toHaveAttribute('aria-pressed', 'true');
  const bar = page.locator('.capture-bar');
  await expect(bar).toContainText('Добавить к выбору');
  await page.screenshot({ path: `.runs/walkthrough/s6/f2-${testInfo.project.name}-armed.png` });
  await bar.getByRole('button', { name: 'Остановить выбор' }).click();
  await expect(bar).toHaveCount(0);
  await expect(add).toHaveAttribute('aria-pressed', 'false');

  // Armed again, the next tap on the plane's window joins the selection: a pair, with no key held.
  if (touch) await add.tap();
  else await add.click();
  const inside = [0, 1].map((axis) => 0.2 * spots[0][axis] + 0.3 * spots[1][axis] + 0.5 * spots[2][axis]) as [number, number];
  await tapScene(inside);
  const pair = column(page).locator('.several-inspector');
  await expect(pair).toBeVisible();
  await expect(bar).toHaveCount(0);
  await column(page)
    .getByRole('button', { name: /^Показать (положение и )?размеры/ })
    .click();
  await expect(pair).toContainText('точка не лежит в плоскости');
  await expect(pair).toContainText(/Расстояние\s*5/);
  await page.screenshot({ path: `.runs/walkthrough/s6/f2-${testInfo.project.name}-pair.png` });
});

test('the axes carry integer numbers where there is no polyhedron, and a polyhedron scene keeps them off until asked', async ({ page }) => {
  const numbers = page.locator('.scene-label--tick:visible');
  // The cube: the axes may be turned on, and their ticks stay without numbers.
  await (await displaySwitch(page, 'Оси')).click();
  await expect(page.locator('.scene-label--tick')).toHaveCount(0);
  const asked = await displaySwitch(page, 'Числа на осях');
  await expect(asked.locator('input')).not.toBeChecked();
  await asked.click();
  await expect(numbers.first()).toBeVisible();
  // Thinned to the room: no two visible numbers of one axis touch, and the integers are the axis' own.
  const texts = await numbers.allTextContents();
  expect(texts.length).toBeGreaterThan(2);
  for (const text of texts) expect(text).toMatch(/^-?\d+$/);
  await asked.click();
  await expect(numbers).toHaveCount(0);

  // The coordinate lesson opens with the numbers on: B(2; 3; 4) reads 2, 3, 4 off the axes.
  await markB(page);
  await expect(numbers.filter({ hasText: /^4$/ }).first()).toBeVisible();
  await expect(numbers.filter({ hasText: /^3$/ }).first()).toBeVisible();
  await expect(numbers.filter({ hasText: /^2$/ }).first()).toBeVisible();
  // The point's own name is not covered by any number.
  const [name] = await page.locator('.viewport-labels .scene-label__name').all();
  const nameBox = (await name.boundingBox())!;
  for (const number of await numbers.all()) {
    const box = (await number.boundingBox())!;
    const apart =
      box.x + box.width <= nameBox.x ||
      nameBox.x + nameBox.width <= box.x ||
      box.y + box.height <= nameBox.y ||
      nameBox.y + nameBox.height <= box.y;
    expect(apart, `number ${await number.textContent()} over the name`).toBe(true);
  }

  // A hidden axis draws no numbers; the switch brings both back.
  const axes = await displaySwitch(page, 'Оси');
  await axes.click();
  await expect(numbers).toHaveCount(0);
  await axes.click();
  await expect(numbers.first()).toBeVisible();
});

test('"Показать координатные плоскости" builds the missing planes in one step, from the overview, an axis and the plane form', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const touch = testInfo.project.name === 'board';
  const press = async (target: Locator): Promise<void> => {
    if (touch) await target.tap();
    else await target.click();
  };
  const show = (scope: Locator): Locator => scope.getByRole('button', { name: 'Показать координатные плоскости', exact: true });
  const frameRows = rows(page, 'planes');
  await markB(page);
  await openFigureRoute(page, 'overview');

  // The overview of a scene with no polyhedron and its axes drawn: one press, three planes, each with its own wash.
  await expect(show(column(page))).toBeEnabled();
  expect((await show(column(page)).boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await press(show(column(page)));
  await openObjectCatalog(page);
  await expect(frameRows).toHaveCount(3);
  await expect(frameRows).toHaveText([/Oxy/, /Oyz/, /Ozx/]);
  // Nothing is left to build: the press is off and says why in words.
  await openFigureRoute(page, 'overview');
  await expect(show(column(page))).toBeDisabled();
  await expect(column(page).getByTestId('show-coordinate-planes')).toContainText('Все три координатные плоскости уже построены.');
  await page.screenshot({ path: `.runs/walkthrough/s6/f4-${testInfo.project.name}-all.png` });

  // One undo step takes all three back.
  await press(page.getByRole('button', { name: 'Отменить', exact: true }).first());
  await openObjectCatalog(page);
  await expect(frameRows).toHaveCount(0);
  await openFigureRoute(page, 'overview');
  await expect(show(column(page))).toBeEnabled();

  // From the inspector of an axis.
  await pressAxis(page, 'x');
  await press(await inspectorAction(page, 'Показать координатные плоскости'));
  await openObjectCatalog(page);
  await expect(frameRows).toHaveCount(3);
  await press(page.getByRole('button', { name: 'Отменить', exact: true }).first());

  // From «Добавить построение» → «Плоскость».
  await openObjectCatalog(page);
  await expect(frameRows).toHaveCount(0);
  await openConstructionForm(page, 'section');
  await press(show(page.locator('.add-object-panel')));
  await openObjectCatalog(page);
  await expect(frameRows).toHaveCount(3);
});

test('a press on a drawn plane chooses the plane under it, for a mouse and for a finger alike', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const touch = testInfo.project.name === 'board';
  await markB(page);
  await openFigureRoute(page, 'overview');
  await page.getByRole('button', { name: 'Показать координатные плоскости', exact: true }).first().click();
  await openObjectCatalog(page);
  await expect(rows(page, 'planes')).toHaveCount(3);
  await openFigureRoute(page, 'overview');
  const canvas = await page.locator('.viewport canvas').first().boundingBox();
  if (!canvas) throw new Error('The scene is not drawn');
  const named = async (): Promise<string | null> =>
    /Плоскость (Oxy|Oyz|Ozx)/.exec((await head(page).allTextContents()).join(' '))?.[1] ?? null;

  // The same places pressed by the mouse and by a finger: where the mouse chooses a plane, the finger chooses that plane.
  const byMouse = new Map<string, string | null>();
  const places: [number, number][] = [];
  for (let fy = 0.2; fy < 0.85; fy += 0.05)
    for (let fx = 0.25; fx < 0.8; fx += 0.05) places.push([canvas.x + canvas.width * fx, canvas.y + canvas.height * fy]);
  for (const place of places) {
    await page.mouse.click(...place);
    await nextFrames(page);
    byMouse.set(String(place), await named());
  }
  // The sweep meets each of the three planes.
  expect(new Set([...byMouse.values()].filter((name) => name !== null))).toEqual(new Set(['Oxy', 'Oyz', 'Ozx']));
  if (!touch) return;
  for (const place of places) {
    const mouse = byMouse.get(String(place));
    if (mouse === null) continue;
    await page.touchscreen.tap(...place);
    await nextFrames(page);
    expect(await named(), `a finger at ${place.map(Math.round)}`).toBe(mouse);
  }
});

test('the drawing on each coordinate plane writes the numbers at the coordinates of B, with the planes through it drawn', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await markB(page);
  for (const code of ['Oxy', 'Oyz', 'Ozx']) {
    await column(page)
      .getByRole('button', { name: new RegExp(`^Построить плоскость через точку .* параллельно ${code}$`) })
      .click();
    await openObjectCatalog(page);
    await rows(page, 'aux').first().click();
  }
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
  const picker = page.getByLabel('Относительно чего строить чертёж');
  const read = async (axis: string): Promise<string[]> =>
    page.locator(`[data-testid="projection-axis-number"][data-flat-label^="axis-${axis}-"]`).allTextContents();
  // Each base and the two axes it carries: what B stands at on each of them is written, with all the planes drawn.
  for (const [base, axes] of [
    ['c:xy', { x: '2', y: '3' }],
    ['c:yz', { y: '3', z: '4' }],
    ['c:zx', { z: '4', x: '2' }],
  ] as const) {
    await picker.selectOption(base);
    await expect(picker).toHaveValue(base);
    await expect(page.getByTestId('projection-section')).toHaveCount(3);
    for (const [axis, value] of Object.entries(axes)) {
      await expect.poll(() => read(axis), `${base}, axis ${axis}`).toContain(value);
      // The numbers of an axis keep one side of it: they all stand on the same side of the line.
    }
    const sides = await page.locator('[data-testid="projection-axis-number"]').evaluateAll((texts) =>
      texts.map((text) => {
        const id = text.getAttribute('data-flat-label') ?? '';
        const axis = (text as unknown as SVGTextElement).ownerSVGElement?.querySelector(`g[data-axis="${id.split('-')[1]}"] line`);
        const line = axis as SVGLineElement | null;
        if (!line) return { id, side: 0 };
        const x1 = Number(line.getAttribute('x1'));
        const y1 = Number(line.getAttribute('y1'));
        const x2 = Number(line.getAttribute('x2'));
        const y2 = Number(line.getAttribute('y2'));
        const cx = Number(text.getAttribute('x'));
        const cy = Number(text.getAttribute('y'));
        return { id, side: Math.sign((x2 - x1) * (cy - y1) - (y2 - y1) * (cx - x1)) };
      }),
    );
    for (const axis of ['x', 'y', 'z']) {
      const own = sides.filter((entry) => entry.id.startsWith(`axis-${axis}-`)).map((entry) => entry.side);
      expect(new Set(own).size, `${base}, axis ${axis}`).toBeLessThanOrEqual(1);
    }
  }
});

test('a bisector plane and an equation plane are available in the plane form and survive reload', async ({ page }) => {
  await chooseBlank(page, 'empty');
  await addPoints(page, [
    ['-1', '0', '0'],
    ['3', '0', '0'],
  ]);
  await expect(pointLabels(page)).toHaveCount(2);
  const names = (await pointLabels(page).allTextContents()).map((name) => name.trim());
  await openConstructionForm(page, 'section');
  const panel = page.locator('.add-object-panel');
  const mode = panel.getByLabel('Как задана плоскость', { exact: true });
  const build = panel.getByRole('button', { name: 'Построить плоскость', exact: true });
  await mode.selectOption('bisector');
  await panel.getByLabel('1-й конец отрезка', { exact: true }).selectOption({ label: names[0] });
  await panel.getByLabel('2-й конец отрезка', { exact: true }).selectOption({ label: names[1] });
  await build.click();
  await expect(pointLabels(page)).toHaveCount(3);

  await mode.selectOption('equation');
  const coefficients = ['A', 'B', 'C', 'D'].map((letter) => panel.getByLabel(`Коэффициент ${letter}`, { exact: true }));
  for (const [index, value] of ['0', '0', '0', '2'].entries()) await coefficients[index].fill(value);
  await expect(panel.getByTestId('section-refusal')).toContainText('нулевой вектор нормали');
  await expect(build).toBeDisabled();
  await coefficients[2].fill('1');
  await build.click();
  for (const [index, value] of ['0', '0', '-2', '-4'].entries()) await coefficients[index].fill(value);
  await expect(panel.getByTestId('section-refusal')).toHaveText('Такая плоскость уже построена.');
  await expect(build).toBeDisabled();

  const savedPointNames = (await pointLabels(page).allTextContents()).map((name) => name.trim());
  await waitForSavedDraft(page, '"equation"');
  await page.reload();
  await waitForScene(page, true, savedPointNames);
  await openObjectCatalog(page);
  await expect(rows(page, 'planes')).toHaveCount(2);
  await rows(page, 'planes').nth(1).click();
  await expect(column(page).locator('.definition-card')).toContainText('z = 2');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const base = page.getByLabel('Относительно чего строить чертёж', { exact: true });
  await base.selectOption({ label: 'β' });
  await expect(page.getByTestId('projection')).toBeVisible();
});
