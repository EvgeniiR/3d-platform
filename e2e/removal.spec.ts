import { expect, test } from './fixtures';
import { openDocumentState, openFigureEditor, openObjectCatalog, vertexInputs, waitForScene, waitForStoredWork } from './helpers';
import { createInitialState, reducer, type Action, type AppState } from '../src/app/store';

/*
 * What a dialog says goes is what goes, and the way back it promises is on the screen: the
 * question before a replacement or a deletion, the line under the drawing and the reducer read
 * one record (src/app/removal.ts; the sweep over every task is src/app/removal.test.ts). Here
 * the same promise is checked where a teacher meets it, in the browser.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

test('replacing a figure names the cut that goes with it, and the strip takes the replacement back', async ({ page }) => {
  const cylinder = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
  const prepared = run(cylinder, { type: 'add-axial-section', bodyId: cylinder.scene.bodies[0].id });
  await openDocumentState(page, prepared);

  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('cone');
  const dialog = page.getByRole('dialog', { name: 'Это другая фигура' });
  await expect(dialog).toBeVisible();
  // The cut is named, not only the point it stands on.
  await expect(dialog).toContainText('сечение цилиндра');
  await expect(dialog).toContainText('«Отменить» в строке под чертежом');

  await dialog.getByRole('button', { name: 'Собрать заново' }).click();
  const notice = page.getByTestId('removal-notice');
  await expect(notice).toContainText('сечение цилиндра');
  // A board has no Ctrl+Z: the button the dialog promised is under the drawing.
  await page.locator('.center-status').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByLabel('Заготовка фигуры')).toHaveValue('cylinder');
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(1);
});

test('«Вернуть как было» takes back every coordinate typed into a vertex, not only the last one', async ({ page }) => {
  await openFigureEditor(page);
  const before = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
  for (const axis of ['x', 'y', 'z']) {
    await page.getByLabel(`${axis} вершины A₁`, { exact: true }).fill('2');
  }

  const strip = page.locator('.center-status');
  await strip.getByRole('button', { name: 'Вернуть как было' }).click();
  expect(await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value))).toEqual(before);
});

test('a refused edge is not described by the overview, and the template can be restored while it stands', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('z вершины A₁', { exact: true }).fill('9');
  await page.getByLabel(/^Длина ребра/).fill('-3');
  // The figure editor's own refusal; the statement beside the drawing raises a notice of its own
  // about the size it can no longer state (D-061).
  const refusal = page.locator('.column--left .callout--error');
  await expect(refusal).toContainText('нужно положительное число');

  await page.getByRole('button', { name: 'Вернуть заготовку' }).click();
  await expect(page.locator('.callout--error')).toBeHidden();
  await expect(page.getByLabel('z вершины A₁', { exact: true })).toHaveValue('4');
  await expect(page.getByLabel(/^Длина ребра/)).toHaveValue('4');
});

test('restoring a template removes an added coincident vertex and survives undo and reload', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByRole('button', { name: '+ вершина многогранника', exact: true }).click();
  await expect(page.getByLabel('x вершины E', { exact: true })).toHaveValue('0');
  await openObjectCatalog(page);
  await expect(page.getByText('Вершины E и A стоят в одной точке', { exact: true })).toBeVisible();
  await expect(
    page
      .locator('.column--left .callout--warning')
      .filter({ hasText: 'Вершины изменены вручную — фигура больше не совпадает с заготовкой.' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Вернуть заготовку', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Вернуть фигуру к заготовке?' });
  await expect(dialog).toContainText('E');
  await dialog.getByRole('button', { name: 'Оставить как есть' }).click();
  await expect(page.getByRole('button', { name: 'Открыть E', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Вернуть заготовку', exact: true }).click();
  await dialog.getByRole('button', { name: 'Вернуть заготовку', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Открыть E', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Вернуть заготовку', exact: true })).toHaveCount(0);

  await page.locator('.center-status').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Открыть E', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Вернуть заготовку', exact: true }).click();
  await dialog.getByRole('button', { name: 'Вернуть заготовку', exact: true }).click();
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(page.getByRole('button', { name: 'Открыть E', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Вернуть заготовку', exact: true })).toHaveCount(0);
  await openFigureEditor(page);
  await expect(page.getByLabel('Имя вершины E', { exact: true })).toHaveCount(0);
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);
});

test('restoring from the editor lists dependent objects and task data before removing them', async ({ page }) => {
  const prepared = run(
    createInitialState(),
    { type: 'add-vertex' },
    { type: 'set-point-coord', id: 'E', axis: 'x', value: '9' },
    { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'E', b: 'B' } },
    { type: 'add-derived-point', name: 'Kept', def: { kind: 'midpoint', a: 'A', b: 'B' } },
    { type: 'add-segment', a: 'M', b: 'C' },
  );
  // An older restore could persist this false flag with the extra vertex still present.
  await openDocumentState(page, { ...prepared, figureEdited: false, slots: { l1: ['E', 'B'], l2: ['A', 'C'] } });
  await openFigureEditor(page);
  await page.getByRole('button', { name: 'Вернуть заготовку', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Вернуть фигуру к заготовке?' });
  await expect(dialog).toContainText('E');
  await expect(dialog).toContainText('M');
  await expect(dialog).toContainText('данные задачи');
  await expect(dialog).not.toContainText('Kept');
  await dialog.getByRole('button', { name: 'Вернуть заготовку', exact: true }).click();
  await expect(page.getByLabel('Имя вершины E', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('removal-notice')).toContainText('M');
  await openObjectCatalog(page);
  await expect(page.locator('.column--left .figure-overview')).toContainText('Kept');
});
