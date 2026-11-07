import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { clickScene, nextFrames, openFigureEditor, openObjectCatalog, openUnavailableEntries, pointCentres, waitForScene } from './helpers';

/**
 * A teacher's mark is a claim the exact model checks. The unit tests own the truth and the
 * drawing; a browser answers whether the claim can be made from two chosen edges, whether it is
 * drawn in the scene and in the orthographic drawing, and whether a false claim is refused in
 * words instead of being drawn.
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

const middle = (p: readonly [number, number], q: readonly [number, number]): [number, number] => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];

test('two equal edges are marked equal and the mark is listed and removable', async ({ page }) => {
  const [a, b, d] = await pointCentres(page, ['A', 'B', 'D']);
  await clickScene(page, middle(a, b));
  await additiveClick(page, middle(a, d));

  const inspector = page.locator('.column--left [data-inspects="several"]');
  await expect(inspector).toBeVisible();
  const mark = inspector.locator('.object-action-entry').filter({ hasText: 'Отметить равными отрезки' });
  await expect(mark).toBeVisible();
  await mark.getByRole('button').click();

  // The mark is an object of the scene: it appears in the list of marks and can be removed.
  await openObjectCatalog(page);
  const group = page.locator('[data-catalog-group="marks"]');
  const toggle = group.locator('.catalog-group__toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  const row = page.getByTestId('mark-row');
  await expect(row).toHaveCount(1);
  await row.click();
  await page.getByRole('button', { name: 'Удалить отметку' }).click();
  await expect(page.getByTestId('mark-row')).toHaveCount(0);
});

test('a false claim is refused with a reason and nothing is added', async ({ page }) => {
  // The edges of a cube are all equal, so the claim is made on a cuboid, whose AB = 4 and AD = 3 are not.
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('box');
  await nextFrames(page, 3);
  const [a, b, d] = await pointCentres(page, ['A', 'B', 'D']);
  await clickScene(page, middle(a, b));
  await additiveClick(page, middle(a, d));

  const inspector = page.locator('.column--left [data-inspects="several"]');
  await openUnavailableEntries(inspector);
  const mark = inspector.locator('.object-action-entry').filter({ hasText: 'Отметить равные отрезки' });
  await expect(mark.getByRole('button')).toBeDisabled();
  await expect(mark.locator('.hint')).not.toBeEmpty();
  // Nothing is listed: the list of marks has no group at all (its rows would be folded in, never counted).
  await openObjectCatalog(page);
  await expect(page.locator('[data-catalog-group="marks"]')).toHaveCount(0);
});
