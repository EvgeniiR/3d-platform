import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { clickScene, findPointSpot, openTaskFields, waitForScene, waitForStoredWork } from './helpers';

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

test('the proofs are their own group of «Что найти», five kinds', async ({ page }) => {
  const group = page.getByLabel('Что найти').locator('optgroup[label="Доказательства"]');
  await expect(group.locator('option')).toHaveText([
    'Доказать: прямые параллельны',
    'Доказать: прямая параллельна плоскости',
    'Доказать: плоскости параллельны',
    'Доказать: прямые скрещиваются',
    'Доказать: три отрезка пересекаются в одной точке',
  ]);
});

test('a line parallel to a plane: the claim is proved, the answer stays hidden until shown, reload keeps the question', async ({ page }) => {
  await askLineAndPlane(page, ['A', 'A1'], ['D', 'D1', 'C1']);
  await expect(slot(page, 'Прямая').locator('.chip')).toHaveCount(2);
  await expect(slot(page, 'Плоскость').locator('.chip')).toHaveCount(3);

  await page.getByRole('button', { name: 'Решить' }).click();
  await expect(page.locator('.answer__hidden')).toBeVisible();
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText('Прямая AA₁ параллельна плоскости DD₁C₁');
  await expect(page.locator('.answer__value annotation')).toHaveText(/^\\vec\{n\}\\cdot\\overrightarrow\{AA_\{1\}\}=0,\\ A\\notin DD_\{1\}C_\{1\}/);

  // The board after a reload: the kind and both fields are there, and the answer is not.
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Что найти')).toHaveValue('prove-line-plane-parallel');
  await openTaskFields(page);
  await expect(slot(page, 'Прямая').locator('.chip')).toHaveCount(2);
  await expect(slot(page, 'Плоскость').locator('.chip')).toHaveCount(3);
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

test('the geometric method proves it by the criterion of §7, through the parallel edge lying in the plane', async ({ page }) => {
  await askLineAndPlane(page, ['A', 'A1'], ['D', 'D1', 'C1']);
  const method = page.getByLabel('Метод решения', { exact: true });
  await expect(method.locator('option', { hasText: 'Геометрический' })).not.toContainText('недоступен');
  await method.selectOption('synthetic');
  await expect(method).toHaveValue('synthetic');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').first()).toHaveText('AA₁ ∥ DD₁ по определению фигуры');
  await expect(page.locator('.step__title').last()).toHaveText('Признак параллельности прямой и плоскости');
  await expect(page.locator('.step').last()).toContainText('Секущая плоскость через параллельные прямые AA₁ и DD₁');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  // The words are the claim, whichever argument proved it; the formula is this argument's own.
  await expect(page.getByTestId('answer-words')).toHaveText('Прямая AA₁ параллельна плоскости DD₁C₁');
  await expect(page.locator('.answer__value annotation')).toHaveText(/^AA_\{1\}\\parallel DD_\{1\}/);
});

test('a false claim is refused in words as soon as the fields are filled, and no answer is shown', async ({ page }) => {
  await askLineAndPlane(page, ['A', 'C1'], ['A', 'B', 'C']);
  // Every method gives the same refusal, said once as the reason the method is unavailable.
  await expect(page.getByRole('button', { name: 'Решить' })).toBeDisabled();
  await expect(page.locator('.solution-method__reason')).toHaveText('Утверждение неверно: прямая AC₁ пересекает плоскость ABC в точке A.');
  await expect(page.locator('.answer__value')).toHaveCount(0);
});
