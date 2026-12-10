import {
  chooseDrawingTool,
  armTaskField,
  exitWalkthrough,
  chooseMethod,
  canvas,
  clickScene,
  findPointSpot,
  openTaskbookTask,
  openTaskFields,
  taskFieldLabel,
  taskFieldToken,
  waitForScene,
  waitForStoredWork,
  expectMethodAvailable,
  openWalkthrough,
  walkthroughCard,
  walkthroughEntry,
} from './helpers';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The questions that measure and compare: the length of a segment and the mutual position
 * of two lines. Each is asked the way a teacher asks it — pick the kind, point at the
 * drawing, solve, reveal — and read back the way the class reads it.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Where the named vertices are drawn, taken before the task's own capture takes the tool. */
async function spotsOf(page: Page, names: readonly string[]): Promise<Record<string, [number, number]>> {
  await chooseDrawingTool(page, 'Двигать точки');
  const spots: Record<string, [number, number]> = {};
  for (const name of names) spots[name] = await findPointSpot(page, name, { preferInterior: true });
  await chooseDrawingTool(page, 'Выбор объектов');
  return spots;
}

test('the length of a segment: two vertices are picked, the answer stays hidden until shown', async ({ page }) => {
  const spots = await spotsOf(page, ['A', 'C1']);
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('segment-length');
  await expect(page.locator('.capture-bar')).toContainText('Отрезок');
  await armTaskField(page, 'Отрезок');
  await expect(page.locator('.capture-bar')).toBeVisible();

  await clickScene(page, spots.A);
  await clickScene(page, spots.C1);
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Отрезок')).toHaveText('AC₁');
  await openTaskFields(page);
  await expect(taskFieldToken(page, 'Отрезок')).toHaveAttribute('title', 'Отрезок: AC₁');

  await openWalkthrough(page);
  await expect(page.locator('.answer__hidden')).toBeVisible();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__hidden')).toHaveCount(0);
  // The edge of the default cube is 4: the space diagonal is 4√3, in the words of a school answer.
  await expect(page.locator('.answer__value')).toContainText('AC');
  await expect(page.locator('.answer__value annotation')).toHaveText(/^AC_\{1\} = 4\\sqrt\{3\}/);
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
});

test('the mutual position of two lines: edges fill the fields, the answer is a sentence, reload keeps the question', async ({ page }) => {
  const spots = await spotsOf(page, ['A', 'B', 'C', 'C1']);
  const along = (from: [number, number], to: [number, number]): [number, number] => [
    from[0] + (to[0] - from[0]) * 0.4,
    from[1] + (to[1] - from[1]) * 0.4,
  ];
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('lines-position');

  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  const enter = async (spot: [number, number], field: string) => {
    await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });
    await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Ребро /);
    await menu.getByRole('menuitem', { name: `В условие: ${field} (0/2)` }).click();
  };
  await enter(along(spots.A, spots.B), 'Первая прямая');
  await enter(along(spots.C, spots.C1), 'Вторая прямая');
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Первая прямая')).toHaveText('AB');
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Вторая прямая')).toHaveText('CC₁');

  await openWalkthrough(page);
  await expect(page.locator('.answer__hidden')).toBeVisible();
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText('Прямые AB и CC₁ скрещиваются');

  // The board after a reload: the walkthrough returns with the answer the teacher had shown, and
  // once it is left the kind and both fields are there with no answer on the task column.
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(walkthroughCard(page)).toBeVisible();
  await expect(page.getByTestId('answer-words')).toHaveText('Прямые AB и CC₁ скрещиваются');
  await exitWalkthrough(page);
  await openTaskFields(page);
  await expect(page.getByLabel('Что найти')).toHaveValue('lines-position');
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Первая прямая')).toHaveText('AB');
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Вторая прямая')).toHaveText('CC₁');
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  // Scoped to the answer: the word also names an option of «Что найти».
  await expect(page.locator('.answer').getByText('скрещиваются')).toHaveCount(0);
});

test('the kind of a section: three vertices, both arguments answer, the section built on the drawing', async ({ page }) => {
  const spots = await spotsOf(page, ['B', 'D', 'A1']);
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('section-kind');
  await armTaskField(page, 'Секущая плоскость');
  await expect(page.locator('.capture-bar')).toBeVisible();
  await clickScene(page, spots.B);
  await clickScene(page, spots.D);
  await clickScene(page, spots.A1);
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Секущая плоскость')).toHaveText('BDA₁');

  // The cut itself goes onto the drawing from the task, exactly as for the area task.
  await page.getByRole('button', { name: 'Построить сечение на чертеже' }).click();
  await expect(page.getByRole('button', { name: 'Построить сечение на чертеже' })).toBeDisabled();

  await expectMethodAvailable(page, 'synthetic', true);
  await expectMethodAvailable(page, 'traces', true);

  await openWalkthrough(page);
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Сечение [A-Z0-9₀-₉]+ — равносторонний треугольник$/);
  const words = await page.getByTestId('answer-words').textContent();

  await chooseMethod(page, 'traces');
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(words ?? '');
});

/** Picks the plane by its three vertices and then the two ends, the way a teacher points them out. */
async function askPlaneAndSegment(
  page: Page,
  kind: 'segment-plane-ratio' | 'segment-plane-length',
  plane: readonly string[],
  ends: readonly [string, string],
): Promise<void> {
  const spots = await spotsOf(page, [...plane, ...ends]);
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption(kind);
  await expect(page.locator('.capture-bar')).toContainText('Плоскость');
  const [fromLabel, toLabel] =
    kind === 'segment-plane-length' ? ['Начало отсчёта', 'Вторая точка прямой'] : ['Начало отрезка', 'Конец отрезка'];
  for (const [label, names] of [
    ['Плоскость', plane],
    [fromLabel, [ends[0]]],
    [toLabel, [ends[1]]],
  ] as const) {
    await armTaskField(page, label);
    for (const name of names) await clickScene(page, spots[name]);
    if (label === 'Плоскость') await expect(page.locator('.capture-bar')).toContainText(fromLabel);
    else if (label === fromLabel) await expect(page.locator('.capture-bar')).toContainText(toLabel);
    else await expect(page.locator('.capture-bar')).toHaveCount(0);
  }
  await openTaskFields(page);
}

test('the ratio in which a plane divides a segment: three vertices, two ends, the answer and a refusal in words', async ({ page }) => {
  await askPlaneAndSegment(page, 'segment-plane-ratio', ['A1', 'D', 'C1'], ['B', 'D1']);
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Плоскость')).toHaveText('A₁DC₁');
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Начало отрезка')).toHaveText('B');
  await openTaskFields(page);
  await expect(taskFieldLabel(page, 'Конец отрезка')).toHaveText('D₁');

  await openWalkthrough(page);
  await expect(page.locator('.answer__hidden')).toBeVisible();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  // The plane A₁DC₁ meets BD₁ at two thirds of the way from B: BK : KD₁ = 2 : 1.
  await expect(page.locator('.answer__value annotation')).toHaveText(/^BK:KD_\{1\} = 2:1/);
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
});

test('the trace method divides a segment by a trace in a diagonal section, then finds the share by similarity', async ({ page }) => {
  // The geometric argument divides no segment of a plane through three vertices; the trace method does it
  // for a plane given by a point and a parallel line, which only a task-book entry sets.
  await openTaskbookTask(page, 'Куб: плоскость через C₁M параллельно BD₁');
  await chooseMethod(page, 'traces');
  await openWalkthrough(page);
  // The trace is drawn in the diagonal section BCD₁A₁, which holds BD₁: the method line names it as the route.
  await expect(walkthroughCard(page).locator('.method-line')).toContainText('через диагональное сечение BCD₁A₁');
  await page.getByRole('button', { name: 'Показать все шаги' }).click();
  // X and its share by similarity, then the trace's point K and its share by Thales, then the ratio asked for.
  await expect(page.locator('.step__title')).toHaveText([
    'отношение отрезков CM и D₁C₁',
    'отношение отрезков XC и XD₁',
    'Построим прямую через X',
    'Подобие треугольников CXK и CD₁B',
    'Отношение частей отрезка BC',
  ]);
  for (const [step, reason] of [
    [0, 'Пусть X — точка пересечения прямых C₁M и CD₁'],
    [1, 'по свойству подобных треугольников'],
    [3, 'подобны по двум углам'],
  ] as const) {
    const row = page.locator('.steps > li').nth(step);
    await row.locator('button.step').click();
    await expect(row).toContainText(reason);
  }
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value annotation')).toHaveText(/^BK:KC = 2:1/);
});

test('a plane parallel to the line of the segment is refused in words and no answer is shown', async ({ page }) => {
  await askPlaneAndSegment(page, 'segment-plane-ratio', ['A', 'B', 'C'], ['A1', 'B1']);
  // As soon as the fields are filled: every method gives the same refusal, said once as the
  // reason the method is unavailable, and «Разбор решения» stays off, so no answer is ever shown.
  await expect(walkthroughEntry(page)).toBeDisabled();
  await expect(page.locator('.solution-method__reason')).toHaveText('Прямая A₁B₁ параллельна плоскости ABC: общих точек у них нет.');
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

test('the length to where a plane meets the line, on the extension of the segment', async ({ page }) => {
  await askPlaneAndSegment(page, 'segment-plane-length', ['A1', 'D', 'C1'], ['B', 'B1']);
  await expect(taskFieldLabel(page, 'Начало отсчёта')).toHaveText('B');
  await expect(taskFieldLabel(page, 'Вторая точка прямой')).toHaveText('B₁');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  // The plane meets BB₁ beyond B₁, twice the edge from B: BK = 2·4.
  await expect(page.locator('.answer__value annotation')).toHaveText(/^BK = 8/);
});
