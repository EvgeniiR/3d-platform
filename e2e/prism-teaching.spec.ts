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

const cases = [
  {
    method: 'synthetic',
    title: /^угол A₁EA$/i,
    screenshot: 'prism-height',
    maxSteps: 10,
    labels: [/^(A₁E|EA₁)$/],
  },
  {
    method: 'traces',
    title: /след на полувысоте/i,
    screenshot: 'prism-midlevel',
    maxSteps: 8,
    labels: [/^(A₁E|EA₁)$/, /^(CF|FC)$/, /^(P₁P₂|P₂P₁)$/],
  },
] as const;

for (const { method, title, screenshot, maxSteps, labels } of cases) {
  test(`the prism ${method} step owns its drawing on direct navigation, return and reload`, async ({ page }, testInfo) => {
    test.setTimeout(Math.max(testInfo.timeout, 180_000));
    const task = findLibraryTask('supplement1-hexprism-a1b1d')!;
    const state = reducer(reducer(createInitialState(), { type: 'load-library-task', task }), {
      type: 'set-solution-method',
      method,
    });
    await page.goto('/');
    await waitForScene(page);
    await openDocumentState(page, state);
    await openWalkthrough(page, { timeout: 90_000 });
    await showAllSteps(page);
    const rows = page.locator('.walkthrough .steps > li > button.step');
    expect(await rows.count()).toBeLessThanOrEqual(maxSteps);
    const target = rows.filter({ has: page.locator('.step__title', { hasText: title }) });
    const expectWitnesses = async () => {
      await expect(target).toHaveAttribute('aria-current', 'step');
      for (const label of labels) {
        const cue = page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: label });
        await expect(cue).toHaveCount(1);
        await expect(cue).toBeVisible();
      }
      await expect(walkthroughCard(page).getByTestId('walkthrough-step').locator('.katex-error')).toHaveCount(0);
    };

    await target.click();
    await nextFrames(page);
    await expectWitnesses();
    const workspace = page.locator('.workspace');
    const ownCues = await workspace.getAttribute('data-solution-cues');
    expect(Number(ownCues)).toBeGreaterThan(0);
    await page.screenshot({ path: testInfo.outputPath(`${screenshot}-direct.png`) });

    await rows.last().click();
    await target.click();
    await expect(workspace).toHaveAttribute('data-solution-cues', ownCues!);
    await waitForSavedDraft(page, '"surface":"walkthrough"');
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    await expect(walkthroughCard(page)).toBeVisible({ timeout: 90_000 });
    if (method === 'synthetic') await target.click();
    await expect(target).toHaveAttribute('aria-current', 'step');
    await expect(workspace).toHaveAttribute('data-solution-cues', ownCues!);
    await nextFrames(page);
    await expectWitnesses();
    await page.screenshot({ path: testInfo.outputPath(`${screenshot}-reloaded.png`) });
  });
}
