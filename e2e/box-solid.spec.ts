import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { nextFrames, openBodyForm, openFigureEditor, openObjectCatalog, waitForScene, waitForStoredWork } from './helpers';

/**
 * A cube or a rectangular cuboid built on a face, through "Add construction" → "Solid".
 *
 * The unit tests own the planner (exact shape, refusals, names, undo); what only a browser can
 * answer is whether a teacher finds the form, whether the button builds the body and selects it,
 * whether the body follows the template edge, and whether it survives a reload.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const inspector = (page: Page): Locator => page.locator('.column--left .object-inspector');

test('a cube is built on the top face of the cube, follows the edge, and survives a reload', async ({ page }, testInfo) => {
  await openBodyForm(page);
  await page.getByLabel('Вид тела').selectOption({ label: 'куб' });
  await page.getByLabel('Основание', { exact: true }).selectOption({ label: 'грань A₁B₁C₁D₁' });
  await page.getByLabel('Сторона', { exact: true }).selectOption({ label: 'наружу от фигуры' });
  await page.getByRole('button', { name: 'Построить тело', exact: true }).click();

  // The form stays open for the next construction (it never hands the selection over); the body
  // stands in the list, named by what it is, with its four new points.
  await openObjectCatalog(page);
  const row = page.locator('[data-testid="polyhedron-row"]');
  await expect(row).toHaveCount(1);
  await expect(row.locator('[data-testid="polyhedron-def"]')).toContainText(/^куб /);
  await expect(page.locator('[data-testid="point-row"]')).toHaveCount(4);
  await row.click();
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'polyhedron');
  await expect(inspector(page).locator('.context-panel__head strong')).toContainText(/^Куб A₁B₁C₁D₁/);

  // The template edge carries the body along: still a cube.
  await openFigureEditor(page);
  await page.getByRole('textbox', { name: 'Длина ребра', exact: true }).fill('6');
  await openObjectCatalog(page);
  await expect(row.locator('[data-testid="polyhedron-def"]')).toContainText(/^куб /);

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(page.locator('[data-testid="polyhedron-row"]')).toHaveCount(1);

  await page.setViewportSize({ width: 1366, height: 768 });
  await nextFrames(page);
  await testInfo.attach('cube-on-cube.png', { body: await page.screenshot(), contentType: 'image/png' });
});

test('a cube is not offered on a face that is no square, and a cuboid of a given height is built there', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('box');
  await openBodyForm(page);

  await page.getByLabel('Вид тела').selectOption({ label: 'куб' });
  const base = page.getByLabel('Основание', { exact: true });
  const squareFaces = await base
    .locator('option')
    .filter({ hasText: /^грань / })
    .count();

  await page.getByLabel('Вид тела').selectOption({ label: 'прямоугольный параллелепипед' });
  const rectangularFaces = await base
    .locator('option')
    .filter({ hasText: /^грань / })
    .count();
  expect(rectangularFaces, 'every face of a cuboid is a rectangle').toBe(6);
  expect(squareFaces, 'a cube needs a square face').toBeLessThan(rectangularFaces);

  await base.selectOption({ label: 'грань A₁B₁C₁D₁' });
  await page.getByLabel('Сторона', { exact: true }).selectOption({ label: 'наружу от фигуры' });
  await page.getByRole('textbox', { name: 'Высота параллелепипеда', exact: true }).fill('2');
  await page.getByRole('button', { name: 'Построить тело', exact: true }).click();

  await openObjectCatalog(page);
  await page.locator('[data-testid="polyhedron-row"]').click();
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'polyhedron');
  await expect(inspector(page).locator('.context-panel__head strong')).toContainText(/^Прямоугольный параллелепипед /);
});
