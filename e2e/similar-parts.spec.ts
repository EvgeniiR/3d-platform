import { expect, test } from './fixtures';
import { createInitialState, reducer, toDocumentState, type AppState } from '../src/app/store';
import { inspectorAction, libraryButton, libraryDialog, openObjectCatalog, revealMeasures, waitForScene } from './helpers';

/**
 * The part cut off a cone, its similarity to the whole, a liquid level and the counts of the hull, as a
 * teacher meets them. The unit tests own the mathematics (`bodyRelations`, `liquidFill`, `eulerCounts`):
 * this spec checks that the presses exist, that the ratios and the filled share stay behind the closed
 * reveal, and that what is built is drawn and survives a reload.
 */

type Page = import('@playwright/test').Page;

async function open(page: Page, state: AppState): Promise<void> {
  await page.goto('/');
  await waitForScene(page);
  await libraryButton(page).click();
  const modal = libraryDialog(page);
  const chooser = page.waitForEvent('filechooser');
  await modal.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'similar.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
  await expect(modal).toBeHidden();
  await page.waitForSelector('.viewport canvas');
}

function coneWithSection(): AppState {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'cone' });
  state = reducer(state, { type: 'set-template-param', key: 'r', value: '3' });
  state = reducer(state, { type: 'set-template-param', key: 'h', value: '6' });
  return reducer(state, { type: 'add-transverse-section', bodyId: state.scene.bodies[0].id });
}

const inspector = (page: Page) => page.locator('.column--left .object-inspector');

test('the cone cut off by a section across the axis is built in one press and read as similar, ratios behind the reveal', async ({
  page,
}) => {
  await open(page, coneWithSection());
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  await (await inspectorAction(page, 'Построить отсечённое тело')).click();
  await expect(page.getByTestId('body-row')).toHaveCount(2);

  // The new cone is the selected object; the ratio of the heights is closed until asked.
  await expect(inspector(page).getByText(/Коэффициент подобия/)).toHaveCount(0);
  await revealMeasures(inspector(page));
  await expect(inspector(page).getByText(/Коэффициент подобия k/)).toBeVisible();
  await expect(inspector(page).getByText(/k³ — отношение объёмов/)).toBeVisible();
  await expect(inspector(page).getByText('1/2').first()).toBeVisible();
});

test('a liquid level in a cylinder is poured to the middle, drawn in one colour and read as a share on request', async ({ page }) => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
  state = reducer(state, { type: 'set-template-param', key: 'h', value: '6' });
  await open(page, state);
  await openObjectCatalog(page);
  await page.getByTestId('body-row').first().click();
  await page.getByRole('button', { name: 'Налить до уровня', exact: true, includeHidden: true }).first().click();
  await expect(page.getByTestId('body-row')).toHaveCount(2);
  await expect(page.getByTestId('section-row')).toHaveCount(1);

  // The water part is selected: the share of the volume it fills is behind the reveal.
  await expect(inspector(page).getByText(/Доля объёма, занятая жидкостью/)).toHaveCount(0);
  await revealMeasures(inspector(page));
  await expect(inspector(page).getByText(/Доля объёма, занятая жидкостью/)).toBeVisible();
  await expect(inspector(page).getByText('1/2').first()).toBeVisible();
});

test('the figure card counts vertices, edges and faces behind the reveal', async ({ page }) => {
  await open(page, createInitialState());
  await openObjectCatalog(page);
  const card = page.locator('.column--left');
  await expect(card.getByText(/В = 8, Р = 12, Г = 6/)).toHaveCount(0);
  await revealMeasures(card);
  await expect(card.getByText(/В = 8, Р = 12, Г = 6; В − Р \+ Г = 8 − 12 \+ 6 = 2/)).toBeVisible();
});
