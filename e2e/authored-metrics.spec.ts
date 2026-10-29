import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { templateScene } from '../src/test/scenes';
import {
  chooseMethod,
  openDocumentState,
  openWalkthrough,
  showAllSteps,
  showAnswer,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';

test.use({ viewport: { width: 1920, height: 1080 } });

test('selected authored metric ancestry publishes and reloads its checked length @authored-metrics', async ({ page }, testInfo) => {
  const scene = templateScene('box', { a: '6', b: '5', c: '7' });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '2/3' } },
    { id: 'R', name: 'R', role: 'aux', def: { kind: 'on-line', a: 'P', b: 'Q', t: '1/4' } },
    { id: 'S', name: 'S', role: 'aux', def: { kind: 'midpoint', a: 'R', b: 'A' } },
  );
  let state: ReturnType<typeof createInitialState> = {
    ...createInitialState(),
    scene,
    templateId: 'box',
    templateParams: { a: '6', b: '5', c: '7' },
  };
  state = reducer(state, { type: 'set-task-kind', kind: 'segment-length' });
  state = { ...state, slots: { segment: ['A', 'S'] }, solutionMethod: 'synthetic' };
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openDocumentState(page, state, 'ru');
  await chooseMethod(page, 'synthetic');
  await openWalkthrough(page);
  await showAllSteps(page);
  await showAnswer(page);
  const card = walkthroughCard(page);
  await expect(card.locator('.answer__value annotation')).toContainText(/\\d?frac\{5\}\{4\}/);
  await expect(card.locator('.katex-error')).toHaveCount(0);
  const titles = await card.locator('.step__title').allTextContents();
  expect(titles.length).toBeGreaterThan(0);
  expect(new Set(titles).size).toBe(titles.length);
  await page.screenshot({ path: testInfo.outputPath('authored-length.png') });
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(
    page,
    true,
    scene.points.map(({ name }) => name),
  );
  await expect(walkthroughCard(page)).toBeVisible();
  await expect(walkthroughCard(page).locator('.answer__value annotation')).toContainText(/\\d?frac\{5\}\{4\}/);
  await expect(walkthroughCard(page).locator('.step__title')).toHaveText(titles);
  await expect(walkthroughCard(page).locator('.katex-error')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('authored-length-reloaded.png') });
});
