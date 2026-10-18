import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  canvas,
  chooseMethod,
  expectMethodAvailable,
  openFigureEditor,
  openFigureRoute,
  openTaskbookTask,
  openWalkthrough,
  stepRows,
  waitForScene,
  waitForStoredWork,
} from './helpers';

/** The three coordinate boxes of a vertex row, as the teacher reads them. */
async function coordinatesOf(page: Page, name: string): Promise<string[]> {
  const values: string[] = [];
  for (const axis of ['x', 'y', 'z']) {
    values.push(await page.getByLabel(`${axis} вершины ${name}`, { exact: true }).inputValue());
  }
  return values;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('a general parallelepiped is chosen, its angle and projection rebuild the figure, and the choices persist', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('parallelepiped');
  await expect(canvas(page)).toBeVisible();

  for (const label of ['AB', 'AD', '∠BAD', 'Высота', 'Вершина A₁ проектируется в']) {
    await expect(page.getByLabel(label, { exact: true })).toBeVisible();
  }
  await expect(page.getByText('Вершины изменены вручную')).toHaveCount(0);

  // A right rectangular body: the angle 90° and the projection into A.
  await page.getByLabel('∠BAD', { exact: true }).selectOption('90');
  await page.getByLabel('Вершина A₁ проектируется в', { exact: true }).selectOption('A');
  await expect.poll(() => coordinatesOf(page, 'C₁')).toEqual(['4', '3', '4']);

  // The projection into the centre of the base shifts the top ring by (2; 3/2).
  await page.getByLabel('Вершина A₁ проектируется в', { exact: true }).selectOption('center');
  await expect.poll(() => coordinatesOf(page, 'A₁')).toEqual(['2', '3/2', '4']);
  await expect(page.getByText('Вершины изменены вручную')).toHaveCount(0);

  await openFigureRoute(page, 'overview');
  await expect(page.getByRole('region', { name: 'Параллелепипед' })).toContainText('∠BAD 90°');
  await expect(page.getByRole('region', { name: 'Параллелепипед' })).toContainText(
    'вершина A₁ проектируется в точку пересечения диагоналей ABCD',
  );

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openFigureEditor(page);
  await expect(page.getByLabel('Заготовка фигуры')).toHaveValue('parallelepiped');
  await expect(page.getByLabel('∠BAD', { exact: true })).toHaveValue('90');
  await expect(page.getByLabel('Вершина A₁ проектируется в', { exact: true })).toHaveValue('center');
});

/** Opens the given task-book entry through the figure filter, the way a teacher browses to it. */
test('a pyramid over a parallelogram is sectioned by traces with the parallel its definition states', async ({ page }) => {
  const title = 'Пирамида над параллелограммом: сечение через A, B и K';
  await openTaskbookTask(page, title, { figure: 'parallelogram-pyramid', exact: true });
  await expectMethodAvailable(page, 'traces', true);
  await chooseMethod(page, 'traces');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  const parallel = stepRows(page, /^Параллельные основания сечения$/);
  await expect(parallel).toHaveCount(1);
  await parallel.locator('button.step').click();
  // The base is named as a parallelogram before the line drawn parallel to its side in the lateral face.
  await expect(parallel).toContainText('Основание — параллелограмм');
  await expect
    .poll(async () => (await parallel.locator('annotation').allTextContents()).join(' '))
    .toContain('ABCD:\\quad AB\\parallel DC');
  await expect.poll(async () => (await parallel.locator('annotation').allTextContents()).join(' ')).toContain('KP_{1}\\parallel CD');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(page.locator('.answer__value')).toContainText(/32.*3/);
});

test('a pentagonal pyramid given by coordinates opens as a hand-made polyhedron without a warning', async ({ page }) => {
  await openTaskbookTask(page, 'Пятиугольная пирамида: сечение через S, A и C', { figure: 'coordinates', exact: true });
  await openFigureRoute(page, 'overview');
  await expect(page.getByRole('region', { name: 'Ручной многогранник' })).toBeVisible();
  await expect(page.getByText('Вершины изменены вручную')).toHaveCount(0);

  await openFigureEditor(page);
  await page.getByLabel('z вершины S', { exact: true }).fill('8');
  await page.getByLabel('z вершины S', { exact: true }).blur();
  await expect(page.getByLabel('z вершины S', { exact: true })).toHaveValue('8');
  await expect(page.getByText('Вершины изменены вручную')).toHaveCount(0);
});
