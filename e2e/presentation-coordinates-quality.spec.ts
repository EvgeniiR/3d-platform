import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { dragDiagramHandle, expectDiagramCaptionsToFit, press } from './presentationHelpers';

const wholeStep = { timeout: 30_000 };
const position = (page: Page) => page.locator('.present__title');
const next = (page: Page) => page.locator('button.present__button--next');
const row = (page: Page, id: string) => page.locator('[data-row="' + id + '"]');
const reading = (page: Page, id: string) => row(page, id).locator('.present__diagram-reading');
const marks = (page: Page) => page.locator('.present__diagram-annotations');

async function prediction(page: Page, id: string) {
  await press(next(page));
  await expect(position(page)).toHaveAttribute('data-step', id, wholeStep);
  await expect(position(page)).toHaveAttribute('data-holding', 'true', wholeStep);
}

async function check(page: Page) {
  await press(next(page));
  await expect(position(page)).toHaveAttribute('data-rest', 'true', wholeStep);
  await expectDiagramCaptionsToFit(page);
}

test('the class can try the y-axis before the demonstration and the search for an origin', async ({ page }) => {
  await page.goto('/?lang=en&low=1#presentation=coordinates');
  await expect(position(page)).toHaveAttribute('data-entry', 'true');
  await prediction(page, 'prism');
  await check(page);

  await prediction(page, 'try-rulers');
  const angle = reading(page, 'axisangle');
  await expect(angle).toHaveText('60°');
  await expect(row(page, 'pair')).toBeHidden();
  await expect(next(page)).toHaveAccessibleName(/check/i);
  const grip = page.locator('.present__diagram-handle');
  await expect(grip).toBeVisible();
  await dragDiagramHandle(page, grip, -32, -8);
  await expect(angle).not.toHaveText('60°');
  await expect(position(page)).toHaveAttribute('data-holding', 'true');
  const directions = page.getByRole('group', { name: 'Direction of the y-axis' });
  await press(directions.getByRole('button', { name: '90°', exact: true }));
  await expect(angle).toHaveText('90°');
  await expect(reading(page, 'pair')).toHaveText('x ⟂ y');
  await expect(position(page)).toHaveAttribute('data-holding', 'true');

  await check(page);
  await expect(angle).toHaveText('90°');
  await prediction(page, 'base-height');
  await expect(row(page, 'altitude')).toBeHidden();
  await check(page);
  await expect(reading(page, 'altitude')).toHaveText('√(4² − 2²) = 2√3');
});

test('the independent plane route connects a moving vector, a projection and a changed height', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 95_000));
  const board = test.info().project.name === 'board';
  await page.setViewportSize(board ? { width: 1280, height: 960 } : { width: 1920, height: 1080 });
  await page.goto('/?lang=en&low=1#presentation=coordinates');
  await expect(position(page)).toHaveAttribute('data-entry', 'true');
  const parts = page.getByRole('navigation', { name: 'Lesson parts' });
  const plane = parts.getByRole('button', { name: 'Plane and distance', exact: true });
  expect((await plane.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await press(plane);
  await expect(position(page)).toHaveAttribute('data-step', 'restore-frame');
  await expect(position(page)).toHaveAttribute('data-entry', 'true');
  await expect(reading(page, 'sides')).toHaveText('AB = BC = CA = 4');
  await expect(reading(page, 'upright')).toHaveText('CC′ = 2, CC′ ⟂ (ABC)');
  await expect(marks(page).getByText('ABC′', { exact: true })).toBeVisible();
  await expect(marks(page).getByText(/^(x|y|z)$/u)).toHaveCount(0);
  await expect(row(page, 'pointC')).toBeHidden();

  await prediction(page, 'restore-frame');
  await check(page);
  await expect(reading(page, 'pointC')).toHaveText('(0, 2√3, 2)');
  await prediction(page, 'plane');
  await expect(row(page, 'plane')).toBeHidden();
  await check(page);
  await expect(reading(page, 'plane')).toHaveText('y = √3z');

  await prediction(page, 'normal');
  const directions = page.getByRole('group', { name: 'Direction in the plane' });
  await expect(directions).toHaveCount(0);
  await expect(row(page, 'normal')).toBeHidden();
  await press(next(page));
  await expect(reading(page, 'verify')).toHaveText('√3 − √3 · 1 = 0');
  await expect(row(page, 'coefficients')).toContainText('Coefficient vector');
  await expect(row(page, 'normal')).toBeHidden();
  await expect(position(page)).toHaveAttribute('data-holding', 'true');
  await expect(directions).toHaveCount(0);
  await expectDiagramCaptionsToFit(page);
  await check(page);
  await expect(row(page, 'coefficients')).toBeHidden();
  await expect(row(page, 'normal')).toBeVisible();
  const dotProduct = reading(page, 'verify');
  const invariant = 'n · (M→P)\n= Δy − √3Δz = 0';
  await expect.poll(() => dotProduct.textContent()).toBe(invariant);
  const alongAB = directions.getByRole('button', { name: 'Along AB', exact: true });
  expect((await alongAB.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await press(alongAB);
  await expect(alongAB).toHaveAttribute('aria-pressed', 'true');
  await expect(reading(page, 'planeVector')).toHaveText('(1.25, 0, 0)');
  await expect(dotProduct).toHaveText(invariant);
  const alongTrace = directions.getByRole('button', { name: 'Along MC′', exact: true });
  await press(alongTrace);
  await expect(alongTrace).toHaveAttribute('aria-pressed', 'true');
  await expect(reading(page, 'planeVector')).not.toHaveText('(1.25, 0, 0)');
  await expect(dotProduct).toHaveText(invariant);
  const oblique = directions.getByRole('button', { name: 'Oblique', exact: true });
  await press(oblique);
  await expect(oblique).toHaveAttribute('aria-pressed', 'true');
  await expect(marks(page).getByText('Dashed segment · Δx', { exact: true })).toBeVisible();
  const beforeDrag = await reading(page, 'planeVector').innerText();
  const handle = page.locator('.present__diagram-handle');
  await expect(handle).toHaveCount(1);
  await dragDiagramHandle(page, handle, -35, 5);
  await expect(reading(page, 'planeVector')).not.toHaveText(beforeDrag);
  await expect(dotProduct).toHaveText(invariant);

  await prediction(page, 'foot');
  await check(page);
  await prediction(page, 'normal-distance');
  await expect(row(page, 'projected')).toBeHidden();
  await check(page);
  await expect(reading(page, 'projected')).toHaveText(/= √3$/u);

  await prediction(page, 'section');
  await check(page);
  const bases = page.getByRole('group', { name: 'Base of the triangle' });
  const leg = bases.getByRole('button', { name: 'Leg MC', exact: true });
  await press(leg);
  await expect(leg).toHaveAttribute('aria-pressed', 'true');
  await expect(reading(page, 'twiceArea')).toHaveText('MC · CC′ = MC′ · CF');

  await prediction(page, 'height');
  await expect(marks(page).getByText('CC′ = 6', { exact: true })).toBeVisible();
  await expect(marks(page).getByText('Initial height · 2', { exact: true })).toBeVisible();
  await expect(row(page, 'projected')).toBeHidden();
  await expect(row(page, 'area')).toBeHidden();
  await expect(handle).toHaveCount(0);
  await check(page);
  await expect(reading(page, 'projected')).toHaveText('|6 · 2√3| / (4√3) = 3');
  await expect(reading(page, 'area')).toHaveText('2√3 · 6 / (4√3) = 3');
  await expect(marks(page).getByText('e₀', { exact: true })).toBeVisible();
  await expect(marks(page).getByText('e', { exact: true })).toBeVisible();
  const heights = page.getByRole('group', { name: 'Height of the prism' });
  await press(heights.getByRole('button', { name: 'h = 2', exact: true }));
  const conclusion = page.locator('.present__title .present__answer');
  await expect(conclusion).toContainText('CC′ = 2, CF = √3');
  await expect(reading(page, 'projected')).toHaveText(/= √3$/u);
  await expect(reading(page, 'area')).toHaveText(/= √3$/u);
  await press(heights.getByRole('button', { name: 'h = 6', exact: true }));
  await expect(conclusion).toContainText('CC′ = 6, CF = 3');
  await press(heights.getByRole('button', { name: 'h = 2', exact: true }));
  await expect(marks(page).getByText('e₀', { exact: true })).toHaveCount(0);
  await expect(page.locator('.present')).not.toContainText(/[А-Яа-яЁё]/u);
});
