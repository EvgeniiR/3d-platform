import { createInitialState } from '../src/app/store';
import { run } from '../src/test/storeHarness';
import { expect, test } from './fixtures';
import {
  chooseMethod,
  fillTaskField,
  openDocumentState,
  openFigureRoute,
  openTaskField,
  openWalkthrough,
  showAllSteps,
  showAnswer,
  waitForScene,
  waitForStoredWork,
} from './helpers';

test('authors a ratio with a perpendicular plane and keeps the exact result after reload', async ({ page }) => {
  const state = run(
    createInitialState(),
    { type: 'set-template', id: 'box' },
    { type: 'set-template-param', key: 'a', value: '5' },
    { type: 'set-template-param', key: 'b', value: '3' },
    { type: 'set-template-param', key: 'c', value: '4' },
    { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'A', b: 'C1' } },
    { type: 'set-task-kind', kind: 'segment-plane-ratio' },
  );
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openDocumentState(page, state);
  await waitForScene(page, true, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1', 'M']);

  await openFigureRoute(page, 'add');
  const panel = page.getByRole('tabpanel', { name: 'Построение', exact: true }).locator('.add-object-panel:visible');
  const planeChoice = panel.locator('[data-add-choice="plane"]');
  if (!(await planeChoice.isVisible())) await panel.getByRole('button', { name: 'Другое построение', exact: true }).click();
  await planeChoice.click();
  await panel.getByRole('combobox', { name: 'Как задана плоскость', exact: true }).selectOption('perpendicular-line');
  await panel.getByRole('combobox', { name: 'Точка плоскости', exact: true }).selectOption({ label: 'M' });
  await panel.getByRole('combobox', { name: 'Перпендикулярна прямой: 1-я точка', exact: true }).selectOption({ label: 'A' });
  await panel.getByRole('combobox', { name: 'Перпендикулярна прямой: 2-я точка', exact: true }).selectOption({ label: 'C₁' });
  await panel.getByRole('button', { name: 'Построить плоскость', exact: true }).click();

  const field = await openTaskField(page, 'Плоскость');
  await field.getByRole('button', { name: 'Плоскость α', exact: true }).click();
  await fillTaskField(page, 'Начало отрезка', ['A1']);
  await fillTaskField(page, 'Конец отрезка', ['B1']);
  const statement = page.locator('.task-panel').getByRole('textbox', { name: 'Условие, связанное с фигурой', exact: true });
  await expect(statement).toContainText('плоскость, проходящая через M перпендикулярно прямой AC₁, делит отрезок A₁B₁');
  await chooseMethod(page, 'coordinate');
  const card = await openWalkthrough(page);
  await showAllSteps(page);
  await showAnswer(page);
  const answer = card.locator('.answer__value annotation[encoding="application/x-tex"]');
  await expect(answer).toContainText('9:16');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page, true, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1', 'M']);
  await expect(answer).toContainText('9:16');
});
