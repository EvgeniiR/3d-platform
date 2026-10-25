import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseMethod,
  exitWalkthrough,
  clickScene,
  expectMethod,
  expectMethodAvailable,
  findPointSpot,
  libraryButton,
  libraryDialog,
  openTaskFields,
  openWalkthrough,
  stepRows,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
  walkthroughEntry,
} from './helpers';

/**
 * A proof task is posed the way every task is — pick the kind, point at the drawing — and the
 * claim is decided before any method runs: a true one is proved by the coordinate method or by
 * the school criterion, a false one is refused in words as soon as the fields are filled.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const slot = (page: Page, label: string) => page.locator('.slot').filter({ has: page.getByText(label, { exact: true }) });

/** Where the named vertices are drawn, taken before the task's own capture takes the tool. */
async function spotsOf(page: Page, names: readonly string[]): Promise<Record<string, [number, number]>> {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spots: Record<string, [number, number]> = {};
  for (const name of names) spots[name] = await findPointSpot(page, name, { preferInterior: true });
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  return spots;
}

/** Picks the line by its two vertices and then the plane by three, the way a teacher points them out. */
async function askLineAndPlane(page: Page, line: readonly string[], plane: readonly string[]): Promise<void> {
  const spots = await spotsOf(page, [...line, ...plane]);
  await page.getByLabel('Что найти').selectOption('prove-line-plane-parallel');
  await expect(page.locator('.capture-bar')).toBeVisible();
  for (const name of [...line, ...plane]) await clickScene(page, spots[name]);
  await openTaskFields(page);
}

test('the proofs are their own group of “What to find”, eight kinds', async ({ page }) => {
  const group = page.getByLabel('Что найти').locator('optgroup[label="Доказательства"]');
  await expect(group.locator('option')).toHaveText([
    'Доказать: прямые перпендикулярны',
    'Доказать: прямая перпендикулярна плоскости',
    'Доказать: плоскости перпендикулярны',
    'Доказать: прямые параллельны',
    'Доказать: прямая параллельна плоскости',
    'Доказать: плоскости параллельны',
    'Доказать: прямые скрещиваются',
    'Доказать: три отрезка пересекаются в одной точке',
  ]);
});

test('a line parallel to a plane: the claim is proved, the answer stays hidden until shown, reload keeps the question', async ({
  page,
}) => {
  await askLineAndPlane(page, ['A', 'A1'], ['D', 'D1', 'C1']);
  await expect(slot(page, 'Прямая').locator('.chip')).toHaveCount(2);
  await expect(slot(page, 'Плоскость').locator('.chip')).toHaveCount(3);

  await openWalkthrough(page);
  await expect(page.locator('.answer__hidden')).toBeVisible();
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText('Прямая AA₁ параллельна плоскости DD₁C₁');
  await expect(page.locator('.answer__value annotation')).toHaveText(
    /^\\overrightarrow\{AA_\{1\}\}=1\\cdot \\overrightarrow\{DD_\{1\}\}\+0\\cdot \\overrightarrow\{DC_\{1\}\},\\ A\\notin DD_\{1\}C_\{1\}/,
  );

  // The board after a reload: the walkthrough returns with the answer the teacher had shown, and
  // once it is left the kind and both fields are there with no answer on the task column.
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(walkthroughCard(page)).toBeVisible();
  await expect(page.getByTestId('answer-words')).toHaveText('Прямая AA₁ параллельна плоскости DD₁C₁');
  await exitWalkthrough(page);
  await expect(page.getByLabel('Что найти')).toHaveValue('prove-line-plane-parallel');
  await openTaskFields(page);
  await expect(slot(page, 'Прямая').locator('.chip')).toHaveCount(2);
  await expect(slot(page, 'Плоскость').locator('.chip')).toHaveCount(3);
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

/** Opens a task-book entry through the library dialog, the way a teacher browses to it. */
async function openTaskbookEntry(page: Page, title: string): Promise<void> {
  await libraryButton(page).click();
  const dialog = libraryDialog(page);
  await dialog.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await dialog.getByRole('button', { name: 'Все задачи' }).click();
  await dialog.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await dialog.locator('.library-item').filter({ hasText: title }).click();
  await dialog.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  const replacement = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('the geometric method proves a line perpendicular to a plane by the criterion, through two intersecting lines of the plane', async ({
  page,
}) => {
  await openTaskbookEntry(page, 'Четырёхугольная пирамида: диагональ основания перпендикулярна диагональному сечению');
  await expectMethodAvailable(page, 'synthetic', true);
  await expectMethod(page, 'synthetic');
  await openWalkthrough(page);
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').first()).toHaveText('Центр основания O');
  await expect(page.locator('.step__title').last()).toHaveText('Прямая AC перпендикулярна плоскости SBD');
  const lastStep = stepRows(page).last();
  await lastStep.locator('button.step').click();
  // The criterion is applied to two intersecting lines of the plane, BD and the height SO.
  await expect(lastStep).toContainText('Прямая, перпендикулярная двум пересекающимся прямым плоскости, перпендикулярна этой плоскости');
  await expect(lastStep.locator('annotation').first()).toHaveText(/^SO\\perp \(ABC\)/);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText('Прямая AC перпендикулярна плоскости SBD');
  await expect(page.locator('.answer__value annotation')).toHaveText(/^AC\\perp \(SBD\)/);
});

test('a false claim is refused in words as soon as the fields are filled, and no answer is shown', async ({ page }) => {
  await askLineAndPlane(page, ['A', 'C1'], ['A', 'B', 'C']);
  // Every method gives the same refusal, said once as the reason the method is unavailable.
  await expect(walkthroughEntry(page)).toBeDisabled();
  await expect(page.locator('.solution-method__reason')).toHaveText('Утверждение неверно: прямая AC₁ пересекает плоскость ABC в точке A.');
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

test('three concurrent segments: the task-book entry opens with the coordinate proof', async ({ page }) => {
  await openTaskbookEntry(page, 'Тетраэдр: отрезки из вершин в центры противоположных граней');
  // The geometric argument does not answer this kind; the coordinate one is the entry's only method,
  // and the claim is affine, so it is proved in the affine basis AB, AC, AD without any length.
  await expectMethodAvailable(page, 'synthetic', false);
  await chooseMethod(page, 'coordinate');
  await expectMethod(page, 'coordinate');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').first()).toHaveText('Аффинный базис');
  await expect(page.locator('.step__title').last()).toHaveText('В каком отношении K делит отрезки');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(
    'Отрезки AM₁, BM₂ и CM₃ пересекаются в точке K и делятся ею в отношении 3 : 1, считая от A, B и C',
  );
});
