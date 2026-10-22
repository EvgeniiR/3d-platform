import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { findLibraryTask, loadLibraryTask } from '../src/tasks/library';
import { chooseMethod, focusStep, openDocumentState, openWalkthrough, showAllSteps, waitForScene, walkthroughCard } from './helpers';

for (const id of [
  'school-box-diagonal-section',
  'supplement1-tetrahedron-mnk',
  'cube-section-hexagon',
  'school-pyramid4-trapezoid-section',
  'school-prism6-short-diagonal-section',
]) {
  test(`delivers a complete school section for ${id}`, async ({ page }, info) => {
    test.setTimeout(Math.max(info.timeout, 180_000));
    if (info.project.name === 'board') await page.setViewportSize({ width: 3840, height: 2160 });
    const source = loadLibraryTask(findLibraryTask(id)!);
    if (!source.ok) throw Error(source.error);
    let state: ReturnType<typeof createInitialState> = {
      ...createInitialState(),
      scene: source.loaded.scene,
      templateId: source.loaded.scene.template!.id,
      templateParams: source.loaded.scene.template!.params,
    };
    state = reducer(state, { type: 'set-task-kind', kind: 'section' });
    state = { ...state, slots: { ...state.slots, ...source.loaded.slots } };
    await page.goto('/?lang=ru');
    await waitForScene(page);
    await openDocumentState(page, state);
    await chooseMethod(page, 'synthetic');
    const started = Date.now();
    // This observes opening after method choice, which may already prepare the proof.
    // It cannot be compared with a cold-worker or uncached-solve threshold.
    await openWalkthrough(page, { tap: info.project.name === 'board', timeout: info.timeout });
    const deliveryMs = Date.now() - started;
    await info.attach('walkthrough-opening-observation', {
      body: JSON.stringify({
        id,
        deliveryMs,
        viewport: page.viewportSize(),
        scope: 'Walkthrough click after method choice; the proof may already be prepared. Not cold or uncached solve latency.',
      }),
      contentType: 'application/json',
    });
    await showAllSteps(page);
    const card = walkthroughCard(page);
    const count = await card.locator('.steps > li').count();
    expect(count).toBeGreaterThan(0);
    for (let index = 1; index <= count; index++) {
      await focusStep(page, index);
      const step = card.getByTestId('walkthrough-step');
      await expect(step.locator('.katex-error')).toHaveCount(0);
      const overflow = await step
        .locator('.katex-display')
        .evaluateAll((nodes) => nodes.some((node) => node.scrollWidth > node.clientWidth + 1));
      expect(overflow).toBe(false);
    }
    await info.attach('final-stage', { body: await page.screenshot(), contentType: 'image/png' });
  });
}
