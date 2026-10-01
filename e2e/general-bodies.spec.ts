import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseMethod, canvas, openFigureEditor, openFigureRoute, waitForScene, waitForStoredWork } from './helpers';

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
  await expect(page.getByText('Вершины двигали вручную')).toHaveCount(0);

  // A right rectangular body: the angle 90° and the projection into A.
  await page.getByLabel('∠BAD', { exact: true }).selectOption('90');
  await page.getByLabel('Вершина A₁ проектируется в', { exact: true }).selectOption('A');
  await expect.poll(() => coordinatesOf(page, 'C₁')).toEqual(['4', '3', '4']);

  // The projection into the centre of the base shifts the top ring by (2; 3/2).
  await page.getByLabel('Вершина A₁ проектируется в', { exact: true }).selectOption('center');
  await expect.poll(() => coordinatesOf(page, 'A₁')).toEqual(['2', '3/2', '4']);
  await expect(page.getByText('Вершины двигали вручную')).toHaveCount(0);

  await openFigureRoute(page, 'overview');
  await expect(page.getByRole('region', { name: 'Параллелепипед' })).toContainText('∠BAD 90°');
  await expect(page.getByRole('region', { name: 'Параллелепипед' })).toContainText('вершина A₁ проектируется в точку пересечения диагоналей ABCD');

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openFigureEditor(page);
  await expect(page.getByLabel('Заготовка фигуры')).toHaveValue('parallelepiped');
  await expect(page.getByLabel('∠BAD', { exact: true })).toHaveValue('90');
  await expect(page.getByLabel('Вершина A₁ проектируется в', { exact: true })).toHaveValue('center');
});

/** Opens the given task-book entry through the figure filter, the way a teacher browses to it. */
async function openTaskFromFilter(page: Page, figure: string, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Все задачи' }).click();
  await library.getByLabel('Фигура в задачнике', { exact: true }).selectOption(figure);
  await library.locator('.library-item').filter({ has: page.getByText(title, { exact: true }) }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  const replace = page.getByRole('dialog', { name: 'Открыть другую сцену?' });
  if (await replace.isVisible()) await replace.getByRole('button', { name: 'Открыть', exact: true }).click();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue(title);
  await page.waitForSelector('.viewport canvas');
}

test('a pyramid over a parallelogram is sectioned by traces with the parallel its definition states', async ({ page }) => {
  const title = 'Пирамида над параллелограммом: сечение через A, B и K';
  await openTaskFromFilter(page, 'parallelogram-pyramid', title);
  const method = page.getByLabel('Метод решения', { exact: true });
  await expect(method.locator('option', { hasText: 'Метод следов' })).not.toContainText('недоступен');
  await chooseMethod(page, 'traces');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  const parallel = page.locator('.step').filter({ has: page.locator('.step__title').filter({ hasText: /^След на грани CDS параллелен CD/ }) });
  await expect(parallel).toHaveCount(1);
  await expect(parallel).toContainText('параллел');
  await expect(parallel).toContainText('ABCD — параллелограмм');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(page.locator('.answer__value')).toContainText(/32.*3/);
});

test('a pentagonal pyramid given by coordinates opens as a hand-made polyhedron without a warning', async ({ page }) => {
  await openTaskFromFilter(page, 'coordinates', 'Пятиугольная пирамида: сечение через S, A и C');
  await openFigureRoute(page, 'overview');
  await expect(page.getByRole('region', { name: 'Ручной многогранник' })).toBeVisible();
  await expect(page.getByText('Вершины двигали вручную')).toHaveCount(0);

  await openFigureEditor(page);
  await page.getByLabel('z вершины S', { exact: true }).fill('8');
  await page.getByLabel('z вершины S', { exact: true }).blur();
  await expect(page.getByLabel('z вершины S', { exact: true })).toHaveValue('8');
  await expect(page.getByText('Вершины двигали вручную')).toHaveCount(0);
});
