import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseCameraView, chooseMethod, dragScene, nextFrames, pointLabelAnchors, steadyReading, waitForScene } from './helpers';

/**
 * The task drawer on a notebook screen: what it leaves of the drawing, how tall its chrome
 * is, and the one line the method choice becomes once the task is solved (D-091).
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
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(page.locator('.workspace')).toHaveClass(/workspace--panel-right/);
  await expect.poll(async () => (await page.locator('.column--right').boundingBox())!.x).toBeLessThan(width(page));
  await nextFrames(page);
}
const width = (page: Page): number => page.viewportSize()!.width;

const methodLine = (page: Page) => page.locator('.method-line');
const change = (page: Page) => page.getByRole('button', { name: /^Сменить/ });

test('a solved task shows its method as one line, and “Change” opens the choice in place', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  // The section opens with the trace method; this check reads the one-line choice of the coordinate one.
  await chooseMethod(page, 'coordinate');
  const select = page.getByLabel('Метод решения', { exact: true });
  // While the task is prepared the choice stands open, the comparison folded under its summary.
  await expect(select).toBeVisible();
  await expect(methodLine(page)).toHaveCount(0);
  const before = (await page.locator('.solution-method').boundingBox())!.height;

  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await expect(methodLine(page)).toContainText('Метод');
  await expect(methodLine(page)).toContainText('Координатно-векторный');
  await expect(select).toHaveCount(0);
  const line = await page.locator('.solution-method').boundingBox();
  expect(line!.height).toBeLessThanOrEqual(64);
  expect(line!.height).toBeLessThan(before / 2);
  expect((await change(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);

  // Opened, the same choice with its comparison: each text once.
  await change(page).click();
  await expect(change(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(select).toBeVisible();
  const description = 'Координаты точек, направляющие векторы и нормали плоскостей.';
  // The chosen method's description is read on request, from the "?" beside the label.
  await expect(page.locator('.task-panel').getByText(description, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Пояснение: Метод решения', exact: true }).click();
  await expect(page.locator('.task-panel').getByText(description, { exact: true })).toHaveCount(1);
  await expect(page.locator('.solution-method__options li')).toHaveCount(4);
  // The list markers are gone.
  expect(await page.locator('.solution-method__options').evaluate((list) => getComputedStyle(list).listStyleType)).toBe('none');
  for (const option of await page.locator('.solution-method__options button').all()) {
    expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }

  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await expect(select).toHaveCount(0);
  await expect(change(page)).toBeFocused();

  // Changing the method through the comparison folds the choice and restarts the solution.
  await change(page).click();
  await page.locator('.solution-method__options').getByRole('button', { name: 'Геометрический', exact: true }).click();
  // The new argument is prepared at once, as in presentation, and its answer is hidden again.
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(methodLine(page)).toContainText('Геометрический');
});

test('the reason a method is unavailable is said once, and the comparison points at it', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, 'Куб: уравнение плоскости BDC₁');
  await openDrawer(page);
  await chooseMethod(page, 'synthetic');
  const reason = page.locator('.solution-method__reason');
  await expect(reason).toHaveCount(1);
  const text = (await reason.textContent())!.trim();
  await page.getByText('Сравнить методы', { exact: true }).click();
  // The chosen method's row in the comparison says “reason above” instead of repeating it.
  const chosen = page.locator('.solution-method__options li').filter({ has: page.getByRole('button', { name: 'Геометрический', exact: true }) });
  await expect(chosen).toContainText('Не подходит — причина выше.');
  await expect(chosen).not.toContainText(text);
  // The chosen method's description is not repeated in the comparison either.
  const description = 'Планиметрия: теоремы Пифагора, косинусов и Герона, подобие, перпендикуляры и параллельное проектирование.';
  await page.getByRole('button', { name: 'Пояснение: Метод решения', exact: true }).click();
  await expect(page.locator('.task-panel').getByText(description, { exact: true })).toHaveCount(1);
});

test('a refusal of the volume method names the trace method where it answers', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  await chooseMethod(page, 'volume');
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
  const collapse = page.getByRole('button', { name: 'Скрыть колонку «Задача и решение»', exact: true });
  // Unfocused it is neither seen nor a place a press can land.
  expect(await collapse.evaluate((button) => getComputedStyle(button).pointerEvents)).toBe('none');
  await collapse.focus();
  expect(await collapse.evaluate((button) => getComputedStyle(button).opacity)).toBe('1');
  await page.keyboard.press('Enter');
  await expect(page.locator('.workspace')).toHaveClass(/workspace--right-closed/);
  await expect(page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true })).toBeFocused();

  // A wide screen has no tab row over the column: its title row stays.
  await page.setViewportSize({ width: 1680, height: 1000 });
  await nextFrames(page);
  await page.locator('.column-stub--right').click();
  await expect(page.locator('.column--right .column__head > span').first()).toBeVisible();
});

test('the status strip stops pointing at the panel once it is open', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await expect(page.locator('.center-status')).toContainText('Задача решена');
  await expect(page.locator('.center-status')).not.toContainText('Задача решена —');
  await expect(page.locator('.center-status')).not.toContainText('в панели');
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(page.locator('.workspace')).toHaveClass(/workspace--right-closed/);
  await expect(page.locator('.center-status')).toContainText('Задача решена — «Задача и решение» → шаги и ответ');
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

const tab = (page: Page) => page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true });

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

test('presentation shows the method as a line, and the text of a step is larger than while preparing', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  const size = async (selector: string) => page.locator(selector).first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  const titlePrepared = await size('.step__title');
  const notePrepared = await size('.step__note');
  // Instructional text is never below the 13 px floor of the scale.
  expect(titlePrepared).toBeGreaterThanOrEqual(13);
  expect(notePrepared).toBeGreaterThanOrEqual(13);

  await page.getByRole('button', { name: 'Режим показа', exact: true }).click();
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(methodLine(page)).toBeVisible();
  await expect(page.getByLabel('Метод решения', { exact: true })).toHaveCount(0);
  expect((await change(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
  const scroll = (await page.locator('.column--right .column__scroll').boundingBox())!;
  const aside = (await page.locator('.column--right').boundingBox())!;
  expect(scroll.y - aside.y).toBeLessThanOrEqual(2);
  // Entering presentation prepares the solution; open a step to read its text.
  const first = page.getByRole('button', { name: 'Показать первый шаг', exact: true });
  if (await first.isVisible()) await first.click();
  expect(await size('.step__title')).toBeGreaterThan(titlePrepared);
  expect(await size('.step__note')).toBeGreaterThan(notePrepared);
});

for (const title of [CUBE, 'Куб: плоскость через C₁M параллельно BD₁', PRISM, 'Пирамида: прямая через K параллельно SC', 'Куб: вид многогранника с вершинами в центрах граней',
  // A long trace solution, and a proof.
  'Куб: сечение через точки на AB, AA₁ и C₁D₁', 'Параллелепипед: ребро AA₁ и плоскость DD₁C₁']) {
  test(`at 1366 the answer card is on the first screen after “Solve”: ${title}`, async ({ page }) => {
    await start(page, 1366, 768);
    await openTask(page, title);
    await openDrawer(page);
    await page.getByRole('button', { name: 'Решить', exact: true }).click();
    await expect(page.locator('.answer')).toBeVisible();
    const answer = (await page.locator('.answer').boundingBox())!;
    const scroll = (await page.locator('.column--right .column__scroll').boundingBox())!;
    const controls = (await page.locator('.steps-controls').boundingBox())!;
    expect(answer.y).toBeGreaterThanOrEqual(scroll.y);
    expect(answer.y + answer.height).toBeLessThanOrEqual(Math.min(scroll.y + scroll.height, controls.y) + 1);
  });
}

test('in read mode a fine pointer sets the statement objects at the height of the text', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  const token = page.locator('.statement-token__value').first();
  const editing = (await token.boundingBox())!.height;
  expect(editing).toBeGreaterThanOrEqual(40);
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await expect(page.locator('.statement--linked-view')).toBeVisible();
  for (const chip of await page.locator('.statement--linked-view .statement-token__value').all()) {
    expect((await chip.boundingBox())!.height).toBeLessThanOrEqual(30);
  }
  // Editing again brings the full size back.
  await page.getByLabel('Задача', { exact: true }).getByRole('button', { name: 'Изменить', exact: true }).click();
  expect((await page.locator('.statement-token__value').first().boundingBox())!.height).toBeGreaterThanOrEqual(40);
});

test('the notes button stays in the strip the open drawer leaves', async ({ page }) => {
  await start(page, 1366, 768);
  await openTask(page, CUBE);
  await openDrawer(page);
  const notes = (await page.getByRole('button', { name: 'Пометки', exact: true }).boundingBox())!;
  const drawer = (await page.locator('.column--right').boundingBox())!;
  expect(notes.x + notes.width).toBeLessThanOrEqual(drawer.x);
});
