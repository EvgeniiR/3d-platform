import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { nextFrames, openFigureRoute, openObjectCatalog, touchFinger, useCoarsePointer, waitForScene, waitForStoredWork } from './helpers';

/**
 * «Параллельный перенос» of a section, end to end.
 *
 * The unit sweep owns the mathematics: every stop of the slider over five figures, the
 * corners exact and in the moved plane, a contact at both ends. What it cannot see is the
 * control itself — that the keyboard, a mouse and a finger all move the plane, that one
 * gesture is one undo step however many stops it passes, that a reload brings the moved
 * plane back, and that a presentation keeps the slider while it keeps nothing else.
 *
 * The orthographic drawing is the witness: it is SVG, drawn from the same render record as
 * the scene and the net, so the number of corners of the cut is readable from the page. On
 * the cube cut by BDA₁ that number is the lesson: 3 at the start, 6 half a third further.
 */

const view = (page: Page, name: string) => page.locator('.center-tabs').getByRole('button', { name, exact: true });
const inspector = (page: Page) => page.locator('.column--left .object-inspector');
const slider = (page: Page) => inspector(page).getByRole('slider', { name: 'Параллельный перенос' });
const undo = (page: Page) => page.getByLabel('История изменений').getByRole('button', { name: 'Отменить' });

/** How many corners the section has on the orthographic drawing right now; 0 when none is drawn. */
async function corners(page: Page): Promise<number> {
  const fill = page.locator('[data-testid="projection-section"] .proj-section-fill');
  if (await fill.count() === 0) return 0;
  return ((await fill.getAttribute('points')) ?? '').trim().split(/\s+/).length;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** The cube's section through B, D and A₁, built by the form, and its inspector open beside the projection. */
async function cutAndInspect(page: Page): Promise<void> {
  await openFigureRoute(page, 'add');
  await page.locator('.add-object-panel').getByRole('button', { name: 'Сечение', exact: true }).click();
  await page.getByLabel('1-я точка секущей плоскости').selectOption('B');
  await page.getByLabel('2-я точка секущей плоскости').selectOption('D');
  await page.getByLabel('3-я точка секущей плоскости').selectOption('A1');
  await page.getByRole('button', { name: 'Построить сечение' }).click();
  await view(page, 'Проекция').click();
  await openSection(page);
  await expect.poll(() => corners(page)).toBe(3);
}

async function openSection(page: Page): Promise<void> {
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'section');
}

/** Where on the slider's track a stop lies — the track spans the element's width. */
async function stopSpot(control: Locator, index: number, of: number): Promise<{ x: number; y: number }> {
  const box = await control.boundingBox();
  if (!box) throw new Error('ползунок не на экране');
  return { x: box.x + (box.width * index) / of, y: box.y + box.height / 2 };
}

test('the keyboard walks the plane across the cube, and one run of arrows is one undo step', async ({ page }) => {
  await cutAndInspect(page);
  // 49 stops across the cube: the plane BDA₁ stands a third of the way from A to C₁.
  await expect(slider(page)).toHaveAttribute('max', '48');
  await expect(slider(page)).toHaveValue('16');
  await expect(inspector(page).locator('.context-panel__head strong')).toHaveText('Сечение BDA₁');

  await slider(page).focus();
  for (let press = 0; press < 8; press += 1) await slider(page).press('ArrowRight');
  await expect(slider(page)).toHaveValue('24');
  // Between BDA₁ and CB₁D₁ every parallel plane crosses all six faces.
  await expect.poll(() => corners(page)).toBe(6);
  // The moved plane is no longer the plane through B, D and A₁, and nothing says it is.
  await expect(inspector(page).locator('.context-panel__head strong')).toHaveText('Сечение ∥ BDA₁');
  await expect(page.getByTestId('section-shift-distance')).toHaveText('На 2√3/3 ≈ 1,1547 от плоскости BDA₁');
  // …and the bridge into the task waits for it to come back.
  await expect(inspector(page).getByRole('button', { name: 'Найти площадь этого сечения' })).toBeDisabled();

  // Eight presses, one gesture, one step back.
  await undo(page).click();
  await expect(slider(page)).toHaveValue('16');
  await expect.poll(() => corners(page)).toBe(3);
  await expect(inspector(page).locator('.context-panel__head strong')).toHaveText('Сечение BDA₁');

  // At the end of the range the plane only touches the cube — a contact, not a polygon. It
  // is an answer, not an error: said once, in the neutral voice of the section's other
  // properties, with no press left to build corners that are not there, and the touched
  // vertex marked on the drawing.
  await slider(page).focus();
  await slider(page).press('End');
  await expect(slider(page)).toHaveValue('48');
  await expect.poll(() => corners(page)).toBe(0);
  await expect(inspector(page).getByText('Плоскость касается многогранника в вершине C₁', { exact: true })).toHaveCount(1);
  await expect(inspector(page).locator('.callout--info').filter({ hasText: 'в вершине C₁' })).toHaveCount(1);
  await expect(inspector(page).locator('.callout--error')).toHaveCount(0);
  await expect(inspector(page).getByRole('button', { name: 'Построить вершины и стороны' })).toHaveCount(0);
  await expect(page.getByTestId('projection').getByTestId('projection-cue-point')).toHaveCount(1);
  await expect(inspector(page).getByRole('button', { name: 'Перенести плоскость на шаг вперёд' })).toBeDisabled();
});

test('a mouse drag is one undo step, and «Вернуть» puts the plane back', async ({ page }) => {
  await cutAndInspect(page);
  const from = await stopSpot(slider(page), 16, 48);
  const to = await stopSpot(slider(page), 30, 48);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step += 1) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / 10, from.y);
  }
  await page.mouse.up();
  await expect.poll(async () => Number(await slider(page).inputValue())).toBeGreaterThan(20);
  await expect.poll(() => corners(page)).toBe(6);

  await undo(page).click();
  await expect(slider(page)).toHaveValue('16');
  await expect.poll(() => corners(page)).toBe(3);

  // «+» twice, then «Вернуть»: a step each, and back on the three points.
  const forward = inspector(page).getByRole('button', { name: 'Перенести плоскость на шаг вперёд' });
  await forward.click();
  await forward.click();
  await expect(slider(page)).toHaveValue('18');
  await expect.poll(() => corners(page)).toBe(6);
  await inspector(page).getByRole('button', { name: 'Вернуть плоскость на место' }).click();
  await expect(slider(page)).toHaveValue('16');
  await expect.poll(() => corners(page)).toBe(3);
  await expect(inspector(page).getByRole('button', { name: 'Вернуть плоскость на место' })).toBeDisabled();
  await undo(page).click();
  await expect(slider(page)).toHaveValue('18');
});

test('a moved plane is part of the lesson: a reload brings it back where it was', async ({ page }) => {
  await cutAndInspect(page);
  await slider(page).focus();
  for (let press = 0; press < 6; press += 1) await slider(page).press('ArrowRight');
  await expect.poll(() => corners(page)).toBe(6);

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-def')).toHaveText(['сечение ∥ BDA₁']);
  await page.getByTestId('section-row').click();
  await expect(slider(page)).toHaveValue('22');
  await view(page, 'Проекция').click();
  await expect.poll(() => corners(page)).toBe(6);
});

test('a presentation keeps the slider, and only the slider, in the read-only inspector', async ({ page }) => {
  await cutAndInspect(page);
  await page.getByRole('button', { name: 'Режим показа' }).click();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  await nextFrames(page);

  const drawer = page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true });
  await drawer.click();
  await expect(page.locator('.column--left')).toBeInViewport();
  await page.locator('.column--left').getByRole('button', { name: 'Все объекты', exact: true }).click();
  await page.getByTestId('section-row').click();
  const readOnly = page.locator('.column--left [data-read-only="true"]');
  await expect(readOnly).toHaveAttribute('data-inspects', 'section');
  // Authoring stays out of a presentation: no palette, no deletion, no letters to build.
  await expect(readOnly.getByRole('button', { name: 'Удалить сечение' })).toHaveCount(0);
  await expect(readOnly.getByRole('button', { name: 'Построить вершины и стороны' })).toHaveCount(0);
  await expect(readOnly.locator('.segment-colors')).toHaveCount(0);

  // The one control it mounts moves the plane in front of the class.
  const forward = readOnly.getByRole('button', { name: 'Перенести плоскость на шаг вперёд' });
  for (let press = 0; press < 4; press += 1) await forward.click();
  await expect(readOnly.getByRole('slider', { name: 'Параллельный перенос' })).toHaveValue('20');
  await expect.poll(() => corners(page)).toBe(6);
  await readOnly.getByRole('button', { name: 'Вернуть плоскость на место' }).click();
  await expect(readOnly.getByRole('slider', { name: 'Параллельный перенос' })).toHaveValue('16');
  await expect.poll(() => corners(page)).toBe(3);
});

test.describe('on an interactive board', () => {
  test.use({ hasTouch: true });

  test('a finger drags the plane, and the drag is one undo step', async ({ page }) => {
    await useCoarsePointer(page);
    await cutAndInspect(page);
    const from = await stopSpot(slider(page), 16, 48);
    const to = await stopSpot(slider(page), 28, 48);
    const finger = await touchFinger(page);
    await finger.down(from);
    await finger.moveTo(to, 12);
    await finger.up();
    await expect.poll(async () => Number(await slider(page).inputValue())).toBeGreaterThan(20);
    await expect.poll(() => corners(page)).toBe(6);

    await undo(page).click();
    await expect(slider(page)).toHaveValue('16');
    await expect.poll(() => corners(page)).toBe(3);
  });
});
