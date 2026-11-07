import { canvas, chooseDrawingTool, openFigureRoute, openObjectCatalog, pointDefs, previewAt, waitForScene } from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Inscribed and circumscribed bodies in one press: the figure card builds the missing centre and
 * the body as one history step, names the body by its relation, and a body takes the press inside
 * its outline (D-070, D-072).
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** What a hover at this spot offers: the round surface, another preview (a face), or nothing. */
async function offered(page: Page, spot: [number, number]): Promise<'body' | 'other' | 'nothing'> {
  const label = await previewAt(page, spot);
  if (await canvas(page).getAttribute('data-hovered-body-surface')) return 'body';
  return label ? 'other' : 'nothing';
}

/** A spot well inside the outline of the inscribed sphere, clear of the cube's lines and of the point at the centre. */
const INSIDE_SPHERE: [number, number] = [0.58, 0.34];

/** The card's disclosure, opened, and the press on one of its buttons. */
async function pressOnFigureCard(page: Page, name: string): Promise<void> {
  await openFigureRoute(page, 'overview');
  const column = page.locator('.column--left');
  await column.getByRole('button', { name: 'Вписать тело, налить жидкость', exact: true }).click();
  await column.getByRole('button', { name, exact: true }).click();
}

test('a sphere inscribed in the cube is one press, named by its relation, and one undo takes it back', async ({ page }) => {
  await pressOnFigureCard(page, 'Вписать шар');

  const title = 'шар с центром O, вписанный в куб ABCDA₁B₁C₁D₁';
  // The new body is selected: its inspector carries the name.
  await expect(page.locator('.column--left .object-inspector').filter({ hasText: title })).toBeVisible();

  await openObjectCatalog(page);
  await expect(page.getByTestId('body-def')).toHaveText(title);

  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await openObjectCatalog(page);
  await expect(page.getByTestId('body-row')).toHaveCount(0);
  await expect(pointDefs(page).filter({ hasText: /шар/ })).toHaveCount(0);
});

test('a sphere inscribed in the cube takes the press inside its outline @mouse', async ({ page }) => {
  await pressOnFigureCard(page, 'Вписать шар');
  await chooseDrawingTool(page, 'Поставить точку');
  expect(await offered(page, INSIDE_SPHERE)).toBe('body');
});

test('the sphere of a circumscribed cylinder is unavailable and says why', async ({ page }) => {
  await pressOnFigureCard(page, 'Описать цилиндр');

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector.filter({ hasText: 'описанный около куба' })).toBeVisible();
  await inspector.getByRole('button', { name: 'Тела', exact: true }).click();
  await expect(inspector.getByRole('button', { name: 'Вписать шар', exact: true })).toBeDisabled();
  await expect(inspector.getByText('высота цилиндра не равна диаметру основания')).toBeVisible();
});
