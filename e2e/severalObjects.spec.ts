import {
  chooseDrawingTool,
  openTaskFields,
  taskFieldLabel,
  inspectorAction,
  SPOT,
  canvas,
  clickScene,
  openObjectCatalog,
  pointCentres,
  pointDefs,
  waitForScene,
} from './helpers';
import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * What a teacher does with one object *together with* another one — through the browser.
 *
 * The rule the whole route rests on is that such an action is offered on the object it
 * starts from: the first click on an edge must already show that these actions exist,
 * without a mode, a modifier key or a combination guessed in advance. Pressing one opens
 * a request, and from then on a click on any drawing names the next object. The unit
 * tests own the table of offers and the refusals; what only a browser can answer is
 * whether the request survives a wrong click, another drawing and a right button, and
 * whether the construction that finishes it is one step of history.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const middle = (one: readonly [number, number], two: readonly [number, number]): [number, number] => [
  (one[0] + two[0]) / 2,
  (one[1] + two[1]) / 2,
];

/** A segment between two places on the canvas: two clicks with the segment tool. */
async function drawSegment(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await chooseDrawingTool(page, 'Строить отрезки');
  await clickScene(page, from);
  await clickScene(page, to);
  await chooseDrawingTool(page, 'Выбор объектов');
}

const centerTab = (page: Page, name: string): Locator => page.locator('.center-tabs').getByRole('button', { name, exact: true });

/** The group of actions over several objects, in the inspector of a single one. */
const severalGroup = (page: Page): Locator => page.locator('.column--left .object-inspector .action-list');

/** The inspector of a chosen set of objects. */
const severalInspector = (page: Page): Locator => page.locator('.column--left [data-inspects="several"]');

const captureBar = (page: Page): Locator => page.locator('.capture-bar');

/**
 * What the running request asks for, read where a teacher reads it.
 *
 * The wording lives in one place in the product, and this spec does not keep a second
 * copy of it: it takes the sentence from the request in the strip under the drawing and
 * demands that the answer to a miss say exactly the same. What is checked is the rule —
 * one request, one wording everywhere — and not today's phrasing of it.
 */
async function requestPrompt(page: Page): Promise<string> {
  const message = await captureBar(page).locator('.capture-bar__copy span').innerText();
  const drawings = '. Подойдёт любой видимый чертёж';
  expect(message.endsWith(drawings), `the request bar names the drawings: «${message}»`).toBe(true);
  return message.slice(0, -drawings.length);
}

const objectInspector = (page: Page): Locator => page.locator('.column--left .object-inspector');

const chosenObjects = (page: Page): Locator => severalInspector(page).locator('.several-inspector__objects li');

/** A click with Ctrl or Cmd: the set of objects is formed on the drawing itself. */
async function additiveClick(page: Page, spot: readonly [number, number], modifier: 'Control' | 'Meta' = 'Control'): Promise<void> {
  await page.keyboard.down(modifier);
  await clickScene(page, spot);
  await page.keyboard.up(modifier);
}

/**
 * The whole point of the change, asserted plainly: nothing was pressed beforehand, and the
 * object already tells what can be done with it and something else.
 */
test('the first click on an edge already offers what it can do with another object', async ({ page }) => {
  const [a, b] = await pointCentres(page, ['A', 'B']);
  await clickScene(page, middle(a, b));
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'edge');

  const group = severalGroup(page);
  await expect(group.locator('.panel-disclosure > button')).toHaveText([
    'Точки и проекции',
    'Прямые и отрезки',
    'Сечения',
    'Плоскости',
    'Отметки на чертеже',
  ]);
  for (const toggle of await group.locator('.panel-disclosure > button').all()) await toggle.click();
  // Every button that can run names the whole result and ends in an ellipsis — the mark that
  // pressing it will ask for the object that is still missing.
  await expect(group.locator('.object-action-entry > button:enabled').filter({ hasText: /…$/ })).toHaveText([
    'Найти угол с другой прямой…',
    'Построить точку пересечения с другой прямой…',
    'Спроектировать отрезок на плоскость вдоль прямой…',
    'Построить проекцию точки на эту прямую…',
    'Построить точку пересечения с плоскостью…',
    'Провести через точку прямую, параллельную этой…',
    'Построить отрезок между этой и другой прямой параллельно прямой…',
    'Построить общий перпендикуляр с другой прямой…',
    'Построить сечение через эту прямую и точку…',
    'Построить сечение через эту прямую параллельно другой прямой…',
    'Построить пару параллельных сечений через эту и скрещивающуюся с ней прямую…',
    'Построить плоскость через эту прямую и точку…',
    'Построить плоскость через точку перпендикулярно этой прямой…',
    'Отметить угол между этой и другой прямой…',
    'Отметить прямой угол между этой и другой прямой…',
    'Отметить равные отрезки…',
    'Отметить параллельные прямые…',
  ]);
  // A vector operation needs the line to be a vector first, and says so beside the button.
  await expect(group.locator('.object-action-entry > button:disabled')).toHaveText([
    'Построить сумму с другим вектором…',
    'Построить разность с другим вектором…',
  ]);
});

/**
 * The context menu of an edge carries the constructions between lines beside the sections and
 * the intersection, and pressing one starts the same request the inspector's button does: the
 * menu is another way to the same action (D-072), not a second model of it.
 */
test('the menu of an edge offers the parallel constructions and starts the same request', async ({ page }) => {
  const [a, b] = await pointCentres(page, ['A', 'B']);
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  const spot = middle(a, b);
  await page.mouse.click(box.x + box.width * spot[0], box.y + box.height * spot[1], { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu).toBeVisible();
  for (const name of [
    'Построить сечение через эту прямую и точку…',
    'Построить сечение через эту прямую параллельно другой прямой…',
    'Построить пару параллельных сечений через эту и скрещивающуюся с ней прямую…',
    'Построить точку пересечения с другой прямой…',
    'Провести через точку прямую, параллельную этой…',
    'Спроектировать отрезок на плоскость вдоль прямой…',
    'Построить отрезок между этой и другой прямой параллельно прямой…',
  ]) {
    await expect(menu.getByRole('menuitem', { name, exact: true })).toBeVisible();
  }
  await menu
    .getByRole('menuitem', { name: 'Построить пару параллельных сечений через эту и скрещивающуюся с ней прямую…', exact: true })
    .click();
  await expect(captureBar(page)).toBeVisible();
  await expect(captureBar(page).locator('strong')).toHaveText('Пара параллельных сечений');
});

/**
 * The menu of a point carries the polyhedron on points beside the sections, at the window of a
 * laptop: the menu must fit or scroll inside the window, and the entry starts the request with
 * no fixed number of points.
 */
test('the menu of a point offers the polyhedron on points and starts its request', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const [a] = await pointCentres(page, ['A']);
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  await page.mouse.click(box.x + box.width * a[0], box.y + box.height * a[1], { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu).toBeVisible();
  const item = menu.getByRole('menuitem', { name: 'Построить многогранник на точках…', exact: true });
  await item.scrollIntoViewIfNeeded();
  await expect(item).toBeVisible();
  // The menu stays inside the window; a tall one scrolls instead of running off the screen.
  const frame = await menu.boundingBox();
  if (!frame) throw new Error('The menu is not drawn');
  expect(frame.y).toBeGreaterThanOrEqual(0);
  expect(frame.y + frame.height).toBeLessThanOrEqual(768 + 1);
  await page.screenshot({ path: process.env.MENU_SHOT ?? '.runs/walkthrough/point-menu.png' });
  await item.click();
  await expect(captureBar(page)).toBeVisible();
  await expect(captureBar(page).locator('strong')).toHaveText('Многогранник на точках');
});

/**
 * Where the second object is named is exactly where a defect would live, so all three
 * drawings answer the same request. The figure is the drawing a teacher aims at with the
 * mouse; the net and the outline drawing are the ones the request bar promises as well.
 */
const nameSecondLine: Record<string, (page: Page, top: [number, number]) => Promise<void>> = {
  figure: async (page, top) => {
    await clickScene(page, top);
  },
  net: async (page) => {
    await centerTab(page, 'Развёртка').click();
    await page
      .locator('.net-svg')
      .locator('[data-line-a="A1"][data-line-b="B1"], [data-line-a="B1"][data-line-b="A1"]')
      .first()
      .click({ force: true });
  },
  projection: async (page) => {
    await centerTab(page, 'Проекция').click();
    await page
      .getByTestId('projection')
      .locator('[data-line-a="A1"][data-line-b="B1"], [data-line-a="B1"][data-line-b="A1"]')
      .first()
      .click({ force: true });
  },
};

for (const drawing of ['figure', 'net', 'projection'] as const) {
  test(`a line builds the point it meets another line at, named on the ${drawing}`, async ({ page }) => {
    if (drawing === 'projection') {
      // A view along the cube's diagonal: no edge is seen edge-on, and the line named
      // below is a single line on the drawing. A view of a face would lay the top edges
      // exactly over the bottom ones.
      await centerTab(page, 'Проекция').click();
      await page.getByLabel('Относительно чего строить чертёж').selectOption({ label: 'A' });
      await centerTab(page, 'Фигура').click();
    }

    const [a, b, b1, a1] = await pointCentres(page, ['A', 'B', 'B1', 'A1']);
    // A line from A to a point on the edge BB₁ leaves the cube's own directions: it meets
    // the line of the top edge A₁B₁ past the vertex B₁ and past its own end.
    const m = middle(b, b1);
    await drawSegment(page, a, m);

    await clickScene(page, middle(a, m));
    await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'segment');
    await (await inspectorAction(page, 'Построить точку пересечения с другой прямой…')).click();

    // The request in the strip below the drawing names the action, says where to look for the object and
    // counts the steps; it stands in the strip, not over the figure.
    await expect(captureBar(page).locator('strong')).toHaveText('Точка пересечения прямых');
    const prompt = await requestPrompt(page);
    expect(prompt).toContain('прямую');
    await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');
    await expect(page.locator('.center-status .capture-bar')).toContainText(prompt);

    await nameSecondLine[drawing](page, middle(a1, b1));

    // The last object named is the press itself: the construction ran without one, and the
    // column is handed the point it built rather than the two lines that were named
    // (D-093) — from there the point's own actions are where a teacher looks for them.
    await expect(captureBar(page)).toHaveCount(0);
    await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'point');
    await expect(page.locator('.center-status')).toContainText('Прямые продолжены; точка пересечения:');
    await openObjectCatalog(page);
    await expect(pointDefs(page).filter({ hasText: 'пересечение' })).toHaveCount(1);

    // One request is one construction: Ctrl+Z takes back the point and both
    // continuations, and stops there — the line drawn before it stays on the board.
    await page.keyboard.press('Control+z');
    await expect(pointDefs(page).filter({ hasText: 'пересечение' })).toHaveCount(0);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
  });
}

/**
 * A section through three points is the commonest construction of the course, and until
 * now it lived only in a form with three drop-down lists. It starts at the first of the
 * points now, and counts the remaining ones out loud.
 */
test('a section through three points is collected from the first of them', async ({ page }) => {
  const [a, b, c1] = await pointCentres(page, ['A', 'B', 'C1']);

  await clickScene(page, a);
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'point');
  await (await inspectorAction(page, 'Построить сечение по трём точкам…')).click();
  await expect(captureBar(page).locator('strong')).toHaveText('Сечение по трём точкам');
  expect(await requestPrompt(page)).toContain('вторую точку');
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 3');

  await clickScene(page, b);
  await expect(page.locator('.capture-bar__progress')).toHaveText('2 из 3');
  expect(await requestPrompt(page)).toContain('третью точку');

  await clickScene(page, c1);
  await expect(captureBar(page)).toHaveCount(0);

  /*
   * The press is finished, so the column is looking at the section — not at the three
   * vertices that were named for it.
   *
   * It used to stay on them, and the list recomputed for that set answered the finished
   * press «Такое сечение уже построено»: the words of a refusal at the moment of success,
   * with the object's own actions nowhere on screen (D-093).
   */
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'section');
  await expect(objectInspector(page).locator('.context-panel__head strong')).toHaveText('Сечение ABC₁');
  await expect(page.locator('.center-status')).toContainText('Сечение ABC₁ построено');
  await expect(severalInspector(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Построить вершины и стороны', exact: true })).toHaveCount(1);

  // The section carries the very letters the teacher named, and it reaches a drawing.
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-def')).toHaveText(['сечение ABC₁']);
  await centerTab(page, 'Проекция').click();
  await expect(page.getByTestId('projection-section')).toHaveCount(1);
});

/**
 * A slip of the finger is the ordinary case at a board: an object the waiting step cannot
 * take is answered in words and changes nothing at all.
 */
test('a click the waiting step cannot take is answered, and the request stands', async ({ page }) => {
  const [a, b, b1] = await pointCentres(page, ['A', 'B', 'B1']);
  const edgeAB = middle(a, b);
  await clickScene(page, edgeAB);
  await (await inspectorAction(page, 'Построить точку пересечения с другой прямой…')).click();
  const prompt = await requestPrompt(page);

  // A face cannot answer a request for a line, so while it waits a face does not take the
  // press at all: the drawing answers as it would for a press past everything.
  await clickScene(page, SPOT.faceFree);
  await expect(page.locator('.toast')).toHaveText('Объект не выбран. Нажмите на объект на чертеже или остановите выбор.');
  // What is being waited for stays on the capture bar, where it was.
  await expect(captureBar(page)).toContainText(prompt);
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'edge');
  await expect(severalInspector(page)).toHaveCount(0);

  // A point is the one object that does take the press whatever was asked for: it is
  // visibly hit, and the refusal beside it says what a line is.
  await clickScene(page, b1);
  await expect(page.locator('.toast')).toContainText('Нужна прямая — ребро фигуры или проведённый отрезок');
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'edge');

  // The same line a second time is not an answer either.
  await clickScene(page, edgeAB);
  await expect(page.locator('.toast')).toContainText('Этот объект уже выбран — укажите другой');
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');

  // A click past everything: the request repeats what it waits for instead of ending.
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  await page.mouse.click(box.x + 12, box.y + box.height - 12);
  await expect(page.locator('.toast')).toHaveText('Объект не выбран. Нажмите на объект на чертеже или остановите выбор.');
  // What is being waited for stays on the capture bar, where it was.
  await expect(captureBar(page)).toContainText(prompt);
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');
});

/** Escape cancels the request, and the drawing goes back to plain selection. */
test('Escape cancels a running request and the drawing goes back to ordinary selection', async ({ page }) => {
  const [a, b, b1] = await pointCentres(page, ['A', 'B', 'B1']);
  await clickScene(page, middle(a, b));
  await (await inspectorAction(page, 'Построить точку пересечения с другой прямой…')).click();
  await expect(captureBar(page)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(captureBar(page)).toHaveCount(0);
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'edge');

  // The next click selects again instead of naming: no set is formed.
  await clickScene(page, middle(b, b1));
  await expect(severalInspector(page)).toHaveCount(0);
  await expect(page.locator('.column--left .context-panel__head strong')).toHaveText('Ребро BB₁');
});

/**
 * The same construction, reached from the other end.
 *
 * Ctrl or Cmd still forms the set directly, and the inspector of that set draws the very
 * same list — now planned, worded by the planner itself and ready to press. The two routes
 * are one table (`multiObjectActions`), and this is what says so from the outside.
 */
test('Ctrl-clicking the two lines offers the very same construction', async ({ page }) => {
  const [a, b, b1, a1] = await pointCentres(page, ['A', 'B', 'B1', 'A1']);
  const m = middle(b, b1);
  await drawSegment(page, a, m);

  await clickScene(page, middle(a, m));
  await additiveClick(page, middle(a1, b1));

  const several = severalInspector(page);
  await expect(several.locator('.context-panel__head strong')).toHaveText('Два объекта');
  await expect(chosenObjects(page)).toHaveCount(2);
  await expect(several).toContainText('«Добавить к выбору» (или Ctrl или Cmd + щелчок) снимает объект или добавляет ещё один.');

  // Every object is named, so the entry takes the planner's own wording.
  const build = several.getByRole('button', { name: 'Продолжить прямые и построить точку пересечения', exact: true });
  await expect(build).toBeEnabled();
  await build.click();
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'пересечение' })).toHaveCount(1);
});

/** A third object joins by the same click; a fourth replaces the last, never the first. */
test('a third Ctrl-click joins the set and a fourth replaces the object added last', async ({ page }) => {
  const [a, b, b1, a1] = await pointCentres(page, ['A', 'B', 'B1', 'A1']);

  await clickScene(page, middle(a, b));
  await additiveClick(page, middle(b, b1));
  await additiveClick(page, middle(a1, b1));
  await expect(severalInspector(page).locator('.context-panel__head strong')).toHaveText('Три объекта');
  const before = await chosenObjects(page).allTextContents();
  expect(before).toHaveLength(3);

  await additiveClick(page, middle(a, a1));
  await expect(chosenObjects(page)).toHaveCount(3);
  const after = await chosenObjects(page).allTextContents();
  // The first object — the one the work started from — stays where it is.
  expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
  expect(after[2]).not.toEqual(before[2]);
});

/** A set with no common action does not stay silent: it names the ones that have one. */
test('a set with no common action says which combinations do have one', async ({ page }) => {
  await clickScene(page, SPOT.faceFree);
  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'face');
  await additiveClick(page, SPOT.rightFace);
  // Two faces do have one — the line where their planes meet, refused here because the edge is already drawn —
  // and it stands in the fold of the unavailable entries; a third face leaves nothing to offer or to refuse.
  await expect(severalInspector(page).getByRole('button', { name: /^Недоступно для этих объектов \(1\)/ })).toBeVisible();
  await additiveClick(page, SPOT.topFace);

  const several = severalInspector(page);
  await expect(chosenObjects(page)).toHaveCount(3);
  await expect(several.locator('.callout')).toHaveText(
    'Для этих объектов нет общего действия. Выберите две прямые, прямую и точку, точку и грань или сечение, три точки, две точки и прямую или точку и две прямые.',
  );
  // Nothing is offered at all — and the callout above is what says so, rather than an
  // empty group heading promising actions that are not there.
  await expect(several.locator('.object-action-entry')).toHaveCount(0);
  await expect(several.locator('[data-action-group="several"]')).toHaveCount(0);
});

/**
 * A right press during a request means «вот этот объект» too: at a board there is no right
 * button at all, and a menu offering a second thing to start would arrive before the first
 * one has been answered.
 */
test('a right press during a request names the object and opens no menu', async ({ page }) => {
  const [a, b, b1] = await pointCentres(page, ['A', 'B', 'B1']);
  await clickScene(page, middle(a, b));
  await (await inspectorAction(page, 'Найти угол с другой прямой…')).click();
  await expect(captureBar(page)).toBeVisible();

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The scene canvas is not drawn');
  const spot = middle(b, b1);
  await page.mouse.click(box.x + box.width * spot[0], box.y + box.height * spot[1], { button: 'right' });

  await expect(page.getByRole('menu', { name: 'Действия с объектом' })).toHaveCount(0);
  await expect(captureBar(page)).toHaveCount(0);
  await expect(chosenObjects(page)).toHaveCount(2);
  // The question is asked of those very objects: both fields of the task are filled.
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Первая прямая')).toHaveText('AB');
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Вторая прямая')).toHaveText('BB₁');
});
