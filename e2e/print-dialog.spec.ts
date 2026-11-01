import { openWorkPanel } from './helpers';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { nextFrames, openTaskbookTask, waitForScene } from './helpers';

/**
 * «Варианты задачи» is drawn above the columns: a print (the page laid out at the paper's width) and the
 * navigation between work-panel tabs must neither close it nor bring it back unasked.
 */

const PYRAMID = 'Правильная четырёхугольная пирамида: объём';

const variantsButton = (page: Page) => page.getByRole('button', { name: 'Варианты задачи', exact: true });
const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Варианты задачи', exact: true });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 1000 });
  await page.goto('/');
  await waitForScene(page);
});

test('a print leaves the dialog open, and a closed dialog does not come back with the task column', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  await openWorkPanel(page, 'problem');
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

  // Closed, it stays closed when its owning Problem tab is left and reopened.
  await dialog.locator('.modal__footer').getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await openWorkPanel(page, 'construction');
  await expect(page.locator('.column--right')).toBeHidden();
  await openWorkPanel(page, 'problem');
  await expect(page.locator('.column--right')).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('an open dialog does not depend on the task column being on screen', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  await openWorkPanel(page, 'problem');
  await variantsButton(page).click();
  const dialog = dialogOf(page);
  await expect(dialog).toBeVisible();
  // The panel stacks below the drawing at a narrow width; the dialog stays usable.
  await page.setViewportSize({ width: 800, height: 800 });
  await expect(page.locator('.workspace')).toHaveClass(/workspace--work-stacked/);
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Задача', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.modal__footer').getByRole('button', { name: 'Закрыть', exact: true })).toBeEnabled();
});
