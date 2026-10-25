import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { findLibraryTask } from '../src/tasks/library';
import { nextFrames, openDocumentState, openWalkthrough, showAllSteps, waitForScene, waitForStoredWork, walkthroughCard } from './helpers';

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
  await openWalkthrough(page);
  await showAllSteps(page);
  const rows = page.locator('.walkthrough .steps > li > button.step');
  expect(await rows.count()).toBeLessThanOrEqual(8);
  // The checked winner for this section projects its contour onto the base; the step that measures the
  // angle to the base carries the drawing of its own (the trapezoid strip's «Полная высота сечения» is
  // the alternative proof, not the one shown).
  const height = rows.filter({ has: page.locator('.step__title', { hasText: 'Угол между сечением и основанием' }) });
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
  // The walkthrough returns with every step shown, as it was left.
  await expect(walkthroughCard(page)).toBeVisible();
  await expect(rows).not.toHaveCount(0);
  await height.click();
  await expect(workspace).toHaveAttribute('data-solution-cues', ownCues!);
  await nextFrames(page);
  await page.screenshot({ path: testInfo.outputPath('prism-height-reloaded.png') });
});
