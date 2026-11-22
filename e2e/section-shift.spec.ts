import { openConstructionForm } from './helpers';
import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { openFigureRoute, openObjectCatalog, touchFinger, useCoarsePointer, waitForScene, waitForStoredWork } from './helpers';

/**
 * “Translation” of a section, end to end.
 *
 * The unit sweep owns the mathematics: every stop of the slider over five figures, the
 * corners exact and in the moved plane, a contact at both ends. What it cannot see is the
 * control itself — that the keyboard, a mouse and a finger all move the plane, that one
 * gesture is one undo step however many stops it passes, and that a reload brings the moved
 * plane back.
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
  if ((await fill.count()) === 0) return 0;
  return ((await fill.getAttribute('points')) ?? '').trim().split(/\s+/).length;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** The cube's section through B, D and A₁, built by the form, and its inspector open beside the projection. */
async function cutAndInspect(page: Page): Promise<void> {
  await openFigureRoute(page, 'add');
  await openConstructionForm(page, 'section');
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
  const disclosure = inspector(page).getByRole('button', { name: 'Параллельный перенос', exact: true });
  if ((await disclosure.getAttribute('aria-expanded')) !== 'true') await disclosure.click();
}

/** Where on the slider's track a stop lies — the track spans the element's width. */
async function stopSpot(control: Locator, index: number, of: number): Promise<{ x: number; y: number }> {
  const box = await control.boundingBox();
  if (!box) throw new Error('the slider is not on screen');
  return { x: box.x + (box.width * index) / of, y: box.y + box.height / 2 };
}

test('the keyboard walks the plane across the cube, and one run of arrows is one undo step', async ({ page }) => {
  await cutAndInspect(page);
  // 49 stops across the cube: the plane BDA₁ stands a third of the way from A to C₁.
  await expect(slider(page)).toHaveAttribute('max', '48');
  await expect(slider(page)).toHaveValue('16');
  const initialSliderTop = (await slider(page).boundingBox())!.y;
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
  expect((await slider(page).boundingBox())!.y).toBeCloseTo(initialSliderTop, 1);
  await expect.poll(() => corners(page)).toBe(0);
  await expect(inspector(page).getByText('Плоскость касается многогранника в вершине C₁', { exact: true })).toHaveCount(1);
  await expect(inspector(page).locator('.callout--info').filter({ hasText: 'в вершине C₁' })).toHaveCount(1);
  await expect(inspector(page).locator('.callout--error')).toHaveCount(0);
  await expect(inspector(page).getByRole('button', { name: 'Построить вершины и стороны' })).toHaveCount(0);
  await expect(page.getByTestId('projection').getByTestId('projection-cue-point')).toHaveCount(1);
  await expect(inspector(page).getByRole('button', { name: 'Перенести плоскость на шаг вперёд' })).toBeDisabled();
});

test('a mouse drag is one undo step, and “Reset” puts the plane back', async ({ page }) => {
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

  // «+» twice, then “Reset”: a step each, and back on the three points.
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
  await expect(inspector(page).getByRole('button', { name: 'Параллельный перенос', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(slider(page)).toHaveValue('22');
  await view(page, 'Проекция').click();
  await expect.poll(() => corners(page)).toBe(6);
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

  test('touch selects which side volume to measure', async ({ page }) => {
    await useCoarsePointer(page);
    await cutAndInspect(page);
    await inspector(page).getByRole('button', { name: 'Измерения при движении' }).tap();
    const samples = inspector(page).getByTestId('exploration-samples');
    const quantity = samples.getByLabel('Что измерить');
    const measure = samples.getByRole('button', { name: 'Измерить в этом положении' });
    const readings = samples.getByTestId('exploration-reading');

    await quantity.selectOption('start');
    await measure.tap();
    await expect(readings.getByRole('cell')).toContainText('32/3');
    await quantity.selectOption('end');
    await expect(readings).toHaveCount(0);
    await measure.tap();
    await expect(readings.getByRole('cell')).toContainText('160/3');
  });
});

test('an opened measurement reveal reserves its height while the plane touches a vertex', async ({ page }) => {
  await cutAndInspect(page);
  await inspector(page).getByRole('button', { name: 'Показать размеры', exact: true }).click();
  await expect(inspector(page).getByTestId('measure-row')).not.toHaveCount(0);
  const top = (await slider(page).boundingBox())!.y;
  await slider(page).press('End');
  await expect(slider(page)).toHaveValue('48');
  await expect(inspector(page).getByTestId('measure-row')).toHaveCount(0);
  expect((await slider(page).boundingBox())!.y).toBeCloseTo(top, 1);
  await slider(page).press('ArrowLeft');
  await expect(inspector(page).getByTestId('measure-row')).not.toHaveCount(0);
  expect((await slider(page).boundingBox())!.y).toBeCloseTo(top, 1);
});

test('section measurements reveal only chosen stops and mark a point contact as zero area', async ({ page }) => {
  await cutAndInspect(page);
  const open = inspector(page).getByRole('button', { name: 'Измерения при движении' });
  await open.click();
  const samples = inspector(page).getByTestId('exploration-samples');
  const sample = samples.getByRole('button', { name: 'Измерить в этом положении' });
  await expect(sample).toBeDisabled();
  await samples.getByLabel('Что измерить').selectOption('area');
  await expect(samples.getByTestId('exploration-reading')).toHaveCount(0);

  const readings = samples.getByTestId('exploration-reading');
  await sample.click();
  await expect(readings.first().getByRole('rowheader')).toHaveText('0');
  await expect(readings.first().getByRole('cell')).toContainText('8√3');
  await expect(readings.first().getByRole('cell')).toContainText('Вершин сечения: 3');
  await slider(page).press('End');
  await expect(readings).toHaveCount(1);
  await sample.click();
  await expect(readings.last().getByRole('rowheader')).toHaveText('2/3');
  await expect(readings.last().getByRole('cell')).toContainText('0');
  await expect(readings.last().getByRole('cell')).toContainText('Точка касания');
  await expect(inspector(page).getByTestId('measure-row')).toHaveCount(0);

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openSection(page);
  await expect(slider(page)).toHaveValue('48');
  await open.click();
  await expect(sample).toBeDisabled();
  await expect(samples.getByTestId('exploration-reading')).toHaveCount(0);
});
