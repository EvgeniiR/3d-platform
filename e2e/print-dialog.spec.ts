import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { nextFrames, waitForScene } from './helpers';

/**
 * «Варианты для класса» is drawn above the columns: a print (the page laid out at the paper's width) and the
 * folding of the task column must neither close it nor bring it back unasked.
 */

const PYRAMID = 'Правильная четырёхугольная пирамида: объём';

async function openTask(page: Page, title: string) {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await dialog.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await dialog.getByRole('button', { name: 'Все задачи' }).click();
  await dialog.locator('.library-item', { hasText: title }).first().click();
  const preview = dialog.getByRole('complementary', { name: 'Просмотр задачи' });
  await expect(preview).toContainText(title);
  await preview.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  const replace = page.getByRole('dialog', { name: 'Открыть другую сцену?' });
  if (await replace.isVisible()) await replace.getByRole('button', { name: 'Открыть', exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

const variantsButton = (page: Page) => page.getByRole('button', { name: 'Варианты для класса', exact: true });
const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Варианты для класса', exact: true });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 1000 });
  await page.goto('/');
  await waitForScene(page);
});

test('a print leaves the dialog open, and a closed dialog does not come back with the task column', async ({ page }) => {
  await openTask(page, PYRAMID);
  await variantsButton(page).click();
  const dialog = dialogOf(page);
  await expect(dialog).toBeVisible();

  // The browser's print dialog lays the page out at the paper's width and then returns.
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.setViewportSize({ width: 800, height: 1100 });
  await nextFrames(page);
  await page.setViewportSize({ width: 1680, height: 1000 });
  await nextFrames(page);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await nextFrames(page);
  await expect(dialog).toBeVisible();
  await expect(page.locator('.column--right')).toBeVisible();

  // Closed, it stays closed when the column that holds its button is folded and opened again.
  await dialog.locator('.modal__footer').getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Скрыть колонку «Задача и решение»' }).click();
  await expect(page.locator('.column--right')).toBeHidden();
  await page.getByRole('button', { name: '‹ Задача' }).click();
  await expect(page.locator('.column--right')).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('an open dialog does not depend on the task column being on screen', async ({ page }) => {
  await openTask(page, PYRAMID);
  await variantsButton(page).click();
  const dialog = dialogOf(page);
  await expect(dialog).toBeVisible();
  // The column folds while the dialog is open (a narrow window does it): the dialog stays usable.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('.column--right')).not.toBeInViewport();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.modal__footer').getByRole('button', { name: 'Закрыть', exact: true })).toBeEnabled();
});
