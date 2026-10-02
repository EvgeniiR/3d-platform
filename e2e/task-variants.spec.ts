import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { waitForScene } from './helpers';

async function openSchoolBook(page: Page) {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await dialog.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await dialog.getByRole('button', { name: 'Все задачи' }).click();
  return dialog;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('“Different values” cycles a cube task through prepared dimension variants and opens one with the answer hidden', async ({ page }) => {
  const dialog = await openSchoolBook(page);
  await dialog.getByLabel('Поиск по задачнику', { exact: true }).fill('Куб: расстояние от A до плоскости BDC₁');
  await expect(dialog.locator('.library-item')).toHaveCount(1);
  await dialog.locator('.library-item').click();
  const preview = dialog.getByRole('complementary', { name: 'Просмотр задачи' });
  await expect(preview.locator('.catalog-statement')).toContainText('с ребром 4');
  await expect(preview.getByText(/^Вариант /)).toHaveCount(0);

  const variantButton = preview.getByRole('button', { name: 'Другие числа', exact: true });
  await expect(variantButton).toBeVisible();
  // Primary interactive elements must be at least 40 px, whiteboard included.
  const box = await variantButton.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(40);

  await variantButton.click();
  await expect(preview.getByText('Вариант 2 из 5')).toBeVisible();
  await expect(preview.locator('.catalog-statement')).toContainText('с ребром 2');
  await expect(preview.locator('.catalog-statement')).not.toContainText('с ребром 4');
  // A preview never discloses the answer — original numbers or a variant's alike (D-024).
  await expect(preview).not.toContainText('2,3094');
  await expect(preview.locator('.answer__value')).toHaveCount(0);

  // Cycling through every prepared variant returns to the original numbers.
  await variantButton.click();
  await expect(preview.getByText('Вариант 3 из 5')).toBeVisible();
  await variantButton.click();
  await expect(preview.getByText('Вариант 4 из 5')).toBeVisible();
  await variantButton.click();
  await expect(preview.getByText('Вариант 5 из 5')).toBeVisible();
  await variantButton.click();
  await expect(preview.getByText(/^Вариант /)).toHaveCount(0);
  await expect(preview.locator('.catalog-statement')).toContainText('с ребром 4');

  // Back on variant 2, “Open problem” opens that variant, not the original.
  await variantButton.click();
  await expect(preview.getByText('Вариант 2 из 5')).toBeVisible();
  await preview.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  const replace = page.getByRole('dialog', { name: 'Открыть другую сцену?' });
  if (await replace.isVisible()) await replace.getByRole('button', { name: 'Открыть', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.waitForSelector('.viewport canvas');

  // The board carries the variant's dimension — the figure editor's own overview reads
  // it back from `templateParams`, and the generated statement repeats it.
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', 'Куб: расстояние от A до плоскости BDC₁');
  await expect(page.locator('.column--left .overview-card__summary').first()).toContainText('длина ребра 2');
  await expect(page.locator('.statement-editor__surface')).toContainText('с ребром 2');
  await expect(page.locator('.answer__value')).toHaveCount(0);
});
