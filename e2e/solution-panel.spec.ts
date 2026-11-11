import {
  openMethodChoice,
  openWorkPanel,
  openTaskFields,
  openStatementEditor,
  chooseCameraView,
  chooseMethod,
  dragScene,
  drawerSettled,
  exitWalkthrough,
  nextFrames,
  openLibraryTaskWithMethod,
  openTaskbookTask,
  openWalkthrough,
  showAnswer,
  pointLabelAnchors,
  steadyReading,
  useCoarsePointer,
  waitForScene,
} from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The retained authoring/reading panel: method choice, keyboard access, camera and step context (D-091).
 */

const CUBE = 'Куб: сечение через середины рёбер';
const PRISM = 'Призма: прямая A₁L и плоскость ABC';

async function start(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await waitForScene(page);
}

/** Navigate through the visible retained Problem tab. */
async function openDrawer(page: Page): Promise<void> {
  await openWorkPanel(page, 'problem');
  await expect(page.locator('#work-problem')).toBeVisible();
  await drawerSettled(page.locator('.work-panel'));
  await nextFrames(page);
}

test('authoring and Solution keep the selected method visible and expose alternatives explicitly', async ({ page }) => {
  await start(page, 1366, 768);
  await openTaskbookTask(page, CUBE);
  await openDrawer(page);
  await chooseMethod(page, 'coordinate');
  // Authoring names the selected method; its explicit change action exposes scopes before Solution.
  await expect(page.locator('#work-problem .method-line__choice')).toHaveAttribute('aria-expanded', 'false');
  const authoring = await openMethodChoice(page);
  await expect(authoring).toBeVisible();
  await expect(authoring.locator('input[type="radio"]:checked')).toHaveAttribute('value', 'coordinate');
  await expect(authoring.locator('.method-option')).toHaveCount(4);
  for (const option of await authoring.locator('.method-option').all())
    expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(40);

  const card = await openWalkthrough(page);
  // On the card the same line stands: the method and the way to change it.
  await expect(card.locator('.method-line')).toContainText('Координатно-векторный');
  const line = await card.locator('.solution-method').boundingBox();
  expect(line!.height).toBeLessThanOrEqual(64);

  // Opened, the choice is one radio per method, each with what it does — said once.
  const open = card.getByRole('button', { name: /^Метод решения:/ });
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
  await group.locator('input[value="traces"]').click();
  await expect(group).toHaveCount(0);
  await expect(open).toBeFocused();
  // The new argument is prepared at once, and its answer is hidden again.
  await expect(card.locator('.answer__value')).toHaveCount(0);
  await expect(card.locator('.method-line')).toContainText('Метод следов');
});

test('the reason a method is unavailable is said once, and its row points at it', async ({ page }) => {
  await start(page, 1366, 768);
  await openLibraryTaskWithMethod(page, 'Куб: уравнение плоскости BDC₁', 'synthetic');
  await openDrawer(page);
  const reason = page.locator('#work-problem .solution-method__reason');
  await expect(reason).toHaveCount(1);
  const text = (await reason.textContent())!.trim();
  // The selected refusal stays in the summary even while the choice is closed.
  await expect(page.locator('#work-problem .method-option')).toHaveCount(0);
  await openMethodChoice(page);
  // The chosen method's row points at the existing reason and cannot be pressed again.
  const chosen = page.locator('#work-problem .method-option').filter({ has: page.locator('input[value="synthetic"]') });
  await expect(chosen).toContainText('Не подходит — причина выше.');
  await expect(chosen).not.toContainText(text);
  await expect(chosen.locator('input')).toBeDisabled();
  // A method that does fit is a radio that can be chosen.
  await expect(page.locator('#work-problem .method-option input[value="coordinate"]')).toBeEnabled();
});

test('a refusal of the volume method names the trace method where it answers', async ({ page }) => {
  await start(page, 1366, 768);
  await openLibraryTaskWithMethod(page, CUBE, 'volume');
  await openDrawer(page);
  await expect(page.locator('#work-problem .solution-method__reason')).toContainText('метод следов');
});

test('persistent work tabs keep their panel visible and support keyboard navigation', async ({ page }) => {
  await start(page, 1366, 768);
  await openTaskbookTask(page, CUBE);
  await openDrawer(page);
  const navigation = page.locator('.work-panel__navigation');
  const problem = navigation.getByRole('tab', { name: 'Задача', exact: true });
  await expect(problem).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: /^(Скрыть рабочую панель|Показать панель)$/ })).toHaveCount(0);
  const construction = navigation.getByRole('tab', { name: 'Построение', exact: true });
  await construction.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#work-construction')).toBeVisible();
  await expect(page.locator('#work-problem')).toHaveAttribute('inert', '');
  await page.setViewportSize({ width: 1680, height: 1000 });
  await problem.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#work-problem')).toBeVisible();
  await expect(problem).toHaveAttribute('aria-selected', 'true');
});

test('the status strip sends the teacher to the walkthrough, and speaks of the step once it is open', async ({ page }) => {
  await start(page, 1366, 768);
  await openTaskbookTask(page, CUBE);
  await openDrawer(page);
  await expect(page.locator('.center-status')).toContainText('«Разбор решения» в панели «Задача»');
  await openWalkthrough(page);
  await expect(page.locator('.center-status')).toContainText('Разбор решения: шаг 0 из');
  await expect(page.locator('.center-status')).not.toContainText('в панели');
  await exitWalkthrough(page);
  await expect(page.locator('.center-status')).toContainText('Решение готово — шаги и ответ в «Разборе решения»');
});

/**
 * Fit keeps every projected vertex inside the canvas beside the adjacent authoring panel;
 * window sizes and different figures cover the range. Viewing directions are swept in `frame.test.ts`.
 */
for (const [w, h] of [
  [1366, 768],
  [1280, 720],
  [1100, 700],
] as const) {
  for (const title of [CUBE, PRISM]) {
    test(`“fit” keeps the whole figure in the drawing area beside the work panel at ${w}×${h}: ${title}`, async ({ page }) => {
      await start(page, w, h);
      await openTaskbookTask(page, title);
      await openDrawer(page);
      await chooseCameraView(page, 'вписать');
      await nextFrames(page, 4);
      const canvas = (await page.locator('.viewport canvas').boundingBox())!;
      const panel = (await page.locator('.work-panel').boundingBox())!;
      expect(panel.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1);
      const anchors = await pointLabelAnchors(page);
      expect(anchors.length).toBeGreaterThanOrEqual(6);
      for (const anchor of anchors) {
        expect(anchor.x, anchor.id).toBeLessThan(canvas.width - 4);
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

test('the stacked panel leaves the figure clear and switching tabs preserves its frame', async ({ page }) => {
  await start(page, 899, 900);
  await openTaskbookTask(page, CUBE);
  await openDrawer(page);
  await chooseCameraView(page, 'вписать');
  const whole = await steadyReading(page, () => pointLabelAnchors(page));
  expect(whole.length).toBeGreaterThan(0);
  const canvas = (await page.locator('.viewport canvas').boundingBox())!;
  const panel = (await page.locator('.work-panel').boundingBox())!;
  expect(panel.y).toBeGreaterThanOrEqual(canvas.y + canvas.height);
  for (const anchor of whole) {
    expect(anchor.x).toBeGreaterThan(0);
    expect(anchor.x).toBeLessThan(canvas.width);
    expect(anchor.y).toBeGreaterThan(0);
    expect(anchor.y).toBeLessThan(canvas.height);
  }
  await openWorkPanel(page, 'construction');
  expectNear(await steadyReading(page, () => pointLabelAnchors(page)), whole);
  await openDrawer(page);
  expectNear(await steadyReading(page, () => pointLabelAnchors(page)), whole);
});

test('once the teacher turns the camera, changing work tabs never moves it', async ({ page }) => {
  await start(page, 899, 900);
  await openTaskbookTask(page, CUBE);
  await openDrawer(page);
  await dragScene(page, [0.65, 0.3], [0.8, 0.4]);
  const turned = await steadyReading(page, () => pointLabelAnchors(page), 'the camera after the turn');
  for (const tab of ['construction', 'problem', 'construction'] as const) {
    await openWorkPanel(page, tab);
    expectNear(await steadyReading(page, () => pointLabelAnchors(page)), turned);
  }
});

test('the stacked Construction panel clears drawing chrome and keeps current-step context above its scroll', async ({ page }) => {
  await useCoarsePointer(page);
  await start(page, 760, 900);
  await openTaskbookTask(page, CUBE);
  await openDrawer(page);
  const card = await openWalkthrough(page);
  await card.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  const title = (await card.locator('.step.is-current .step__title').textContent())!;
  const before = await page.locator('.viewport canvas').boundingBox();
  await openWorkPanel(page, 'construction');
  const drawer = page.locator('.column--left');
  await drawerSettled(drawer);
  const header = (await page.locator('.toolrail').boundingBox())!;
  expect((await page.locator('.work-panel').boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
  const context = page.locator('.work-panel__step-context');
  await expect(context).toContainText(title);
  await expect(context).toContainText('Шаг 1 из');
  const contextBefore = await context.boundingBox();
  await drawer.locator('.column__scroll').evaluate((element) => element.scrollTo(0, element.scrollHeight));
  expect(await context.boundingBox()).toEqual(contextBefore);
  await context.getByRole('button', { name: 'Открыть решение', exact: true }).click();
  await expect(card).toBeVisible();
  await expect(card.locator('.step.is-current .step__title')).toHaveText(title);
  expect(await page.locator('.viewport canvas').boundingBox()).toEqual(before);
  await page.locator('.center-tabs [data-practice-target="view-menu"]').click();
});

test('the step in focus is written larger on the card than in a row, and never below the floor of the scale', async ({ page }) => {
  await start(page, 1366, 768);
  await openTaskbookTask(page, CUBE);
  await openDrawer(page);
  const card = await openWalkthrough(page);
  await card.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await card.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  const size = async (selector: string) =>
    card
      .locator(selector)
      .first()
      .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  const row = await size('.steps > li:not(.is-current) .step__title');
  const focused = await size('.step.is-current .step__title');
  const note = await size('.step__note');
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  // Step titles retain the body scale; the current mathematical explanation is larger.
  expect(row).toBeGreaterThanOrEqual(coarse ? 18 : 15);
  expect(note).toBeGreaterThanOrEqual(coarse ? 18 : 15);
  expect(focused).toBeGreaterThan(row);
  expect(note).toBeGreaterThan(row);
  await expect(card.locator('.method-line')).toBeVisible();
  await expect(card.getByRole('group', { name: 'Метод решения', exact: true })).toHaveCount(0);
  expect((await card.getByRole('button', { name: /^Метод решения:/ }).boundingBox())!.height).toBeGreaterThanOrEqual(40);
});

// Each entry opens on a method that answers it: the geometric one answers none of these.
for (const [title, method] of [
  [CUBE, 'traces'],
  ['Куб: плоскость через C₁M параллельно BD₁', 'traces'],
  [PRISM, 'coordinate'],
  ['Пирамида: прямая через K параллельно SC', 'traces'],
  ['Куб: вид многогранника с вершинами в центрах граней', 'coordinate'],
  // A long trace solution, and a proof.
  ['Куб: сечение через точки на AB, AA₁ и C₁D₁', 'traces'],
  ['Прямоугольный параллелепипед: ребро AA₁ и плоскость DD₁C₁', 'coordinate'],
] as const) {
  test(`at 1366 the answer is on the first screen of the walkthrough: ${title}`, async ({ page }) => {
    await start(page, 1366, 768);
    await openTaskbookTask(page, title);
    await openDrawer(page);
    await chooseMethod(page, method);
    const card = await openWalkthrough(page);
    await expect(card.locator('.answer__hidden')).toBeVisible();
    await expect(card.locator('.answer__value')).toHaveCount(0);
    const reveal = card.getByRole('button', { name: 'Показать ответ', exact: true });
    await expect(reveal).toBeVisible();
    const hidden = (await card.locator('.answer__hidden').boundingBox())!;
    const action = (await reveal.boundingBox())!;
    expect(hidden.y).toBeGreaterThanOrEqual(0);
    expect(hidden.y + hidden.height).toBeLessThanOrEqual(768);
    expect(action.y).toBeGreaterThanOrEqual(0);
    expect(action.y + action.height).toBeLessThanOrEqual(768);
    await showAnswer(page);
    await expect(card.locator('.answer__value')).toBeVisible();
    const answer = (await card.locator('.answer').boundingBox())!;
    const scroll = (await card.locator('.walkthrough__scroll').boundingBox())!;
    const controls = (await card.locator('.walkthrough__nav').boundingBox())!;
    expect(answer.y).toBeGreaterThanOrEqual(scroll.y + scroll.height - 1);
    expect(answer.y + answer.height).toBeLessThanOrEqual(controls.y + 1);
  });
}

test('on the card a fine pointer sets the statement objects at the height of the text', async ({ page }) => {
  await start(page, 1366, 768);
  await openTaskbookTask(page, CUBE);
  await openDrawer(page);
  await openTaskFields(page);
  await openStatementEditor(page);
  await expect(page.locator('#work-problem .statement-editor__surface')).toHaveAttribute('contenteditable', 'true');
  const token = page.locator('#work-problem .statement-token--taskField .statement-token__value:visible').first();
  await expect(token).toBeVisible();
  const editing = (await token.boundingBox())!.height;
  expect(editing).toBeGreaterThanOrEqual(40);
  const card = await openWalkthrough(page);
  await expect(card.locator('.statement--linked-view')).toBeVisible();
  const readingTokens = card.locator('.statement--linked-view .statement-token__value');
  expect(await readingTokens.count()).toBeGreaterThan(0);
  for (const chip of await readingTokens.all()) {
    expect((await chip.boundingBox())!.height).toBeLessThanOrEqual(30);
  }
  // Back to the task, the editor brings the full size back.
  await exitWalkthrough(page);
  await expect(page.locator('#work-problem')).toBeVisible();
  await openTaskFields(page);
  await openStatementEditor(page);
  await expect(page.locator('#work-problem .statement-editor__surface')).toHaveAttribute('contenteditable', 'true');
  expect(
    (await page.locator('#work-problem .statement-token--taskField .statement-token__value:visible').first().boundingBox())!.height,
  ).toBeGreaterThanOrEqual(40);
});

test('the notes button remains reachable beside the adjacent authoring panel', async ({ page }) => {
  await start(page, 1366, 768);
  await openTaskbookTask(page, CUBE);
  await openDrawer(page);
  await drawerSettled(page.locator('.column--right'));
  const button = page.getByRole('button', { name: 'Рисовать поверх', exact: true });
  const notes = (await button.boundingBox())!;
  const drawer = (await page.locator('.column--right').boundingBox())!;
  expect(notes.x + notes.width).toBeLessThanOrEqual(drawer.x + 1);
  expect(
    await button.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button') === element;
    }),
  ).toBe(true);
});
