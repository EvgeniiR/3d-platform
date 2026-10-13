import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseCameraView, chooseMethod, drawerSettled, dragScene, exitWalkthrough, nextFrames, pointLabelAnchors, steadyReading, useCoarsePointer, waitForScene, openLibraryTaskWithMethod, openWalkthrough } from './helpers';

/**
 * The problem drawer on a notebook screen: what it leaves of the drawing, how tall its chrome
 * is, and the one line the method choice is — in the column and on the walkthrough's card (D-091).
 */

const CUBE = 'Куб: сечение через середины рёбер';
const PRISM = 'Призма: прямая A₁L и плоскость ABC';

async function openTask(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Все задачи' }).click();
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await library.locator('.library-item').filter({ hasText: title }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

async function start(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await waitForScene(page);
}

/** The drawer is opened by its tab, which names it and closes it. */
async function openDrawer(page: Page): Promise<void> {
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача', exact: true }).click();
  await expect(page.locator('.workspace')).toHaveClass(/workspace--panel-right/);
  await expect.poll(async () => (await page.locator('.column--right').boundingBox())!.x).toBeLessThan(width(page));
  await nextFrames(page);
}
const width = (page: Page): number => page.viewportSize()!.width;

const methodLine = (page: Page) => page.locator('.method-line');
const change = (page: Page) => page.getByRole('button', { name: /^Сменить/ });

test('the method is one line before and after solving, and “Change” opens the choice in place', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  // The section opens with the trace method; this check reads the one-line choice of the coordinate one.
  await chooseMethod(page, 'coordinate');
  // The choice is one line from the start: the method, and a button that opens the list.
  await expect(methodLine(page)).toContainText(/Метод решения:\s*Координатно-векторный/);
  await expect(page.getByRole('group', { name: 'Метод решения', exact: true })).toHaveCount(0);
  const before = (await page.locator('.solution-method').boundingBox())!.height;
  expect(before).toBeLessThanOrEqual(64);
  expect((await change(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);

  const card = await openWalkthrough(page);
  // On the card the same line stands: the method and the way to change it.
  await expect(card.locator('.method-line')).toContainText('Координатно-векторный');
  const line = await card.locator('.solution-method').boundingBox();
  expect(line!.height).toBeLessThanOrEqual(64);

  // Opened, the choice is one radio per method, each with what it does — said once.
  const open = card.getByRole('button', { name: /^Сменить/ });
  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  const group = card.getByRole('group', { name: 'Метод решения', exact: true });
  await expect(group).toBeVisible();
  await expect(card.locator('.method-option')).toHaveCount(4);
  await expect(group.locator('input[type="radio"]:checked')).toHaveAttribute('value', 'coordinate');
  const description = 'Координаты точек, направляющие векторы и нормали плоскостей.';
  await expect(card.getByText(description, { exact: true })).toHaveCount(1);
  for (const option of await card.locator('.method-option').all()) {
    expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }

  // Choosing a method folds the list, returns the focus to its button and restarts the solution.
  await group.locator('input[value="synthetic"]').click();
  await expect(group).toHaveCount(0);
  await expect(open).toBeFocused();
  // The new argument is prepared at once, and its answer is hidden again.
  await expect(card.locator('.answer__value')).toHaveCount(0);
  await expect(card.locator('.method-line')).toContainText('Геометрический');
});

test('the reason a method is unavailable is said once, and its row points at it', async ({ page }) => {
  await start(page, 1366, 768);
  await openLibraryTaskWithMethod(page, 'Куб: уравнение плоскости BDC₁', 'synthetic');
  await openDrawer(page);
  const reason = page.locator('.solution-method__reason');
  await expect(reason).toHaveCount(1);
  const text = (await reason.textContent())!.trim();
  await change(page).click();
  // The chosen method's row says “reason above” instead of repeating it, and cannot be pressed again.
  const chosen = page.locator('.method-option').filter({ has: page.locator('input[value="synthetic"]') });
  await expect(chosen).toContainText('Не подходит — причина выше.');
  await expect(chosen).not.toContainText(text);
  await expect(chosen.locator('input')).toBeDisabled();
  // A method that does fit is a radio that can be chosen.
  await expect(page.locator('.method-option input[value="coordinate"]')).toBeEnabled();
});

test('a refusal of the volume method names the trace method where it answers', async ({ page }) => {
  await start(page, 1366, 768);
  await openLibraryTaskWithMethod(page, CUBE, 'volume');
  await openDrawer(page);
  await expect(page.locator('.solution-method__reason')).toContainText('метод следов');
});

test('the drawer has no title row of its own: the tab names it, and the keyboard still closes it', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  const aside = (await page.locator('.column--right').boundingBox())!;
  const scroll = (await page.locator('.column--right .column__scroll').boundingBox())!;
  expect(scroll.y - aside.y).toBeLessThanOrEqual(2);
  await expect(page.locator('.column--right .column__head > span').first()).toBeHidden();
  const collapse = page.getByRole('button', { name: 'Скрыть колонку «Задача»', exact: true });
  // Unfocused it is neither seen nor a place a press can land.
  expect(await collapse.evaluate((button) => getComputedStyle(button).pointerEvents)).toBe('none');
  await collapse.focus();
  expect(await collapse.evaluate((button) => getComputedStyle(button).opacity)).toBe('1');
  await page.keyboard.press('Enter');
  await expect(page.locator('.workspace')).toHaveClass(/workspace--right-closed/);
  await expect(page.locator('.workspace__tabs').getByRole('button', { name: 'Задача', exact: true })).toBeFocused();

  // A wide screen has no tab row over the column: its title row stays.
  await page.setViewportSize({ width: 1680, height: 1000 });
  await nextFrames(page);
  await page.locator('.column-stub--right').click();
  await expect(page.locator('.column--right .column__head > span').first()).toBeVisible();
});

test('the status strip sends the teacher to the walkthrough, and speaks of the step once it is open', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  await expect(page.locator('.center-status')).toContainText('«Разбор решения» в панели «Задача»');
  await openWalkthrough(page);
  await expect(page.locator('.center-status')).toContainText('Разбор решения: шаг 0 из');
  await expect(page.locator('.center-status')).not.toContainText('в панели');
  await exitWalkthrough(page);
  await expect(page.locator('.center-status')).toContainText('Решение готово — шаги и ответ в «Разборе решения»');
});

/**
 * The fit of the scene stands the figure in what the open drawer leaves. Swept over window
 * sizes and over figures of different shape: every vertex label anchor lies left of the
 * drawer. The geometry of the fit over viewing directions is swept in `frame.test.ts`.
 */
for (const [w, h] of [[1366, 768], [1280, 720], [1100, 700]] as const) {
  for (const title of [CUBE, PRISM]) {
    test(`“fit” stands the figure left of the open drawer at ${w}×${h}: ${title}`, async ({ page }) => {
      await start(page, w, h);
      await openTask(page, title);
      await openDrawer(page);
      await chooseCameraView(page, 'вписать');
      await nextFrames(page, 4);
      const canvas = (await page.locator('.viewport canvas').boundingBox())!;
      const drawer = (await page.locator('.column--right').boundingBox())!;
      const edge = drawer.x - canvas.x;
      const anchors = await pointLabelAnchors(page);
      expect(anchors.length).toBeGreaterThanOrEqual(6);
      for (const anchor of anchors) {
        expect(anchor.x, anchor.id).toBeLessThan(edge - 4);
        expect(anchor.x, anchor.id).toBeGreaterThan(0);
        expect(anchor.y, anchor.id).toBeGreaterThan(0);
        expect(anchor.y, anchor.id).toBeLessThan(canvas.height);
      }
    });
  }
}

/** The turn's glide ends in drift of hundredths of a pixel; a refit would move the labels by tens. */
function expectNear(actual: { id: string; x: number; y: number }[], expected: { id: string; x: number; y: number }[]): void {
  expect(actual.map((anchor) => anchor.id)).toEqual(expected.map((anchor) => anchor.id));
  actual.forEach((anchor, index) => {
    expect(Math.abs(anchor.x - expected[index].x), anchor.id).toBeLessThan(0.5);
    expect(Math.abs(anchor.y - expected[index].y), anchor.id).toBeLessThan(0.5);
  });
}

const tab = (page: Page) => page.locator('.workspace__tabs').getByRole('button', { name: 'Задача', exact: true });

test('an untouched frame follows the drawer: opening it stands the figure left of it, closing it frames the whole canvas', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  const whole = await pointLabelAnchors(page);
  await openDrawer(page);
  await nextFrames(page, 4);
  const canvas = (await page.locator('.viewport canvas').boundingBox())!;
  const edge = (await page.locator('.column--right').boundingBox())!.x - canvas.x;
  const beside = await pointLabelAnchors(page);
  expect(Math.max(...beside.map((anchor) => anchor.x))).toBeLessThan(edge - 4);
  expect(beside).not.toEqual(whole);
  await tab(page).click();
  await expect(page.locator('.workspace')).toHaveClass(/workspace--right-closed/);
  await nextFrames(page, 4);
  expect(await pointLabelAnchors(page)).toEqual(whole);
});

test('once the teacher has turned the camera, opening and closing a drawer never moves it', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await dragScene(page, [0.15, 0.3], [0.3, 0.4]);
  // The turn glides to a stop; the reading is taken once it has.
  const turned = await steadyReading(page, () => pointLabelAnchors(page), 'the camera after the turn');
  await openDrawer(page);
  await nextFrames(page, 4);
  expectNear(await pointLabelAnchors(page), turned);
  await tab(page).click();
  await expect(page.locator('.workspace')).toHaveClass(/workspace--right-closed/);
  await nextFrames(page, 4);
  await openDrawer(page);
  await nextFrames(page, 4);
  expectNear(await pointLabelAnchors(page), turned);
});

test('the construction drawer clears the drawing header at the stacked walkthrough boundary', async ({ page }) => {
  await useCoarsePointer(page);
  await start(page, 760, 900);
  await openTask(page, CUBE);
  await openDrawer(page);
  await openWalkthrough(page);
  const before = await page.locator('.viewport canvas').boundingBox();
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).click();
  const drawer = page.locator('.column--left');
  await drawerSettled(drawer);
  const header = (await page.locator('.center-tabs').boundingBox())!;
  expect((await drawer.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect(await page.locator('.viewport canvas').boundingBox()).toEqual(before);
  await page.locator('.center-tabs [data-practice-target="view-menu"]').click();
});

test('the step in focus is written larger on the card than in a row, and never below the floor of the scale', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  const card = await openWalkthrough(page);
  await card.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await card.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  const size = async (selector: string) => card.locator(selector).first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  const row = await size('.steps > li:not(.is-current) .step__title');
  const focused = await size('.step.is-current .step__title');
  const note = await size('.step__note');
  // Instructional text is never below the 13 px floor of the scale; the step read from the class is larger.
  expect(row).toBeGreaterThanOrEqual(13);
  expect(note).toBeGreaterThanOrEqual(13);
  expect(focused).toBeGreaterThan(row);
  expect(note).toBeGreaterThan(row);
  await expect(card.locator('.method-line')).toBeVisible();
  await expect(card.getByRole('group', { name: 'Метод решения', exact: true })).toHaveCount(0);
  expect((await card.getByRole('button', { name: /^Сменить/ }).boundingBox())!.height).toBeGreaterThanOrEqual(40);
});

for (const title of [CUBE, 'Куб: плоскость через C₁M параллельно BD₁', PRISM, 'Пирамида: прямая через K параллельно SC', 'Куб: вид многогранника с вершинами в центрах граней',
  // A long trace solution, and a proof.
  'Куб: сечение через точки на AB, AA₁ и C₁D₁', 'Параллелепипед: ребро AA₁ и плоскость DD₁C₁']) {
  test(`at 1366 the answer is on the first screen of the walkthrough: ${title}`, async ({ page }) => {
    await start(page, 1366, 768);
    await openTask(page, title);
    await openDrawer(page);
    const card = await openWalkthrough(page);
    await expect(card.locator('.answer')).toBeVisible();
    const answer = (await card.locator('.answer').boundingBox())!;
    const scroll = (await card.locator('.walkthrough__scroll').boundingBox())!;
    const controls = (await card.locator('.walkthrough__nav').boundingBox())!;
    // The answer is under the scrolling part and over the controls, whole, without any scrolling.
    expect(answer.y).toBeGreaterThanOrEqual(scroll.y + scroll.height - 1);
    expect(answer.y + answer.height).toBeLessThanOrEqual(controls.y + 1);
  });
}

test('on the card a fine pointer sets the statement objects at the height of the text', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  const token = page.locator('.statement-token__value').first();
  const editing = (await token.boundingBox())!.height;
  expect(editing).toBeGreaterThanOrEqual(40);
  const card = await openWalkthrough(page);
  await expect(card.locator('.statement--linked-view')).toBeVisible();
  for (const chip of await card.locator('.statement--linked-view .statement-token__value').all()) {
    expect((await chip.boundingBox())!.height).toBeLessThanOrEqual(30);
  }
  // Back to the task, the editor brings the full size back.
  await exitWalkthrough(page);
  await expect(page.locator('.workspace')).toHaveClass(/workspace--panel-right/);
  expect((await page.locator('.statement-token__value').first().boundingBox())!.height).toBeGreaterThanOrEqual(40);
});

test('the notes button remains reachable above the open drawer', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  await drawerSettled(page.locator('.column--right'));
  const button = page.getByRole('button', { name: 'Пометки', exact: true });
  const notes = (await button.boundingBox())!;
  const drawer = (await page.locator('.column--right').boundingBox())!;
  expect(notes.y + notes.height).toBeLessThanOrEqual(drawer.y);
  expect(await button.evaluate(element => {
    const box = element.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button') === element;
  })).toBe(true);
});
