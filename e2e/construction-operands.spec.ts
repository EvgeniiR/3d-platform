import { expect, test } from './fixtures';
import {
  chooseDrawingTool,
  clickScene,
  findPointSpot,
  inspectorAction,
  openConstructionForm,
  openObjectCatalog,
  openPointForm,
  openWorkPanel,
  waitForScene,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('form capture replaces a drawing tool, accepts one operand and preserves drafts on cancel', async ({ page }) => {
  await chooseDrawingTool(page, 'Двигать точки');
  const a = await findPointSpot(page, 'A', { preferInterior: true });
  await openPointForm(page);
  const first = page.getByLabel('Первая точка', { exact: true });
  const second = page.getByLabel('Вторая точка', { exact: true });
  await second.selectOption('C');
  await chooseDrawingTool(page, 'Строить отрезки');
  await first.locator('..').locator('..').getByRole('button', { name: 'На чертеже', exact: true }).click();
  await expect(page.locator('.capture-bar')).toContainText('Первая точка');
  await expect(page.getByRole('button', { name: 'Выбрать — выбор объектов', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await clickScene(page, a);
  await expect(first).toHaveValue('A');
  await expect(second).toHaveValue('C');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await second.locator('..').locator('..').getByRole('button', { name: 'На чертеже', exact: true }).click();
  await page.getByRole('button', { name: 'Остановить выбор', exact: true }).click();
  await expect(second).toHaveValue('C');
  await second.locator('..').locator('..').getByRole('button', { name: 'По имени', exact: true }).click();
  await page.locator('.construction-operand-picker:visible').getByRole('button', { name: 'C₁', exact: true }).click();
  await page.getByRole('button', { name: 'Добавить точку', exact: true }).click();
  await expect(page.locator('.created-object-notice')).toContainText('M');
  await first.selectOption('C');
  await second.locator('..').locator('..').getByRole('button', { name: 'На чертеже', exact: true }).click();
  await expect(page.locator('.capture-bar')).toContainText('Вторая точка');
  await page.locator('.created-object-notice').getByRole('button', { name: 'Открыть свойства', exact: true }).click();
  await expect(page.getByLabel('Имя точки M', { exact: true })).toBeVisible();
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  // Inspection hands clicks back to visible selection, including the picking filters.
  await clickScene(page, a);
  await expect(page.getByLabel('Имя точки A', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'К добавлению', exact: true }).click();
  await expect(first).toHaveValue('C');
  await expect(second).toHaveValue('');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await openObjectCatalog(page);
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);
});

test('finding the area of a constructed section opens the problem panel', async ({ page }) => {
  await openConstructionForm(page, 'section');
  await page.getByLabel('1-я точка секущей плоскости').selectOption('A');
  await page.getByLabel('2-я точка секущей плоскости').selectOption('B');
  await page.getByLabel('3-я точка секущей плоскости').selectOption('C1');
  await page.getByRole('button', { name: 'Построить сечение', exact: true }).click();
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  await (await inspectorAction(page, 'Найти площадь этого сечения')).click();
  await expect(page.getByRole('tab', { name: 'Задача', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#work-problem')).toBeVisible();
  await openWorkPanel(page, 'construction');
  await expect(page.getByTestId('section-def')).toContainText('ABC₁');
});

test('a contextual construction owns the panel until it is cancelled', async ({ page }) => {
  await chooseDrawingTool(page, 'Двигать точки');
  const a = await findPointSpot(page, 'A', { preferInterior: true });
  await chooseDrawingTool(page, 'Выбор объектов');
  await clickScene(page, a);
  await (await inspectorAction(page, 'Построить сечение через эту точку и прямую…')).click();
  await expect(page.locator('.construction-operation')).toBeVisible();
  await expect(page.locator('.object-inspector:visible')).toHaveCount(0);
  await expect(page.locator('.capture-bar')).toBeVisible();
  await expect(page.locator('.construction-operation')).not.toContainText('Укажите прямую');
  await page.locator('.construction-operation').getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.object-inspector:visible')).toHaveCount(1);
});
