import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { clickScene, pointCentres, waitForScene } from './helpers';

/**
 * How two chosen objects stand to each other is asked in every scene, not only one without a
 * polyhedron. The unit tests own the mathematics and the operands; what only a browser answers is
 * whether the reveal appears for a face and an edge of a polyhedron, stays closed until asked and
 * is closed again for the next pair.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const severalInspector = (page: Page): Locator => page.locator('.column--left [data-inspects="several"]');

async function additiveClick(page: Page, spot: readonly [number, number]): Promise<void> {
  await page.keyboard.down('Control');
  await clickScene(page, spot);
  await page.keyboard.up('Control');
}

test('a face and an edge of the polyhedron can be asked how they stand to each other', async ({ page }) => {
  const [a, b, c] = await pointCentres(page, ['A', 'B', 'C']);
  // The edge AB first, then the base face by a spot inside triangle ABC.
  await clickScene(page, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  await additiveClick(page, [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]);

  const inspector = severalInspector(page);
  await expect(inspector).toBeVisible();
  await expect(inspector.locator('.several-inspector__objects li')).toHaveCount(2);
  // Closed until asked for (D-059): the reveal button is there, the numbers are not.
  const reveal = inspector.getByRole('button', { name: 'Показать положение и размеры', exact: true });
  await expect(reveal).toBeVisible();
  await expect(inspector.locator('.measure-list')).toHaveCount(0);
  await reveal.click();
  await expect(inspector.locator('.measure-list')).toBeVisible();
});
