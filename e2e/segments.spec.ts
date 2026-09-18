import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { canvas, clickScene, findPointSpot, openObjectCatalog, pointDefs, waitForScene, openTaskFields } from './helpers';

/**
 * Точки на отрезках: по диагонали грани, по отрезку внутри фигуры, в пересечении
 * и на пунктирном продолжении. Всё это не видно модульным тестам — там нет ни луча,
 * ни порядка разбора попаданий.
 */

/** Экранные места вершин ищем по подписям — приём тот же, что в проверках переноса. */
async function vertexSpots(page: Page, names: string[]): Promise<[number, number][]> {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spots: [number, number][] = [];
  for (const name of names) spots.push(await findPointSpot(page, name));
  return spots;
}

/** Отрезок между двумя вершинами: два щелчка в режиме построения. */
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

test('точка ставится на проведённой диагонали, а не на грани под ней', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await expect(drawnRows(page)).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // Середина диагонали по экрану: из-за перспективы доля может выйти не ровно 1/2,
  // поэтому проверяем главное — точка легла на диагональ, а не на грань под ней.
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);

  await expect(pointDefs(page)).toHaveCount(1);
  await expect(pointDefs(page).first()).toHaveText(/AB₁/);
  await expect(pointDefs(page).first()).not.toHaveText(/на грани/);
});

test('щелчок в пересечении диагоналей даёт точку пересечения', async ({ page }) => {
  const [a, b1, b, a1] = await vertexSpots(page, ['A', 'B1', 'B', 'A1']);
  await drawSegment(page, a, b1);
  await drawSegment(page, b, a1);
  await expect(drawnRows(page)).toHaveCount(2);

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);

  // Диагонали грани пересекаются в её центре — площадка обязана назвать это пересечением.
  await expect(pointDefs(page).filter({ hasText: 'пересечение' })).toHaveCount(1);
});

test('продолжение включается действием отрезка и по нему ставится точка', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);

  await drawnRows(page).filter({ hasText: 'AB₁' }).click();
  const extend = page.getByRole('button', { name: 'Продолжить прямую' });
  await expect(extend).toHaveAttribute('aria-pressed', 'false');
  await extend.click();
  await expect(page.getByRole('button', { name: 'Убрать продолжение' })).toHaveAttribute('aria-pressed', 'true');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // За концом B1 по той же прямой — это уже вне куба, на пунктире.
  await clickScene(page, [b1[0] + (b1[0] - a[0]) * 0.25, b1[1] + (b1[1] - a[1]) * 0.25]);

  // Инспектор отрезка занимает колонку целиком — список точек ждёт в каталоге.
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'на прямой' })).toHaveCount(1);
});

/**
 * «Продолжить ребро AB» — первый ход школьного метода следов, и до сих пор ребро этого
 * не умело: продолжить можно было только проведённую линию, а второй отрезок поверх ребра
 * площадка не пускает. Продолжение стало оформлением самого ребра: линия по-прежнему
 * приходит из граней оболочки (D-030), а по пунктиру за вершиной можно ставить точки —
 * ровно как по продолжению построенного отрезка.
 */
test('ребро продолжается действием, и по продолжению ставится точка', async ({ page }) => {
  const [a, a1] = await vertexSpots(page, ['A', 'A1']);

  await openObjectCatalog(page);
  const edges = page.locator('[data-catalog-group="edges"]');
  await edges.locator('.catalog-group__toggle').click();
  await edges.locator('.object-row').filter({ hasText: 'AA₁' }).first().click();

  // Имя объекта живёт в шапке маршрута колонки и следует тому, что нарисовано.
  const heading = page.locator('.context-panel__head strong');
  await expect(heading).toHaveText('Ребро AA₁');
  await page.getByRole('button', { name: 'Продолжить прямую' }).click();
  await expect(heading).toHaveText('Прямая AA₁');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // За вершиной A₁ по той же прямой — это уже вне куба, на пунктире.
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
  const middle = (one: readonly [number, number], two: readonly [number, number]): [number, number] =>
    [(one[0] + two[0]) / 2, (one[1] + two[1]) / 2];
  const [a, b, b1, a1] = await vertexSpots(page, ['A', 'B', 'B1', 'A1']);

  // A line from A to a point on the edge BB₁ leaves the cube's own directions: whatever
  // share of that edge the click lands on, the line meets the line of the top edge A₁B₁
  // past the vertex B₁ and past its own end.
  const m = middle(b, b1);
  await drawSegment(page, a, m);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  await clickScene(page, middle(a, m));
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'segment');
  await page.getByRole('button', { name: 'Построить точку пересечения с другой прямой…', exact: true }).click();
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

test('точка на отрезке остаётся на нём при переносе вершины', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);
  const before = await pointDefs(page).first().textContent();

  // Тащим вершину: определение точки не меняется, меняется только её место.
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  await page.mouse.move(box.x + box.width * spot[0], box.y + box.height * spot[1]);
  await page.mouse.down();
  for (let step = 1; step <= 6; step += 1) {
    await page.mouse.move(box.x + box.width * (spot[0] + 0.012 * step), box.y + box.height * spot[1]);
  }
  await page.mouse.up();

  await expect(pointDefs(page).first()).toHaveText(before ?? '');
});

/**
 * Esc — лестница выхода. Проверяется порядок ступенек: пока начатое действие есть,
 * нажатие отменяет только его и инструмент не трогает; когда отменять нечего, то же
 * нажатие возвращает рабочее место в исходное положение.
 */
test('Esc сначала отменяет начатое, а потом возвращает рабочее место в исходное', async ({ page }) => {
  const [a] = await vertexSpots(page, ['A']);
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, a);
  await expect(page.locator('.center-status')).toContainText('Отрезок начат в');

  // Первое нажатие снимает начатый отрезок, но остаётся в том же инструменте.
  await page.keyboard.press('Escape');
  await expect(page.locator('.center-status')).not.toContainText('Отрезок начат в');
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' })).toHaveAttribute('aria-pressed', 'true');
  await expect(drawnRows(page)).toHaveCount(0);

  // Второе — уже нечего отменять: инструмент «Выбрать» и обзор в левой колонке.
  await page.keyboard.press('Escape');
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.column--left [data-figure-route]').first())
    .toHaveAttribute('data-figure-route', 'overview');
});

test('Esc снимает выделение объекта и закрывает его инспектор', async ({ page }) => {
  const [a, b1] = await vertexSpots(page, ['A', 'B1']);
  await drawSegment(page, a, b1);
  await drawnRows(page).last().click();
  await expect(page.getByTestId('segment-inspector')).toHaveCount(1);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('segment-inspector')).toHaveCount(0);
  await expect(page.locator('.column--left [data-figure-route]').first())
    .toHaveAttribute('data-figure-route', 'overview');
});

/**
 * Ожидание данных задачи — начатое дело, а не состояние по умолчанию. Прежде площадка
 * встречала им и после перезагрузки, и после «Новой задачи»: плашка над чертежом требовала
 * выбрать точку, а щелчок по фигуре попадал в условие вместо выделения объекта.
 */
test('перезагрузка не включает выбор данных задачи, а Esc его останавливает', async ({ page }) => {
  await expect(page.locator('.capture-bar')).toHaveCount(0);

  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.capture-bar')).toHaveCount(0);

  // Ожидание данных включает явное действие — щелчок по строке слота в правой колонке.
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(page);
  await page.locator('.column--right').getByRole('button', { name: /Выбрать на чертеже/ }).first().click();
  await expect(page.locator('.capture-bar')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
});

/**
 * One line, one name — gathered from every surface that writes one down.
 *
 * The ends of a drawn segment are stored in the order the pencil went, and the surfaces
 * used to spell that order out one by one: a segment drawn from C to A read «отрезок CA»
 * in the strip, in the heading of its own menu and in the row of «Все объекты», beside a
 * statement calling the same line AC. The names are compared with each other rather than
 * with a word written into the test, so a surface that forgets the rule is caught here
 * whatever the cube happens to be called.
 */
function sameNameEverywhere(names: Record<string, string>): void {
  const values = Object.values(names);
  expect(values[0], `собрано: ${JSON.stringify(names)}`).not.toBe('');
  for (const [where, name] of Object.entries(names)) {
    expect(`${where}: ${name}`).toBe(`${where}: ${values[0]}`);
  }
}

test('проведённый в обратную сторону отрезок назван одинаково на всех поверхностях', async ({ page }) => {
  const [c, a] = await vertexSpots(page, ['C', 'A']);
  await drawSegment(page, c, a);
  await expect(drawnRows(page)).toHaveCount(1);

  const names: Record<string, string> = {};
  names['строка каталога'] = ((await drawnRows(page).first().locator('.object-row__copy strong').innerText())).trim();

  // The row opens the inspector of that very segment: its heading and its «Вектор» switch.
  await drawnRows(page).first().click();
  const inspector = page.getByTestId('segment-inspector');
  await expect(inspector).toHaveCount(1);
  names['заголовок инспектора'] = ((await page.locator('.context-panel__head strong').innerText()))
    .replace('Отрезок ', '').trim();
  names['переключатель «Вектор»'] = ((await inspector.getByRole('radio', { name: /^Отрезок / })
    .or(inspector.getByRole('button', { name: /^Отрезок / })).first().innerText()))
    .replace('Отрезок ', '').trim();

  // The strip under the drawing, for the same segment picked on the drawing itself.
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  const middle: [number, number] = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
  await clickScene(page, middle);
  await expect(page.locator('.center-status')).toContainText('Выбран отрезок');
  names['строка состояния'] = ((await page.locator('.center-status__text').first().innerText()))
    .replace(/^.*Выбран отрезок /s, '').replace(/ —.*$/s, '').trim();

  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(
    bounds.x + bounds.width * middle[0],
    bounds.y + bounds.height * middle[1],
    { button: 'right' },
  );
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  names['заголовок меню'] = ((await menu.locator('.scene-context-menu__title').innerText()))
    .replace('Отрезок ', '').trim();

  // The same line inside the sentence, filled from the object's own menu.
  await menu.getByRole('menuitem', { name: /В условие: Первая прямая/ }).click();
  names['токен условия'] = ((await page
    .locator('.statement-token--taskField .statement-token__value').first().innerText())).trim();

  sameNameEverywhere(names);
});

/**
 * A vector is named by its arrow — the word and the letters both — where React writes it.
 *
 * The row of «Все объекты» and the «Вектор» switch of the inspector are the two surfaces the
 * unit sweep can only reach through the rule they call (`lineNaming`, `lineHeading` in
 * `src/app/segmentNames.ts`); here they are the real thing. The same line is read twice: as a
 * plain segment, where the undirected word keeps the canonical name whichever way the pencil
 * went, and with the arrow on, where «вектор» is a directed word and has to spell the ends
 * the arrow is drawn between. The letters are taken off the page, so the check does not have
 * to know what this cube's vertices are called — only that the two readings differ, which is
 * what says the arrow is being followed rather than the canon.
 */
test('вектор назван по стрелке — и словом, и буквами — в каталоге и в переключателе', async ({ page }) => {
  const [c, a] = await vertexSpots(page, ['C', 'A']);
  // Drawn from C to A: the stored order runs against the name, so a surface that spells the
  // stored order out is telling on itself.
  await drawSegment(page, c, a);
  const row = () => drawnRows(page).first();
  await expect(drawnRows(page)).toHaveCount(1);
  const undirected = ((await row().locator('.object-row__copy strong').innerText())).trim();
  await expect(row()).toContainText('построенный отрезок');

  await row().click();
  const inspector = page.getByTestId('segment-inspector');
  await expect(inspector).toHaveCount(1);
  const arrow = inspector.getByRole('radio', { name: /^Вектор .+ → .+$/ })
    .or(inspector.getByRole('button', { name: /^Вектор .+ → .+$/ })).first();
  await arrow.click();

  const [from, to] = ((await arrow.innerText()).replace('Вектор ', '')).split('→').map((end) => end.trim());
  expect(from).not.toBe('');
  // The arrow reverses the canonical pair, and that is the whole point of reading it here.
  expect(`${from}${to}`).not.toBe(undirected);
  await expect(page.locator('.context-panel__head strong')).toHaveText(`Вектор ${from}${to}`);
  // The off position of the same switch keeps the undirected word and the canonical letters.
  await expect(inspector.getByRole('radio', { name: /^Отрезок / })
    .or(inspector.getByRole('button', { name: /^Отрезок / })).first())
    .toHaveText(`Отрезок ${undirected}`);

  await openObjectCatalog(page);
  await expect(row().locator('.object-row__copy strong')).toHaveText(`${from}${to}`);
  await expect(row()).toContainText('построенный вектор');
  await expect(row()).toContainText(`${from} → ${to}`);
});

/**
 * The sentences about taking a line off the drawing name it too, and by the same rule: the
 * line the teacher is told about must be the line they see in the list they clicked.
 */
test('сообщения о скрытии и удалении называют отрезок так же, как каталог', async ({ page }) => {
  const [c, a] = await vertexSpots(page, ['C', 'A']);
  await drawSegment(page, c, a);
  const row = drawnRows(page).first();
  const name = ((await row.locator('.object-row__copy strong').innerText())).trim();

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
test('ребро названо одинаково в каталоге, в заголовке и в списке объектов условия', async ({ page }) => {
  const group = page.locator('[data-catalog-group="edges"]');
  await group.locator('.catalog-group__toggle').click();
  const rows = group.locator('.object-row');
  await expect(rows).toHaveCount(12);
  const titles = (await rows.locator('.object-row__copy strong').allInnerTexts()).map((title) => title.trim());

  await rows.first().click();
  const heading = ((await page.locator('.context-panel__head strong').innerText()))
    .replace('Ребро ', '').trim();
  expect(heading).toBe(titles[0]);

  // Every edge at once: the statement offers its own list of lines, built by the same rule.
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  const offered = (await page.locator('.statement-picker__group[aria-label="Прямые"] button').allInnerTexts())
    .map((label) => label.replace('Прямая ', '').trim());
  for (const title of titles) expect(offered, title).toContain(title);
});
