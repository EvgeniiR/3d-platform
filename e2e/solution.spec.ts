import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseScale, waitForScene } from './helpers';

/**
 * Показ решения классом. Проверяется то, чего не видит модуль: что раскрытые шаги
 * переживают пересчёт, а ответ не появляется и не исчезает сам по себе.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Угол между прямыми AB и AC — задача по умолчанию, заполняется двумя списками. */
async function solveAngleLines(page: Page): Promise<void> {
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();
}

test('единица длины пересчитывает решение, не сворачивая показанное классу', async ({ page }) => {
  await solveAngleLines(page);

  await page.getByRole('button', { name: 'Показать первый шаг' }).click();
  await page.getByRole('button', { name: 'Следующий шаг' }).click();
  const shown = await page.locator('.step__title').allTextContents();
  expect(shown).toHaveLength(2);

  // Подсвечиваем второй шаг и открываем ответ — так выглядит подготовленный показ.
  const secondStep = page.locator('.step').nth(1);
  await secondStep.click();
  await expect(secondStep).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  const answer = page.locator('.answer__value');
  await expect(answer).toBeVisible();

  await chooseScale(page, 'масштаб a');

  // Решение осталось на экране и уже в новых единицах.
  await expect(page.locator('.solution__question')).toHaveCount(1);
  await expect(page.getByText('Задача изменилась — решите заново.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Решить' })).toHaveCount(0);
  await expect(answer).toBeVisible();

  // Показанные шаги на месте, к ним добавилась нормировка масштаба, подсветка сохранена.
  const after = await page.locator('.step__title').allTextContents();
  expect(after).toEqual(['Нормировка масштаба', ...shown]);
  await expect(page.locator('.step[aria-pressed="true"] .step__title')).toHaveText(shown[1]);
});

test('выключение единицы длины возвращает исходное решение', async ({ page }) => {
  await chooseScale(page, 'масштаб a');
  await solveAngleLines(page);
  await page.getByRole('button', { name: 'Показать все шаги' }).click();
  const withScale = await page.locator('.step__title').allTextContents();
  expect(withScale[0]).toBe('Нормировка масштаба');

  await chooseScale(page, 'без единицы');

  await expect(page.locator('.solution__question')).toHaveCount(1);
  const plain = await page.locator('.step__title').allTextContents();
  expect(plain).toEqual(withScale.slice(1));
});
