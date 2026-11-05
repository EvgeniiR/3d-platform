import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { findLibraryTask } from '../src/tasks/library';
import {
  nextFrames,
  openDocumentState,
  openWalkthrough,
  showAllSteps,
  waitForSavedDraft,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';

test('a compact prism step owns the same drawing on direct navigation, return and reload', async ({ page }, testInfo) => {
  test.setTimeout(Math.max(testInfo.timeout, 180_000));
  const task = findLibraryTask('supplement1-hexprism-a1b1d')!;
  const state = reducer(reducer(createInitialState(), { type: 'load-library-task', task }), {
    type: 'set-solution-method',
    method: 'synthetic',
  });
  await page.goto('/');
  await waitForScene(page);
  await openDocumentState(page, state);
  // A proof the page takes long over: its saved steps still return to it after a reload.
  await openWalkthrough(page, { timeout: 90_000 });
  await showAllSteps(page);
  const rows = page.locator('.walkthrough .steps > li > button.step');
  expect(await rows.count()).toBeLessThanOrEqual(9);
  const height = rows.filter({ has: page.locator('.step__title', { hasText: 'двугранный угол при ребре DE' }) });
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
  await waitForSavedDraft(page, '"surface":"walkthrough"');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  // The walkthrough returns with every step shown, as it was left.
  await expect(walkthroughCard(page)).toBeVisible({ timeout: 90_000 });
  await expect(rows).not.toHaveCount(0);
  await height.click();
  await expect(workspace).toHaveAttribute('data-solution-cues', ownCues!);
  await nextFrames(page);
  await page.screenshot({ path: testInfo.outputPath('prism-height-reloaded.png') });
});
