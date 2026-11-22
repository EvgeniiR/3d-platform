import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { findLibraryTask, loadLibraryTask } from '../src/tasks/library';
import {
  chooseMethod,
  focusStep,
  openDocumentState,
  openTaskbookTask,
  openWalkthrough,
  showAllSteps,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';

for (const id of [
  'school-box-diagonal-section',
  'supplement1-tetrahedron-mnk',
  'supplement1-pyramid-mn-parallel-sa',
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
    if (id === 'supplement1-pyramid-mn-parallel-sa') {
      expect(count).toBeLessThanOrEqual(4);
      await expect(card.getByTestId('walkthrough-step')).toContainText('Гомотетия с центром C');
      await expect(card.getByTestId('walkthrough-step')).toContainText('квадрат этого отношения');
    }
    await info.attach('final-stage', { body: await page.screenshot(), contentType: 'image/png' });
  });
}

for (const board of [false, true]) {
  test.describe(`the parallel section on the ${board ? 'whiteboard' : 'desktop'}`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: board, deviceScaleFactor: board ? 2 : 1 });
    test('presents the three cut-off triangles from the taskbook and restores the proof', async ({ page }, info) => {
      test.skip(board !== (info.project.name === 'board'));
      test.setTimeout(Math.max(info.timeout, 150_000));
      const title = 'Куб: площадь сечения через K параллельно плоскости A₁BC₁';
      await page.goto('/?lang=ru');
      await waitForScene(page);
      await openTaskbookTask(page, title, { exact: true });
      const card = await openWalkthrough(page, { tap: board, timeout: 90_000 });
      const press = async (button: ReturnType<typeof card.getByRole>) => (board ? button.tap() : button.click());
      await press(card.getByRole('button', { name: 'Показать все шаги', exact: true }));
      const rows = card.locator('.steps > li');
      await expect(rows).toHaveCount(4);
      const step = card.getByTestId('walkthrough-step');
      for (const [index, reason] of ['A₁K/A₁A = 2/3', 'теореме Фалеса', 'равносторонний', 'квадрат каждого коэффициента'].entries()) {
        await press(rows.nth(index).locator('button.step'));
        await expect(step.locator('.step__note')).toContainText(reason);
        await expect(step.locator('.katex-error')).toHaveCount(0);
        expect(
          await step.locator('.katex-display').evaluateAll((nodes) => nodes.some((node) => node.scrollWidth > node.clientWidth + 1)),
        ).toBe(false);
      }
      await step.locator('.step__note').scrollIntoViewIfNeeded();
      await expect(step.locator('.step__note')).toBeInViewport({ ratio: 0.95 });
      await info.attach('decomposition-with-explanation', { body: await page.screenshot(), contentType: 'image/png' });
      await press(card.getByRole('button', { name: 'Показать ответ', exact: true }));
      const answer = card.locator('.answer__value annotation[encoding="application/x-tex"]');
      await expect(answer).toContainText('26\\sqrt{3}');
      await info.attach('area-by-similarity', { body: await page.screenshot(), contentType: 'image/png' });
      await waitForStoredWork(page);
      await page.reload();
      await waitForScene(page, true, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1', 'K']);
      await expect(card).toBeVisible();
      await expect(rows).toHaveCount(4);
      await expect(answer).toContainText('26\\sqrt{3}');
      await expect(step.locator('.step__note')).toContainText('квадрат каждого коэффициента');
    });
  });
}
