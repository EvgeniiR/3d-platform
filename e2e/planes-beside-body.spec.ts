import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { clickScene, nextFrames, openObjectCatalog, pointCentres, waitForScene } from './helpers';

/**
 * A plane in space is offered in every scene (D-103). The unit tests own the constructions and the
 * picking order; what only a browser answers is whether, beside a cube, the plane stands after the
 * section without taking its place, whether pressing it leaves the figure and the view as they were,
 * and whether a press on the cube still reaches the cube under the translucent window.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const severalInspector = (page: Page) => page.locator('.column--left [data-inspects="several"]');

async function chooseThreeVertices(page: Page): Promise<void> {
  const [a, b, c] = await pointCentres(page, ['A', 'B', 'C']);
  await clickScene(page, a);
  for (const spot of [b, c]) {
    await page.keyboard.down('Control');
    await clickScene(page, spot);
    await page.keyboard.up('Control');
  }
}

test('three vertices offer the section first and the plane after it, in a group of its own', async ({ page }) => {
  await chooseThreeVertices(page);
  const inspector = severalInspector(page);
  await expect(inspector).toBeVisible();
  // The section through the chosen points is the first construction of the list, not an entry of a folded group.
  const section = inspector
    .locator('[data-action-group="construct"] .object-action-entry')
    .filter({ hasText: /^Построить сечение плоскостью/ });
  await expect(section).toHaveCount(1);
  const plane = inspector.locator('[data-action-group="planes"] .object-action-entry').filter({ hasText: 'Построить плоскость' });
  await expect(plane).toHaveCount(1);
  // The section stays where it was: the plane group follows it.
  const order = await inspector
    .locator('[data-action-group]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-action-group')));
  expect(order.indexOf('construct')).toBeLessThan(order.indexOf('planes'));
});

test('a plane built beside the cube leaves the cube pressable and the view where it was', async ({ page }) => {
  const names = ['A', 'B', 'C'];
  const before = await pointCentres(page, names);
  await chooseThreeVertices(page);
  const inspector = severalInspector(page);
  await inspector
    .locator('[data-action-group="planes"]')
    .getByRole('button', { name: /Построить плоскость/ })
    .first()
    .click();
  // The plane is an object of the scene with a Greek letter, listed with the built objects.
  await openObjectCatalog(page);
  const planes = page.locator('[data-catalog-group="planes"]');
  const toggle = planes.locator('.catalog-group__toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(planes.getByTestId('plane-def')).toContainText('α');

  // The view is where it was: every vertex stands on the same spot of the canvas, and a press on one still reaches it.
  await nextFrames(page, 3);
  const after = await pointCentres(page, names);
  after.forEach((spot, index) => {
    expect(Math.abs(spot[0] - before[index][0]), `${names[index]} horizontally`).toBeLessThan(0.01);
    expect(Math.abs(spot[1] - before[index][1]), `${names[index]} vertically`).toBeLessThan(0.01);
  });
  await clickScene(page, after[0]);
  await expect(page.locator('.column--left')).toContainText('A');
});
