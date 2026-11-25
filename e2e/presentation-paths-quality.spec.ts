import { expect, test } from './fixtures';
import { dragDiagramHandle, expectDiagramCaptionsToFit, press } from './presentationHelpers';

test('paths can predict a strip crossing, inspect the complete audit and select each exact height tie', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 75_000));
  const board = test.info().project.name === 'board';
  await page.setViewportSize(board ? { width: 1280, height: 960 } : { width: 1920, height: 1080 });
  await page.goto('/?lang=en&low=0#presentation=paths');
  await expect(page).toHaveTitle('How can the spider find the shortest path along the room’s surface?');
  const root = page.locator('.present');
  const state = root.locator('.present__title');
  const labels = root.locator('.present__diagram-annotations');
  const next = root.locator('button.present__button--next');
  const part = root.getByRole('button', { name: 'Comparing all the paths' });
  const row = (name: string) => root.locator(`[data-row="${name}"] .present__diagram-reading`);
  const caption = (text: string) => labels.getByText(text, { exact: true });
  const step = async (id: string, stop: 'hold' | 'rest' = 'rest') => {
    await press(next);
    await expect(state).toHaveAttribute('data-step', id);
    if (stop === 'hold') {
      await expect(state).toHaveAttribute('data-holding', 'true');
      await expect(next).toHaveText('Check');
    } else await expect(state).toHaveAttribute('data-rest', 'true');
    await expectDiagramCaptionsToFit(page);
  };

  await press(part);
  await expect(state).toHaveAttribute('data-step', 'simple-chains');
  await expect(root.locator('.present__answer')).toBeEmpty();
  await step('simple-chains');
  await step('vertex-rule');
  await step('turning', 'hold');
  await step('turning');
  await step('bad-net', 'hold');
  await step('bad-net');
  await step('compare', 'hold');
  await expect(caption('1600')).toHaveCount(0);
  await step('compare');
  await expect(caption('1600')).toHaveCount(2);
  await expect(row('winner')).toHaveText('40');
  await expect(caption('Cells show squared path lengths')).toBeVisible();
  const previousSize = page.viewportSize()!;
  for (const width of [1024, 1280, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(root.locator('.present__exit')).toBeInViewport({ ratio: 1 });
    await expectDiagramCaptionsToFit(page);
  }
  await page.setViewportSize(previousSize);

  await press(root.getByRole('button', { name: 'Check all 28 strips' }));
  await expect(state).toHaveAttribute('data-holding', 'true');
  const choices = root.getByRole('group', { name: 'Faces and direction' });
  const reject = choices.getByRole('button', { name: '6 ↻', exact: true });
  const accept = choices.getByRole('button', { name: '5 ↻', exact: true });
  const target = (await reject.boundingBox())!;
  expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(40);
  await press(reject);
  await expect(reject).toHaveAttribute('aria-pressed', 'true');
  await expect(row('status')).toBeHidden();
  await expect(caption('1600')).toHaveCount(0);
  await press(next);
  await expect(next).toBeHidden();
  await expect(reject).toHaveAttribute('aria-pressed', 'true');
  await expect(row('status')).toHaveText('Leaves the strip');
  await expect(row('square')).toHaveText('2330');
  await expect(caption('C₁')).toHaveCount(0);
  await expect(caption('X')).toHaveCount(2);
  const instruction = root.locator('.present__diagram-instruction');
  await expect(instruction).toContainText('Find X on the room and the net.');
  await press(accept);
  await expect(row('status')).toHaveText('Crosses the folds in order');
  await expect(row('square')).toHaveText('1600');
  await expect(caption('C₁')).toHaveCount(2);
  await expect(caption('C₄')).toHaveCount(2);
  await expect(caption('X')).toHaveCount(0);
  await expect(instruction).toHaveText('Match A, B and the numbered crossings in the room and on the net.');
  for (const [endpoint, crossing] of [
    ['A', 'C₁'],
    ['B', 'C₄'],
  ]) {
    await expect(caption(endpoint)).toHaveCount(2);
    for (const i of [0, 1]) {
      const endBox = (await caption(endpoint).nth(i).boundingBox())!;
      const seamBox = (await caption(crossing).nth(i).boundingBox())!;
      const dx = Math.max(0, endBox.x - seamBox.x - seamBox.width, seamBox.x - endBox.x - endBox.width);
      const dy = Math.max(0, endBox.y - seamBox.y - seamBox.height, seamBox.y - endBox.y - endBox.height);
      expect(Math.hypot(dx, dy)).toBeGreaterThan(8);
    }
  }
  await press(root.getByRole('group', { name: 'First face' }).getByRole('button', { name: 'right wall', exact: true }));
  await expect(caption('1864')).toBeVisible();
  await expect(caption('1600')).toHaveCount(0);

  await press(root.getByRole('button', { name: 'Return', exact: true }));
  await expect(row('winner')).toHaveText('40');
  await expect(caption('1600')).toHaveCount(2);
  await expect(reject).toBeHidden();
  await expect(next).toBeHidden();
  await press(root.getByRole('button', { name: 'If the fly moves up', exact: true }));
  await step('move-fly', 'hold');
  await expect(root.locator('[data-row="winner"]')).toBeHidden();
  await step('move-fly');
  await dragDiagramHandle(page, root.locator('.present__diagram-handle'), 0, -38);
  await expect(row('height')).not.toHaveText('1');
  const heights = root.getByRole('group', { name: 'Height h' });
  for (const [selector, winner] of [
    ['height-1', '4 and 5 faces'],
    ['height-2', '3 and 4 faces'],
  ]) {
    const button = heights.locator(`[data-choice="${selector}"]`);
    await press(button);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(row('winner')).toHaveText(winner);
    await expect(caption('B')).toHaveCount(2);
  }
  await step('height-bounds', 'hold');
  const family = root.getByRole('group', { name: 'Face count' });
  await expect(family).toBeHidden();
  await expect(caption('30')).toBeVisible();
  await expect(root.locator('.present__answer')).toContainText('h = 1');
  await step('height-bounds');
  await expect(root.locator('.present__answer')).toContainText('37² + 17² = 1658');
  await expect(caption('AB² − L²')).toBeVisible();
  await expect(family.locator('[data-choice="family-1"]')).toHaveAttribute('aria-pressed', 'true');
  await press(family.locator('[data-choice="family-3"]'));
  await expect(root.locator('.present__answer')).toContainText('37² + 31²');
});
