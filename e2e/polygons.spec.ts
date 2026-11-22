import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  openAppearance,
  openConstructionForm,
  openFigureEditor,
  openObjectCatalog,
  openWorkPanel,
  revealMeasures,
  waitForScene,
  waitForStoredWork,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

async function buildPolygon(page: Page, refs: readonly string[], name: string): Promise<void> {
  await openConstructionForm(page, 'polygon');
  await page.getByLabel('Название многоугольника', { exact: true }).fill(name);
  for (const [index, id] of refs.entries()) {
    if (index >= 3) await page.getByRole('button', { name: 'Добавить вершину', exact: true }).click();
    await page.getByLabel(`Вершина ${index + 1}`, { exact: true }).selectOption(id);
  }
  const submit = page.getByRole('button', { name: 'Построить многоугольник', exact: true });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.locator('.created-object-notice')).toContainText(name);
}

async function pointInsidePolygon(outline: Locator): Promise<{ x: number; y: number }> {
  return outline.evaluate((element: SVGPolygonElement) => {
    const vertices = element.points;
    const matrix = element.getScreenCTM();
    if (vertices.length < 3 || !matrix) throw new Error('Expected a visible polygon');
    const center = new DOMPoint();
    for (let i = 0; i < vertices.length; i += 1) {
      const vertex = vertices.getItem(i);
      center.x += vertex.x / vertices.length;
      center.y += vertex.y / vertices.length;
    }
    const screen = center.matrixTransform(matrix);
    return { x: screen.x, y: screen.y };
  });
}

test('an interior triangle is selectable in the projection and keeps its area after resizing and reloading', async ({ page }, testInfo) => {
  await buildPolygon(page, ['A', 'C', 'B1'], 'Диагональный');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const polygon = page.getByTestId('projection-polygon');
  await expect(polygon).toBeVisible();
  const { x, y } = await pointInsidePolygon(polygon.locator('polygon'));
  if (testInfo.project.name === 'board') await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);

  const inspector = page.locator('.object-inspector[data-inspects="polygon"]:visible');
  await expect(polygon).toHaveAttribute('data-selected', 'true');
  await expect(inspector).toContainText('Треугольник Диагональный');
  await expect(inspector.locator('.measure-list')).toHaveCount(0);
  await revealMeasures(inspector);
  await expect(inspector.locator('.measure-list')).toContainText('8√3');

  await openAppearance(inspector);
  await inspector.getByRole('button', { name: 'Скрыть треугольник', exact: true }).click();
  await expect(polygon).toHaveCount(0);
  await openAppearance(inspector);
  await inspector.getByRole('button', { name: 'Показать треугольник', exact: true }).click();
  await expect(polygon).toBeVisible();

  await openFigureEditor(page, false);
  await page.getByLabel('Длина ребра', { exact: true }).fill('6');
  await openObjectCatalog(page);
  await page.getByTestId('polygon-row').filter({ hasText: 'Диагональный' }).click();
  if (!(await inspector.locator('.measure-list').count())) await revealMeasures(inspector);
  await expect(inspector.locator('.measure-list')).toContainText('18√3');

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await page.getByTestId('polygon-row').filter({ hasText: 'Диагональный' }).click();
  await revealMeasures(inspector);
  await expect(inspector.locator('.measure-list')).toContainText('18√3');
});

test('a named quadrilateral appears as one object on its teacher-authored step', async ({ page }) => {
  await buildPolygon(page, ['A', 'B', 'C1', 'D1'], 'Диагональное основание');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const outline = page.getByTestId('projection-polygon');
  await expect(outline).toBeVisible();

  await openWorkPanel(page, 'problem');
  await page.getByRole('button', { name: 'Написать решение', exact: true }).click();
  const editor = page.getByTestId('teacher-solution-editor');
  await editor.getByRole('button', { name: 'Добавить шаг', exact: true }).click();
  await page.getByLabel('Заголовок шага 1', { exact: true }).fill('Покажем основание');
  const appears = editor.getByTestId('teacher-objects-appears');
  await appears.getByRole('button', { name: 'По имени', exact: true }).click();
  await appears
    .locator('.construction-operand-picker__options')
    .getByRole('button', { name: /Диагональное основание/ })
    .click();
  await editor.getByRole('button', { name: 'Показать моё решение', exact: true }).click();
  await expect(outline).toHaveCount(0);
  await page
    .getByTestId('walkthrough')
    .getByRole('button', { name: /Показать первый шаг/ })
    .click();
  await expect(outline).toBeVisible();
});
