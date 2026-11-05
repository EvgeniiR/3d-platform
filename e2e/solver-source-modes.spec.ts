import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { loadLibraryTask } from '../src/tasks/library';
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
  let derived = -1,
    distance = -1,
    row = 0;
  const count = await visibleProof(page, async (formulas) => {
    for (const line of formulas) {
      // The stated diagonal enters as its square 169 and gives the vertical edges AA1 = BB1 = 12; only later is the distance
      // (through the foot H of the perpendicular from B) written.
      if (/AC_\{1\}\\right\)\^2-.*169-9-16=144.*AA_\{1\}=BB_\{1\}=12/.test(line) && derived < 0) derived = row;
      if (/\(BH\\right\)\^2|d\(B,ADC_\{1\}\)/.test(line) && distance < 0) distance = row;
      row++;
    }
  });
  expect(derived).toBeGreaterThanOrEqual(0);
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
    // a/b identify the source triangle and its projection; each stands for its plane in this step.
    const sourcePolygon = page.locator('.scene-label--cue-a').filter({ hasText: /^MNP$/ });
    const projectedPolygon = page.locator('.scene-label--cue-b').filter({ hasText: /^ABD$/ });
    await expect(sourcePolygon).toHaveCount(1);
    await expect(projectedPolygon).toHaveCount(1);
    await expect(sourcePolygon).toBeVisible();
    await expect(projectedPolygon).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('staggered-projection-polygons.png'), fullPage: true });
  });
  expect(projectedAreas).toBe(true);
  // Three oblique sides of the source triangle take their own lengths, none of them an edge of the box.
  expect(count).toBeLessThanOrEqual(11);
  await showAnswer(page);
  const answer = (await card.locator(`.answer__value ${texSelector}`).textContent())!.replace(/\s/g, '');
  expect(answer).toContain('\\operatorname{arctg}\\left(\\dfrac{\\sqrt{13}}{2}\\right)');
  await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
});

test('two authored points recover the plane carrier before the line-plane angle is read', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 120_000));
  const state = sourceLesson(
    'Plane through two points of one diagonal',
    { a: '4', b: '4', c: '3' },
    'angle-line-plane',
    { line: ['A', 'A1'], plane: ['T', 'U', 'C1'] },
    [
      { id: 'T', name: 'T', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'D', t: '1/4' } },
      { id: 'U', name: 'U', role: 'aux', def: { kind: 'on-line', a: 'D', b: 'B', t: '1/4' } },
    ],
  );
  const card = await openSourceProof(page, state);
  let carrier = -1,
    conclusion = -1;
  await visibleProof(page, async (formulas, index) => {
    // The authored points fix the carrier: the vertex B is placed on the line TU by its directed share.
    if (formulas.some((line) => /\\overline\{TB\}\}\{\\overline\{TU\}\}=-\\dfrac\{1\}\{2\}$/.test(line))) carrier = index;
    if (formulas.some((line) => /varphi.*arctg/.test(line))) conclusion = index;
  });
  expect(carrier).toBeGreaterThan(0);
  expect(conclusion).toBeGreaterThan(carrier);
  await showAnswer(page);
  await expect(card.locator('.answer__value')).toBeVisible();
  await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
  const tex = await card.locator(`.answer__value ${texSelector}`).textContent();
  expect(tex).toContain('\\operatorname{arctg}\\left(\\dfrac{2\\sqrt{2}}{3}\\right)');
  await page.screenshot({ path: test.info().outputPath('authored-plane-carrier.png'), fullPage: true });
  await page.reload();
  await waitForScene(page, true, ['T', 'U']);
  await openWalkthrough(page, { tap: test.info().project.name === 'board' });
  await expect(walkthroughCard(page).getByTestId('answer-refusal')).toHaveCount(0);
});

test('coordinate volumes reuse the exact common base area after its complete derivation', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 120_000));
  const loaded = loadLibraryTask({
    id: 'shared-pyramid-base',
    title: 'Two pyramids on one base',
    statement: 'Find the ordered volume ratio.',
    template: { id: 'box', params: { a: '3', b: '4', c: '5' } },
    extras: [{ name: 'H', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/2' } }],
    polyhedra: [
      ['A', 'B', 'C', 'D', 'H'],
      ['A', 'B', 'C', 'D', 'B1'],
    ],
    kind: 'volume-ratio',
    slots: { numerator: ['polyhedron-1'], denominator: ['polyhedron-2'] },
  });
  if (!loaded.ok) throw Error(loaded.error);
  const scene = loaded.loaded.scene;
  let state = { ...createInitialState(), scene, templateId: 'box', templateParams: scene.template!.params };
  state = reducer(state, { type: 'set-task-kind', kind: 'volume-ratio' });
  state = { ...state, slots: loaded.loaded.slots, solutionMethod: 'coordinate' };
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openDocumentState(page, state);
  const card = await openWalkthrough(page, { tap: test.info().project.name === 'board' });
  await expect(card.locator('.answer__hidden')).toBeVisible();
  await showAllSteps(page);
  let norms = 0,
    references = 0;
  await visibleProof(page, async (formulas) => {
    norms += formulas.filter((line) => /left\|.*vec\{u\}.*right\|.*\^\{2\}/.test(line)).length;
    if (formulas.length === 1 && formulas[0].replace(/\s/g, '') === 'S_{ABCD}=12') {
      references++;
      await expect(card.getByTestId('walkthrough-step').locator('.step__note')).toContainText('найденную площадь');
      await page.screenshot({ path: test.info().outputPath('shared-base-reference.png'), fullPage: true });
    }
  });
  expect(norms).toBe(1);
  expect(references).toBe(1);
  await showAnswer(page);
  const answer = await card.locator(`.answer__value ${texSelector}`).textContent();
  expect(answer).toContain('dfrac{1}{2}');
  await page.screenshot({ path: test.info().outputPath('shared-base-ratio.png'), fullPage: true });
});
