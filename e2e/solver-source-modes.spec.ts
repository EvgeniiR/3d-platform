import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { sceneFromTemplate } from '../src/model/sceneTemplate';
import type { ScenePoint } from '../src/model/types';
import type { TaskKind } from '../src/solve/types';
import {
  chooseMethod,
  focusStep,
  nextFrames,
  openDocumentState,
  openWalkthrough,
  showAllSteps,
  showAnswer,
  waitForScene,
  walkthroughCard,
} from './helpers';

const texSelector = 'annotation[encoding="application/x-tex"]';
test.use({ viewport: { width: 1920, height: 1080 } });

function sourceLesson(
  title: string,
  params: Record<string, string>,
  kind: TaskKind,
  slots: Record<string, string[]>,
  points: ScenePoint[] = [],
) {
  const built = sceneFromTemplate('box', params);
  if (!built.ok) throw Error(built.error);
  const scene = { ...built.scene, title, points: [...built.scene.points, ...points] };
  let state = { ...createInitialState(), scene, templateId: 'box', templateParams: scene.template!.params };
  state = reducer(state, { type: 'set-task-kind', kind });
  return { ...state, slots: { ...state.slots, ...slots } };
}

/** Both cases enter through the ordinary lesson-file control; the proof uses only visible controls. */
async function openSourceProof(page: Page, state: ReturnType<typeof sourceLesson>) {
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openDocumentState(page, state);
  await chooseMethod(page, 'synthetic');
  const card = await openWalkthrough(page, { tap: test.info().project.name === 'board' });
  await expect(card.locator('.answer__hidden')).toBeVisible();
  await expect(card.locator('.answer__value')).toHaveCount(0);
  await showAllSteps(page);
  return card;
}

async function visibleProof(page: Page, inspect: (formulas: string[], index: number) => Promise<void>) {
  const card = walkthroughCard(page);
  const count = await card.locator('.steps > li').count();
  expect(count).toBeGreaterThan(0);
  for (let index = 1; index <= count; index++) {
    await focusStep(page, index);
    const active = card.getByTestId('walkthrough-step');
    await expect(active.locator('.step__note')).not.toHaveText('');
    await expect(active.locator('.katex-error')).toHaveCount(0);
    const overflow = await active
      .locator('.katex-display')
      .evaluateAll((elements) => elements.filter((element) => element.scrollWidth > element.clientWidth + 2).length);
    expect(overflow).toBe(0);
    await inspect(await active.locator(texSelector).allTextContents(), index);
  }
  await expect(card.locator('.answer__value')).toHaveCount(0);
  return count;
}

test('a stated box space diagonal derives the remaining edge before it is used in the distance proof', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 120_000));
  const state = sourceLesson(
    'Box derived from its space diagonal',
    { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' },
    'distance-point-plane',
    { point: ['B'], plane: ['A', 'D', 'C1'] },
  );
  const card = await openSourceProof(page, state);
  let stated = -1,
    derived = -1,
    distance = -1,
    row = 0;
  const count = await visibleProof(page, async (formulas) => {
    for (const line of formulas) {
      if (/AC_\{1\}=13/.test(line) && stated < 0) stated = row;
      if (/AA_\{1\}=12/.test(line) && derived < 0) derived = row;
      // The volume argument names the requested height d and its already proved tetrahedron/base.
      if (line.startsWith('d=\\dfrac{3V_{BADC_{1}}}') && line.includes('}{S_{ADC_{1}}}') && distance < 0) distance = row;
      row++;
    }
  });
  expect(stated).toBeGreaterThanOrEqual(0);
  expect(derived).toBeGreaterThan(stated);
  expect(distance).toBeGreaterThan(derived);
  expect(count).toBeLessThanOrEqual(9);
  await showAnswer(page);
  const answer = (await card.locator(`.answer__value ${texSelector}`).textContent())!.replace(/\s/g, '');
  expect(answer).toContain('\\dfrac{12\\sqrt{17}}{17}');
  await page.screenshot({ path: test.info().outputPath('inverse-box-distance.png'), fullPage: true });
});

test('staggered edge divisions show the source and projected polygons in their plane-angle proof', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 120_000));
  const points: ScenePoint[] = [
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/4' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'B1', t: '1/2' } },
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'D', b: 'D1', t: '3/4' } },
  ];
  const state = sourceLesson(
    'Staggered divisions and plane projection',
    { a: '3', b: '4', c: '12' },
    'angle-planes',
    { plane1: ['M', 'N', 'P'], plane2: ['A', 'B', 'D'] },
    points,
  );
  const card = await openSourceProof(page, state);
  let projectedAreas = false;
  const count = await visibleProof(page, async (formulas) => {
    if (!formulas.some((line) => /S_\{ABD\}.*S_\{MNP\}/.test(line))) return;
    projectedAreas = true;
    await nextFrames(page);
    // Plane carriers also have these names; a/b identify the source and projected polygons.
    const sourcePolygon = page.locator('.scene-label--cue-a').filter({ hasText: /^MNP$/ });
    const projectedPolygon = page.locator('.scene-label--cue-b').filter({ hasText: /^ABD$/ });
    await expect(sourcePolygon).toHaveCount(1);
    await expect(projectedPolygon).toHaveCount(1);
    await expect(sourcePolygon).toBeVisible();
    await expect(projectedPolygon).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('staggered-projection-polygons.png'), fullPage: true });
  });
  expect(projectedAreas).toBe(true);
  expect(count).toBeLessThanOrEqual(9);
  await showAnswer(page);
  const answer = (await card.locator(`.answer__value ${texSelector}`).textContent())!.replace(/\s/g, '');
  expect(answer).toContain('\\operatorname{arccos}\\left(\\dfrac{2\\sqrt{17}}{17}\\right)');
  await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
});
