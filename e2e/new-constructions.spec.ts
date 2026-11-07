import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { clickScene, openObjectCatalog, openPointForm, openUnavailableEntries, pointCentres, waitForScene } from './helpers';

/**
 * The centres of a triangle on any three points. The unit tests own the arithmetic and the
 * planners; a browser answers whether three chosen vertices offer the group of centres, whether
 * pressing one puts the point on the drawing under its customary letter, and whether the form
 * route writes the same definition.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

async function additiveClick(page: Page, spot: readonly [number, number]): Promise<void> {
  await page.keyboard.down('Control');
  await clickScene(page, spot);
  await page.keyboard.up('Control');
}

test('three vertices offer the centres of the triangle, and the centroid is put under the letter G', async ({ page }) => {
  // Not ABC: it is right-angled at B, so its orthocentre is the vertex B itself and is offered only as unavailable.
  // The triangle AC B₁ of three face diagonals has all four centres off its vertices.
  const [a, c, b1] = await pointCentres(page, ['A', 'C', 'B1']);
  await clickScene(page, a);
  await additiveClick(page, c);
  await additiveClick(page, b1);

  const inspector = page.locator('.column--left [data-inspects="several"]');
  await expect(inspector).toBeVisible();
  const group = inspector.locator('[data-action-group="triangle"]');
  for (const name of [
    'Построить центр тяжести треугольника ACB₁',
    'Построить центр вписанной окружности треугольника ACB₁',
    'Построить центр описанной окружности треугольника ACB₁',
    'Построить ортоцентр треугольника ACB₁',
  ]) {
    await expect(group.getByRole('button', { name })).toBeVisible();
  }

  await group.getByRole('button', { name: 'Построить центр тяжести треугольника ACB₁' }).click();
  // The point stands on the drawing and keeps the letter of a centroid.
  await expect(page.locator('.viewport-labels .scene-label__name').filter({ hasText: /^G$/ })).toHaveCount(1);
});

test('a right triangle offers its orthocentre only as the vertex it coincides with', async ({ page }) => {
  const [a, b, c] = await pointCentres(page, ['A', 'B', 'C']);
  await clickScene(page, a);
  await additiveClick(page, b);
  await additiveClick(page, c);

  const inspector = page.locator('.column--left [data-inspects="several"]');
  await expect(inspector).toBeVisible();
  await openUnavailableEntries(inspector);
  const orthocentre = inspector.locator('.object-action-entry').filter({ hasText: 'Построить ортоцентр треугольника ABC' });
  await expect(orthocentre.getByRole('button')).toBeDisabled();
  await expect(orthocentre.locator('.hint')).toContainText('совпадает с уже стоящей точкой B');
});

test('the add form writes a centre of three chosen points as a definition of its own', async ({ page }) => {
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('triangle-incentre');
  await page.getByLabel('Первая вершина').selectOption({ label: 'A' });
  await page.getByLabel('Вторая вершина').selectOption({ label: 'B' });
  await page.getByLabel('Третья вершина').selectOption({ label: 'D' });
  await page.getByRole('button', { name: 'Добавить точку', exact: true }).click();

  await openObjectCatalog(page);
  await expect(page.getByTestId('point-def').filter({ hasText: 'центр вписанной окружности треугольника' })).toHaveCount(1);

  // The same construction is not built twice: the form says which point it is.
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('triangle-incentre');
  await page.getByLabel('Первая вершина').selectOption({ label: 'B' });
  await page.getByLabel('Вторая вершина').selectOption({ label: 'D' });
  await page.getByLabel('Третья вершина').selectOption({ label: 'A' });
  await expect(page.getByText(/Эта точка уже построена:/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Добавить точку', exact: true })).toBeDisabled();
});

test('a triangle named by a repeated point is refused in words and nothing is added', async ({ page }) => {
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('triangle-centroid');
  await page.getByLabel('Первая вершина').selectOption({ label: 'A' });
  await page.getByLabel('Вторая вершина').selectOption({ label: 'A' });
  await page.getByLabel('Третья вершина').selectOption({ label: 'B' });
  await expect(page.getByText('Нужны три разные точки')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Добавить точку', exact: true })).toBeDisabled();
});
