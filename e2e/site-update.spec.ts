import { test, expect } from './fixtures';
import { useCoarsePointer, waitForScene } from './helpers';

test('the current build stays quiet; updates can be postponed and a newer deploy is announced', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const manifest = await page.request.get('/version.json');
  expect(manifest.ok()).toBe(true);
  expect((await manifest.json()).buildId).toMatch(/^[a-f0-9-]+$/);
  const notice = page.getByRole('complementary', { name: 'Обновление площадки' });
  await expect(notice).toHaveCount(0);
  let buildId = 'next-build';
  await page.route('**/version.json', (route) => route.fulfill({ json: { buildId } }));
  const check = async () => {
    const response = page.waitForResponse('**/version.json');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await response;
  };
  await check();
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Позже', exact: true }).click();
  await check();
  await expect(notice).toHaveCount(0);
  buildId = 'another-build';
  await check();
  await expect(notice).toBeVisible();
});

test('reload waits for the current draft and preserves the prepared board', async ({ page }) => {
  await page.route('**/version.json', (route) => route.fulfill({ json: { buildId: 'next-build' } }));
  await page.goto('/');
  await waitForScene(page);
  const reload = page.getByRole('button', { name: 'Перезагрузить страницу', exact: true });
  await expect(reload).toBeEnabled();
  await page.clock.install();
  // The pause time comes from the page's own clock: the test's `new Date()` is already in the
  // page's past when a loaded machine took long to get here, and the clock refuses to rewind.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.getByLabel('Название задачи', { exact: true }).fill('Урок перед обновлением');
  await expect(reload).toBeDisabled();
  await page.clock.resume();
  await expect(reload).toBeEnabled();
  await page.unroute('**/version.json');
  await reload.click();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Урок перед обновлением');
  await expect(page.locator('.site-update')).toHaveCount(0);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

test('an unavailable manifest does not interrupt lesson preparation', async ({ page }) => {
  await page.route('**/version.json', (route) => route.fulfill({ status: 503, body: 'Temporarily unavailable' }));
  await page.goto('/');
  await waitForScene(page);
  await expect(page.locator('.site-update')).toHaveCount(0);
  await page.getByLabel('Название задачи', { exact: true }).fill('Работа без обновления');
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
});

test('storage failure blocks reload and explains how to preserve the task', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: {
        open() {
          throw new DOMException('blocked', 'InvalidStateError');
        },
      },
    });
  });
  await page.route('**/version.json', (route) => route.fulfill({ json: { buildId: 'next-build' } }));
  await page.goto('/');
  await waitForScene(page);
  const notice = page.getByRole('complementary', { name: 'Обновление площадки' });
  await expect(notice).toContainText('Сначала экспортируйте задачу');
  await expect(notice.getByRole('button', { name: 'Перезагрузить страницу' })).toBeDisabled();
  await notice.getByRole('button', { name: 'Позже', exact: true }).click();
  await expect(notice).toHaveCount(0);
});

test.describe('update notice on the classroom board', () => {
  test.use({ hasTouch: true });
  test('touch controls fit across workspace widths without covering the drawing', async ({ page }) => {
    await useCoarsePointer(page);
    await page.route('**/version.json', (route) => route.fulfill({ json: { buildId: 'next-build' } }));
    await page.goto('/');
    await waitForScene(page);
    const notice = page.getByRole('complementary', { name: 'Обновление площадки' });
    for (const width of [640, 768, 1000, 1280, 1920]) {
      await page.setViewportSize({ width, height: 1080 });
      await expect(notice).toBeVisible();
      for (const button of await notice.getByRole('button').all()) {
        const bounds = await button.boundingBox();
        expect(bounds!.height).toBeGreaterThanOrEqual(48);
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      }
      await expect
        .poll(async () => {
          const banner = await notice.boundingBox();
          const workspace = await page.locator('main.workspace').boundingBox();
          return workspace!.y - banner!.y - banner!.height;
        })
        .toBeGreaterThanOrEqual(0);
    }
    await notice.getByRole('button', { name: 'Позже', exact: true }).tap();
    await expect(notice).toHaveCount(0);
  });
});
