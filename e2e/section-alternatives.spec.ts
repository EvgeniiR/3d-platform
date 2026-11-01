import {
  chooseWalkthroughAction,
  chooseMethod,
  focusStep,
  nextFrames,
  openDocumentState,
  openWalkthrough,
  showAllSteps,
  showAnswer,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';
import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { sceneFromTemplate } from '../src/model/sceneTemplate';

test.use({ viewport: { width: 1920, height: 1080 } });
const texSelector = 'annotation[encoding="application/x-tex"]';

test('a hexagonal-prism section presents the compared school proof with readable constructions and projection', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 180_000));
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const built = sceneFromTemplate('prism', { n: '6', a: '2', h: '3' });
  if (!built.ok) throw Error(built.error);
  let state = {
    ...createInitialState(),
    scene: { ...built.scene, title: 'Hexagonal section A1 B1 D' },
    templateId: 'prism',
    templateParams: built.scene.template!.params,
  };
  state = reducer(state, { type: 'set-task-kind', kind: 'section' });
  state = { ...state, slots: { ...state.slots, plane: ['A1', 'B1', 'D'] } };
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openDocumentState(page, state);
  await chooseMethod(page, 'synthetic');
  await openWalkthrough(page, { tap: test.info().project.name === 'board' });
  await showAllSteps(page);
  const card = walkthroughCard(page),
    count = await card.locator('.steps > li').count();
  expect(count).toBeGreaterThan(0);
  let projection = false;
  for (let index = 1; index <= count; index++) {
    await focusStep(page, index);
    const active = card.getByTestId('walkthrough-step');
    await expect(active.locator('.katex-error')).toHaveCount(0);
    await expect(active.locator('.step__note')).not.toHaveText('');
    const overflow = await active
      .locator('.katex-display')
      .evaluateAll((elements) => elements.filter((element) => element.scrollWidth > element.clientWidth + 2).length);
    expect(overflow).toBe(0);
    if ((await active.textContent())?.includes('ортогональн')) projection = true;
  }
  expect(projection).toBe(true);
  await showAnswer(page);
  await expect(card.locator('.answer__value')).toBeVisible();
  const answer = await card.locator(`.answer__value ${texSelector}`).textContent();
  expect(answer).toContain('3\\sqrt{21}');
  await nextFrames(page);
  await page.screenshot({ path: test.info().outputPath('hexagonal-section-projection.png'), fullPage: true });
  await chooseWalkthroughAction(page, 'Вернуться к задаче', { exact: true });
  await waitForStoredWork(page);
  await page.reload();
  await page.waitForSelector('.viewport canvas');
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Hexagonal section A1 B1 D');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  expect(errors).toEqual([]);
});
