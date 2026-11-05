import type { Locator, Page } from '@playwright/test';
import { displaySwitch, closeDisplayMenu, nextFrames, openFigureRoute, waitForScene, waitForStoredWork } from './helpers';
import { expect, test } from './fixtures';

/**
 * The coordinate-system lesson end to end: choose the entry, mark M(3; 4; 5), complete the box,
 * decompose the radius vector, select an axis and see that a hidden axis is not a target, then
 * reload. The drawing is read through its labels and through the object list, which are the
 * platform's own words for what the 3D scene holds.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const column = (page: Page): Locator => page.locator('.column--left');
const pointLabels = (page: Page): Locator => page.locator('.viewport-labels .scene-label__name');
const unitVectorLabels = (page: Page): Locator => page.locator('.viewport-labels .scene-label--vector');
const groupCount = (page: Page, group: 'drawn' | 'aux'): Locator =>
  column(page).locator(`[data-catalog-group="${group}"] .catalog-group__count`).first();
const inspectorTitle = (page: Page): Locator => column(page).locator('.context-panel__head');

async function chooseCoordinateSystem(page: Page): Promise<void> {
  await openFigureRoute(page, 'editor');
  await page.getByLabel('Заготовка фигуры').selectOption('coordinate-system');
  // Nothing was built on the cube, so no question is asked; the choice leads back to the overview.
  await expect(column(page).locator('[data-figure-route="overview"]')).toBeVisible();
  await expect(column(page).locator('.coordinate-card')).toBeVisible();
}

async function markPoint(page: Page, coordinates: readonly [string, string, string]): Promise<void> {
  const card = column(page).locator('.coordinate-card');
  for (const [label, value] of [
    ['x', coordinates[0]],
    ['y', coordinates[1]],
    ['z', coordinates[2]],
  ] as const)
    await card.getByLabel(label, { exact: true }).fill(value);
  await card.getByRole('button', { name: 'Отметить точку', exact: true }).click();
  // The point's own inspector follows, with the coordinate group open.
  await expect(inspectorTitle(page)).toContainText('M');
  await expect(column(page).getByRole('button', { name: 'Система координат', exact: true })).toHaveAttribute('aria-expanded', 'true');
}

/**
 * Spots on the x axis, found the way a teacher would: between the origin's letter and the letter
 * of Ox. They are read while the axis is drawn, because a hidden axis has no letters to read.
 */
async function axisSpots(page: Page): Promise<[number, number][]> {
  const origin = await page.locator('[data-axis-label="O"]').boundingBox();
  const end = await page.locator('[data-axis-label="x"]').boundingBox();
  if (!origin || !end) throw new Error('The axis letters are not drawn');
  const [fromX, fromY] = [origin.x + origin.width / 2, origin.y + origin.height / 2];
  const [toX, toY] = [end.x + end.width / 2, end.y + end.height / 2];
  return [0.5, 0.6, 0.4, 0.7, 0.3, 0.8].map((share): [number, number] => [fromX + (toX - fromX) * share, fromY + (toY - fromY) * share]);
}

/** Presses the spots in turn until one of them selects the axis (a thin target); false when none does. */
async function pressUntilAxis(page: Page, spots: readonly [number, number][]): Promise<boolean> {
  for (const [x, y] of spots) {
    await page.mouse.click(x, y);
    await nextFrames(page);
    if ((await inspectorTitle(page).filter({ hasText: 'Ось Ox' }).count()) > 0) return true;
  }
  return false;
}

test('the coordinate lesson: a point, its box, its radius vector, an axis, and a reload', async ({ page }) => {
  await chooseCoordinateSystem(page);
  await expect(page.locator('[data-axis-label="x"]')).toBeVisible();
  await markPoint(page, ['3', '4', '5']);
  await expect.poll(() => pointLabels(page).count()).toBe(1);

  // An axis is a target while it is drawn, and the Select tool is the neutral one.
  const spots = await axisSpots(page);
  expect(await pressUntilAxis(page, spots)).toBe(true);
  await expect(inspectorTitle(page)).toContainText('Ось Ox');
  await displaySwitch(page, 'Оси').then((toggle) => toggle.click());
  await closeDisplayMenu(page);
  await expect(page.locator('[data-axis-label="x"]')).toBeHidden();
  // A hidden axis is not an invisible active area: the same press now finds nothing.
  await openFigureRoute(page, 'overview');
  expect(await pressUntilAxis(page, spots)).toBe(false);
  await expect(inspectorTitle(page).filter({ hasText: 'Ось' })).toHaveCount(0);
  await displaySwitch(page, 'Оси').then((toggle) => toggle.click());
  await closeDisplayMenu(page);
  await expect(page.locator('[data-axis-label="x"]')).toBeVisible();

  // The box: eight labelled vertices and twelve dashed lines in the object list.
  await openFigureRoute(page, 'overview');
  await column(page).locator('[data-catalog-group="aux"] .object-row').first().click();
  await column(page).getByRole('button', { name: 'Достроить прямоугольный параллелепипед', exact: true }).click();
  await expect.poll(() => pointLabels(page).count()).toBe(8);
  await openFigureRoute(page, 'overview');
  await expect(groupCount(page, 'aux')).toHaveText('8');
  await expect(groupCount(page, 'drawn')).toHaveText('12');
  await column(page).locator('[data-catalog-group="drawn"] .object-row').first().click();
  await expect(column(page).getByRole('button', { name: /^Оформление/ })).toContainText('Пунктирная');

  // The radius vector: arrows along the box, and the unit vectors on the axes.
  await openFigureRoute(page, 'overview');
  await column(page).locator('[data-catalog-group="aux"] .object-row').first().click();
  await column(page)
    .getByRole('button', { name: /^Разложить радиус-вектор/ })
    .click();
  await expect(unitVectorLabels(page)).toHaveCount(3);
  await expect(unitVectorLabels(page)).toHaveText(['i', 'j', 'k']);
  await openFigureRoute(page, 'overview');
  await expect(groupCount(page, 'drawn')).toHaveText('13');
  // Pressed again, the box and the decomposition are done: the entries are disabled and say so.
  await column(page).locator('[data-catalog-group="aux"] .object-row').first().click();
  await expect(column(page).getByRole('button', { name: 'Достроить прямоугольный параллелепипед', exact: true })).toBeDisabled();

  // A reload brings the flags and the objects back.
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('[data-axis-label="x"]')).toBeVisible();
  await expect(unitVectorLabels(page)).toHaveCount(3);
  await expect.poll(() => pointLabels(page).count()).toBe(8);
  await openFigureRoute(page, 'overview');
  await expect(groupCount(page, 'aux')).toHaveText('8');
  await expect(groupCount(page, 'drawn')).toHaveText('13');
});
