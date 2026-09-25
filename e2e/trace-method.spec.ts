import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { nextFrames, waitForScene } from './helpers';

/*
 * The trace method is a construction the class watches grow: each step draws its own
 * trace, its own continued edge and its own new point (D-060), and the polygon it ends
 * with has the same exact area every other argument gives the task (D-091).
 */

async function openTask(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await library.locator('.library-item').filter({ hasText: title }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue(title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

const method = (page: Page) => page.getByLabel('Метод решения', { exact: true });
const cueLabel = (page: Page, text: string) => page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${text}$`) });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the trace method builds the hexagonal section step by step and answers like the geometric argument', async ({ page }) => {
  await openTask(page, 'Куб: сечение через середины рёбер');
  await expect(method(page).locator('option', { hasText: 'Метод следов' })).not.toContainText('недоступен');
  await method(page).selectOption('traces');
  await expect(method(page)).toHaveValue('traces');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await expect(page.locator('.answer__value')).toHaveCount(0);

  // The first step: the trace on the base, drawn as the side MN with the given points.
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(page.locator('.step__title').first()).toHaveText('След на грани ABCD');
  await expect(page.locator('.step').first()).toContainText('след α на этой грани');
  await expect(cueLabel(page, 'MN')).toBeVisible();

  // Reveal one step at a time until the first continuation of an edge.
  const continuation = page.locator('.step').filter({ has: page.locator('.step__title').filter({ hasText: /^Продолжаем ребро/ }) });
  for (let revealed = 1; revealed < 6 && (await continuation.count()) === 0; revealed += 1) {
    await page.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
    await expect(page.locator('.step')).toHaveCount(revealed + 1);
  }
  await expect(continuation.first()).toHaveClass(/is-active/);
  await expect(continuation.first()).toContainText('Продолжаем ребро BB₁');
  await expect(continuation.first()).toContainText('продолжаем ребро BB₁ за B до точки X');
  // Its own drawing: the continued edge, labelled from the vertex it leaves, and the new point.
  await expect(cueLabel(page, 'BX')).toBeVisible();
  await expect(cueLabel(page, 'X')).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);

  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').last()).toHaveText('Площадь сечения');
  await expect(page.locator('.steps')).toContainText('Замыкаем многоугольник сечения');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const traced = await page.locator('.answer__value').textContent();
  expect(traced).toContain('12');

  // The geometric argument reaches the very same exact answer.
  await method(page).selectOption('synthetic');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.scene-label--cue')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  expect(await page.locator('.answer__value').textContent()).toBe(traced);
});

test('the trace method stays listed with its reason where a section needs parallel lines', async ({ page }) => {
  await openTask(page, 'Параллелепипед: диагональное сечение');
  await method(page).selectOption('traces');
  await expect(method(page)).toHaveValue('traces');
  await expect(page.locator('.solution-method__reason')).toContainText('След на грани A₁B₁C₁D₁');
  await expect(page.getByRole('button', { name: 'Решить', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Выбрать: Геометрический', exact: true }).click();
  await expect(method(page)).toHaveValue('synthetic');
});
