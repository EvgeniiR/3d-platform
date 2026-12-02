import { expect, test } from './fixtures';
import { createInitialState, reducer, toDocumentState } from '../src/app/store';
import { addPoint, withSection } from '../src/model/sceneObjects';
import { libraryButton, libraryDialog, openObjectCatalog, revealMeasures, waitForScene, waitForStoredWork } from './helpers';

/**
 * An oblique cut of a cylinder or a cone is drawn as its true curve, kept as the exact plane and
 * body, and measured only where the field can state it. The unit and regression tests own the
 * mathematics (`conicSection`, `conicOutline`); this spec checks that the object reaches the
 * drawings, says what it does not do, offers no press that would build vertices or a solver
 * argument for it, and survives a reload.
 */

type Page = import('@playwright/test').Page;

/** A round body with a section through three points of its own, loaded as a document. */
async function openCut(page: Page, body: 'cylinder' | 'cone', points: readonly (readonly [string, string, string])[]): Promise<void> {
  let state = reducer(createInitialState(), { type: 'set-template', id: body });
  state = reducer(state, { type: 'set-template-param', key: 'r', value: body === 'cylinder' ? '2' : '3' });
  state = reducer(state, { type: 'set-template-param', key: 'h', value: '6' });
  let scene = state.scene;
  const names = ['P', 'Q', 'R'];
  for (const [index, [x, y, z]] of points.entries())
    scene = addPoint(scene, { name: names[index], role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
  const target = scene.bodies[0].id;
  scene = withSection(scene, { refs: scene.points.filter((point) => names.includes(point.name)).map((point) => point.id) }, target);
  state = { ...state, scene };
  await page.goto('/');
  await waitForScene(page);
  await libraryButton(page).click();
  const modal = libraryDialog(page);
  const chooser = page.waitForEvent('filechooser');
  await modal.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'oblique.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
  await expect(modal).toBeHidden();
  await page.waitForSelector('.viewport canvas');
}

const inspector = (page: Page) => page.locator('.column--left .object-inspector');

test('an ellipse whole inside a cylinder is drawn, has an exact area and no vertices press', async ({ page }) => {
  // The plane z = 3 + x: it leaves the lateral surface between the bases, so the ellipse is whole.
  await openCut(page, 'cylinder', [
    ['0', '0', '3'],
    ['1', '0', '4'],
    ['0', '1', '3'],
  ]);
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  await expect(
    inspector(page)
      .getByText(/Эллипс/)
      .first(),
  ).toBeVisible();
  await revealMeasures(inspector(page));
  // π r² |n||d| / |n·d| = π · 4 · 6√2 / 6 = 4√2 π, written exactly with its decimal behind ≈.
  await expect(inspector(page).getByText(/4√2π/)).toBeVisible();
  await expect(inspector(page).getByText(/Площадь этого сечения площадка не вычисляет/)).toHaveCount(0);
  await expect(inspector(page).getByText(/На развёртке это сечение не показано/)).toBeVisible();
  for (const name of ['Построить вершины и стороны', 'Найти площадь этого сечения'])
    await expect(page.getByRole('button', { name, exact: true, includeHidden: true })).toHaveCount(0);

  // The orthographic drawing draws the curve: a fill and pieces of the outline, solid and dashed together.
  await page.locator('.center-tabs').getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection-section')).toHaveCount(1);
  await expect(page.locator('[data-testid="projection-section"] .proj-section-fill')).toHaveCount(1);
  expect(await page.getByTestId('projection-section-side').count()).toBeGreaterThan(0);
  expect(await page.getByTestId('projection-section-hidden').count()).toBeGreaterThan(0);
});

test('a branch of a hyperbola on a cone says the platform does not compute its area, and survives a reload', async ({ page }) => {
  // The plane x = 1 does not contain the axis and is parallel to it: a hyperbola, closed by a chord of the base.
  await openCut(page, 'cone', [
    ['1', '0', '0'],
    ['1', '1', '0'],
    ['1', '0', '1'],
  ]);
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  await expect(
    inspector(page)
      .getByText(/Гипербола/)
      .first(),
  ).toBeVisible();
  await expect(inspector(page).getByText(/Площадь этого сечения площадка не вычисляет/)).toBeVisible();
  // The net says, beside the sheet, that it does not carry this section.
  await page.locator('.center-tabs').getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-conic-note')).toBeVisible();

  await page.locator('.center-tabs').getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection-section')).toHaveCount(1);
  // The curve is drawn in pieces, solid where the body does not hide it and dashed where it does: which of the two
  // depends on the side the section faces, so the pieces are counted together.
  const pieces = page.locator('[data-testid="projection-section-side"], [data-testid="projection-section-hidden"]');
  await expect.poll(() => pieces.count()).toBeGreaterThan(0);

  // The document stores the plane and the body, nothing of the curve: after a reload it is rebuilt.
  await waitForStoredWork(page);
  await page.reload();
  await page.waitForSelector('.viewport canvas');
  await page.locator('.center-tabs').getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection-section')).toHaveCount(1);
});
