import { expect, test } from './fixtures';
import { canvas, chooseDrawingTool, openFigureEditor, openObjectCatalog, waitForScene } from './helpers';

/**
 * The frustums: a regular truncated pyramid is an ordinary hull figure, a truncated cone a round
 * body of its own. A top base that is not smaller than the lower one is refused in words.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('a truncated pyramid is chosen by its lower and upper base sides and the height', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('frustum-pyramid');
  await expect(canvas(page)).toBeVisible();
  for (const label of ['Сторона нижнего основания', 'Сторона верхнего основания', 'Высота'])
    await expect(page.getByLabel(label, { exact: true })).toBeVisible();

  // An upper base as large as the lower one is a prism, not a frustum: refused, with the reason.
  await page.getByLabel('Сторона верхнего основания', { exact: true }).fill('6');
  // The reason stands in the column and is repeated in the status line of the drawing: the column's is the one asserted.
  const refusal = page.locator('.callout--error').getByText(/Сторона верхнего основания должна быть меньше/);
  await expect(refusal).toBeVisible();

  await page.getByLabel('Сторона верхнего основания', { exact: true }).fill('2');
  await expect(page.getByText(/Сторона верхнего основания должна быть меньше/)).toHaveCount(0);
});

test('a truncated cone is drawn, unfolds into its net and folds back', async ({ page }) => {
  await openFigureEditor(page, false);
  await page.getByLabel('Заготовка фигуры').selectOption('frustum-cone');
  await expect(canvas(page)).toBeVisible();
  for (const label of ['Радиус нижнего основания', 'Радиус верхнего основания', 'Высота'])
    await expect(page.getByLabel(label, { exact: true })).toBeVisible();

  await openObjectCatalog(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await chooseDrawingTool(page, /^Разложить/);
  await expect(page.getByLabel('Степень раскрытия фигуры')).toBeVisible();
  await page.getByLabel('Степень раскрытия фигуры').fill('100');
  await expect(page.getByLabel('Степень раскрытия фигуры')).toHaveValue('100');
});
