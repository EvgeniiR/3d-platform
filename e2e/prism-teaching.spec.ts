import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { findLibraryTask } from '../src/tasks/library';
import { nextFrames, openDocumentState, openWalkthrough, showAllSteps, waitForScene, waitForStoredWork } from './helpers';

test('the compact prism height owns the same drawing on direct navigation, return and reload', async ({ page }, testInfo) => {
  test.setTimeout(Math.max(testInfo.timeout, 180_000));
  const task = findLibraryTask('supplement1-hexprism-a1b1d')!;
  const state = reducer(reducer(createInitialState(), { type: 'load-library-task', task }), {
    type: 'set-solution-method',
    method: 'synthetic',
  });
  await page.goto('/');
  await waitForScene(page);
  await openDocumentState(page, state);
  await openWalkthrough(page);
  await showAllSteps(page);
  const rows = page.locator('.walkthrough .steps > li > button.step');
  expect(await rows.count()).toBeLessThanOrEqual(8);
  const height = rows.filter({ has: page.locator('.step__title', { hasText: 'Полная высота сечения' }) });
  await height.click();
  await nextFrames(page);
  const workspace = page.locator('.workspace');
  const ownCues = await workspace.getAttribute('data-solution-cues');
  expect(Number(ownCues)).toBeGreaterThan(0);
  await expect(page.locator('.katex-error')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('prism-height-direct.png') });
  await rows.last().click();
  await height.click();
  await expect(workspace).toHaveAttribute('data-solution-cues', ownCues!);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openWalkthrough(page);
  await showAllSteps(page);
  await height.click();
  await expect(workspace).toHaveAttribute('data-solution-cues', ownCues!);
  await nextFrames(page);
  await page.screenshot({ path: testInfo.outputPath('prism-height-reloaded.png') });
});
