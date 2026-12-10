import { expect, test } from './fixtures';
import { openFigureEditor, openTaskFields, openWalkthrough, showAnswer, waitForScene, waitForStoredWork, walkthroughCard } from './helpers';

test('a new hexagonal prism finds its lateral area and restores it after reload', async ({ page }) => {
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('prism');
  await page.getByLabel('Сторон в основании', { exact: true }).selectOption('6');
  await page.getByLabel('Сторона основания', { exact: true }).fill('5');
  await page.getByLabel('Боковое ребро', { exact: true }).fill('10');

  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('solid-surface-area');
  await openTaskFields(page);
  await page.getByRole('button', { name: 'Площадь боковой поверхности', exact: true }).click();
  await expect(page.locator('.task-panel')).toContainText('Найдите площадь боковой поверхности правильной шестиугольной призмы');

  await openWalkthrough(page);
  await showAnswer(page);
  const result = () => walkthroughCard(page).locator('.answer__value annotation');
  await expect(result()).toHaveText('S_{\\mathrm{lat}} = 300');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(result()).toHaveText('S_{\\mathrm{lat}} = 300');
});

test('the curved area of a cylinder can be requested as an exact quotient by pi', async ({ page }) => {
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await page.getByLabel('Радиус основания', { exact: true }).fill('2');
  await page.getByLabel('Высота', { exact: true }).fill('3');

  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('solid-surface-area');
  await openTaskFields(page);
  await page.getByRole('button', { name: 'Площадь боковой поверхности', exact: true }).click();
  await page.getByRole('button', { name: 'Разделить на π', exact: true }).click();
  await expect(page.locator('.task-panel')).toContainText('Найдите площадь боковой поверхности и разделите её на π.');

  await openWalkthrough(page);
  await showAnswer(page);
  await expect(walkthroughCard(page).locator('.answer__value annotation')).toHaveText('\\dfrac{S_{\\mathrm{lat}}}{\\pi} = 12');
});
