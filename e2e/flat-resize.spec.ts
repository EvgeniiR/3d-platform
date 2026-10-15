import { expect, test } from './fixtures';
import { nextFrames, openObjectCatalog, waitForScene } from './helpers';

/**
 * Resizing the window refits a flat drawing, and the refit raises the label font when the
 * drawing gets small on the screen. The two feed each other, so the sweep goes through the
 * window sizes where readable labels no longer fit around the figure: the drawing must settle
 * there instead of refitting itself until React gives up on the panel.
 */
test('the projection survives a sweep of window sizes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();

  for (const width of [1440, 1100, 900, 700, 520, 390]) {
    for (const height of [900, 600, 420, 320, 240]) {
      await page.setViewportSize({ width, height });
      await nextFrames(page, 3);
      expect(await page.locator('.crash').count(), `${width}×${height}`).toBe(0);
    }
  }
  expect(errors.filter((text) => /Maximum update depth/.test(text))).toEqual([]);

  // Back in a roomy window the figure fills its canvas again, not a dot among large labels.
  await page.setViewportSize({ width: 1440, height: 900 });
  await nextFrames(page, 3);
  const stage = (await page.getByTestId('projection').boundingBox())!;
  const edges = await Promise.all((await page.getByTestId('projection-edge').all()).map(async (edge) => (await edge.boundingBox())!));
  const width = Math.max(...edges.map((e) => e.x + e.width)) - Math.min(...edges.map((e) => e.x));
  const height = Math.max(...edges.map((e) => e.y + e.height)) - Math.min(...edges.map((e) => e.y));
  expect(Math.max(width / stage.width, height / stage.height)).toBeGreaterThan(0.3);
});
