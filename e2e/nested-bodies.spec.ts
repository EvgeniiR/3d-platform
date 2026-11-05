import {
  addPointByCoords,
  canvas,
  waitForScene,
  chooseDrawingTool,
  clickScene,
  openBodyForm,
  openObjectCatalog,
  pointDefs,
  previewAt,
} from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * A body inside another body: one containment rule for drawing and for pressing (D-070, D-073).
 * The inner body is drawn through its container and takes the press inside its outline; the container
 * takes it outside that outline.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

async function addSphereAt(page: Page, radius: { kind: 'length'; value: string } | { kind: 'to-vertex'; vertex: string }): Promise<void> {
  await addPointByCoords(page, '2', '2', '2');
  await openBodyForm(page);
  await page.getByLabel('Вид тела').selectOption('sphere');
  await page.getByLabel('Центр', { exact: true }).selectOption({ label: 'M' });
  if (radius.kind === 'length') {
    await page.getByLabel('Радиус тела').fill(radius.value);
  } else {
    await page.getByLabel('Способ задания радиуса').selectOption('to-point');
    await page.getByLabel('Точка на поверхности').selectOption({ label: radius.vertex });
  }
  await page.getByRole('button', { name: 'Построить тело' }).click();
}

/** What a hover at this spot offers: the round surface, another preview (a face), or nothing. */
async function offered(page: Page, spot: [number, number]): Promise<'body' | 'other' | 'nothing'> {
  const label = await previewAt(page, spot);
  if (await canvas(page).getAttribute('data-hovered-body-surface')) return 'body';
  return label ? 'other' : 'nothing';
}

/** Walks along the middle row from the screen centre to the right to the first spot offering `what`. */
async function firstSpot(page: Page, what: 'body' | 'face', row: number, from: number): Promise<[number, number]> {
  for (let fx = from; fx < 0.95; fx += 0.01) {
    const spot: [number, number] = [fx, row];
    const found = await offered(page, spot);
    if (what === 'body' ? found === 'body' : found === 'other' && / по /.test((await previewText(page)) ?? '')) return spot;
  }
  throw new Error(`No spot offering «${what}» was found`);
}

async function previewText(page: Page): Promise<string | null> {
  const preview = page.locator('.viewport-labels .scene-label--preview');
  return (await preview.count()) > 0 ? await preview.first().textContent() : null;
}

/** A spot well inside the outline of the inscribed sphere, clear of the cube's lines and of the point M at the centre. */
const INSIDE_SPHERE: [number, number] = [0.58, 0.34];

/** A spot well inside the outline of the cube in its circumscribed sphere, clear of its lines and of the point M. */
const INSIDE_CUBE: [number, number] = [0.58, 0.53];

test('a sphere inscribed in the cube takes the press inside its outline and the cube face takes it outside', async ({ page }) => {
  await addSphereAt(page, { kind: 'length', value: '2' });
  await chooseDrawingTool(page, 'Поставить точку');

  // The sphere is behind the cube's front face by depth, yet it is drawn over it: inside its outline it is the sphere.
  expect(await offered(page, INSIDE_SPHERE)).toBe('body');
  // Past the outline the cube face stands there, on a row clear of the cube's lines.
  const beyond = await firstSpot(page, 'face', 0.6, 0.58);
  expect(beyond[0]).toBeGreaterThan(0.6);

  await clickScene(page, INSIDE_SPHERE);
  await clickScene(page, beyond);
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: /шар|сфер/ })).toHaveCount(1);
  await expect(pointDefs(page).filter({ hasText: 'на грани' })).toHaveCount(1);
});

test('hiding the inner body gives its place back to the container', async ({ page }) => {
  await addSphereAt(page, { kind: 'length', value: '2' });
  await chooseDrawingTool(page, 'Поставить точку');
  expect(await offered(page, INSIDE_SPHERE)).toBe('body');

  await openObjectCatalog(page);
  const body = page.locator('.object-row-line').filter({ has: page.getByTestId('body-row') });
  await body.getByTestId('visibility-toggle').click();
  const label = await previewAt(page, INSIDE_SPHERE);
  expect(await canvas(page).getAttribute('data-hovered-body-surface')).toBeNull();
  expect(label).toMatch(/ по /);
});

test('a cube in its circumscribed sphere takes the press inside the cube and the sphere takes it outside the cube', async ({ page }) => {
  await addSphereAt(page, { kind: 'to-vertex', vertex: 'A' });
  await chooseDrawingTool(page, 'Поставить точку');

  // Inside the cube's outline the cube's face is drawn over the sphere, though the sphere is nearer by depth.
  expect(await offered(page, INSIDE_CUBE)).toBe('other');
  expect(await previewText(page)).toMatch(/грани/);
  // The sphere takes the press only past the cube's outline.
  const sphereOnly = await firstSpot(page, 'body', 0.5, 0.5);
  expect(sphereOnly[0]).toBeGreaterThan(0.63);
});
