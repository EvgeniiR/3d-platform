import { addPoint } from '../src/model/sceneObjects';
import { templateScene } from '../src/test/scenes';
import { assembleSolveInput } from '../src/tasks/taskSolveInput';
import { solve } from '../src/solve/solvers';
import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { findLibraryTask } from '../src/tasks/library';
import {
  waitForStoredWork,
  focusStep,
  nextFrames,
  openDocumentState,
  openWalkthrough,
  showAllSteps,
  waitForScene,
  walkthroughCard,
} from './helpers';

test('the pyramid linear-angle construction remains visible as a focused step figure', async ({ page }) => {
  await page.goto('/?lang=ru');
  await waitForScene(page);
  const task = findLibraryTask('school-pyramid4-base-dihedral')!;
  const state = reducer(createInitialState(), { type: 'load-library-task', task });
  await openDocumentState(page, { ...state, solutionMethod: 'synthetic' });
  await openWalkthrough(page);
  await showAllSteps(page);
  const card = walkthroughCard(page);
  const count = await card.locator('.steps > li').count();
  await focusStep(page, count);
  const active = card.getByTestId('walkthrough-step');
  await expect(active.locator('.step__note')).toContainText('линейный угол');
  await active.getByRole('button', { name: /^Вынести на плоскость/ }).click();
  await nextFrames(page);
  const projection = page.getByTestId('projection');
  await expect(projection).toBeVisible();
  await expect(page.getByRole('button', { name: 'Фигура шага', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вся проекция', exact: true })).toBeVisible();
  await expect(projection.getByTestId('projection-cue-polygon').first()).toBeVisible();
  await expect(projection.getByTestId('projection-cue-angle')).toHaveCount(2);
  for (const label of ['O', 'H'])
    await expect(page.getByTestId('projection-cue-label').filter({ hasText: new RegExp(`^${label}$`) })).toBeVisible();
  const apex = projection.getByTestId('projection-name').filter({ hasText: /^S$/ });
  await expect(apex).toBeVisible();
  await expect(apex.locator('..').locator('[data-testid="projection-point"][data-point-id="S"]')).toBeVisible();
  await page.getByRole('button', { name: 'Вся проекция', exact: true }).click();
  await page.getByRole('button', { name: 'Фигура шага', exact: true }).click();
  await expect(projection.getByTestId('projection-cue-polygon').first()).toBeVisible();
  await expect(projection.getByTestId('projection-cue-angle')).toHaveCount(2);
});

test('a two-tap section step hides automatic numbers in both drawings and keeps an earlier held plane complete', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 120_000));
  const added = addPoint(templateScene('cube', { a: '4' }), { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const scene = added.scene;
  const midpoint = scene.points.find((point) => point.name === 'M')!.id;
  const initial = createInitialState();
  const state = {
    ...initial,
    scene,
    templateId: 'cube',
    templateParams: { a: '4' },
    taskKind: 'section' as const,
    slots: { plane: [midpoint, 'D1', 'C'] },
    solutionMethod: 'traces' as const,
    statement: { mode: 'plain' as const, text: 'Find the area of the cube section through M, D1 and C.', edited: true },
    presentation: { ...initial.presentation, stepReveal: 'question' as const, projectionLengths: false, projectionHeights: false },
  };
  const result = solve('section', { ...assembleSolveInput(state), method: 'traces' });
  if (!result.ok) throw Error(result.error);
  const count = result.solution.steps.length;
  const earlier = result.solution.steps.findIndex(
    (step, at) =>
      at < count - 1 &&
      step.view?.trueShape &&
      step.cues.some((cue) => (cue.kind === 'segment' || cue.kind === 'vector') && cue.measurementName),
  );
  expect(earlier).toBeGreaterThanOrEqual(0);
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openDocumentState(page, state);
  const card = await openWalkthrough(page);
  for (let index = 0; index < count; index++) {
    await card.getByRole('button', { name: index === 0 ? 'Показать первый шаг' : /^Следующий шаг/ }).click();
    if (index < count - 1) await card.getByRole('button', { name: /^Показать вычисление/ }).click();
  }
  const numericScene = page.locator('.viewport-labels .scene-label--cue').filter({ hasText: '=' });
  const numericProjection = page.getByTestId('projection-cue-label').filter({ hasText: '=' });
  const active = card.getByTestId('walkthrough-step');
  await expect(active).toHaveAttribute('data-step-stage', 'question');
  await expect(numericScene).toHaveCount(0);
  await active.getByRole('button', { name: /^Вынести на плоскость/ }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect(numericProjection).toHaveCount(0);
  await expect(page.getByTestId('projection-cue-polygon').first()).toBeVisible();
  await page.locator('.proj-panel label.switch').filter({ hasText: 'длины' }).click();
  await expect(page.getByTestId('projection-length').first()).toBeVisible();
  await page.locator('.proj-panel label.switch').filter({ hasText: 'длины' }).click();
  await card.getByRole('button', { name: /^Показать вычисление/ }).click();
  await expect(active).toHaveAttribute('data-step-stage', 'full');
  await expect(numericProjection.first()).toBeVisible();
  await card.getByRole('button', { name: '‹ Шаг назад', exact: true }).click();
  await expect(active).toHaveAttribute('data-step-stage', 'question');
  await expect(numericProjection).toHaveCount(0);
  await focusStep(page, earlier + 1);
  await active.getByRole('button', { name: /^Вынести на плоскость/ }).click();
  await focusStep(page, count);
  await expect(active).toHaveAttribute('data-step-stage', 'question');
  await expect(numericScene).toHaveCount(0);
  await expect(numericProjection.first()).toBeVisible();
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(
    page,
    true,
    scene.points.map((point) => point.name),
  );
  await openWalkthrough(page);
  await expect(card.getByTestId('walkthrough-step')).toHaveAttribute('data-step-stage', 'question');
  await expect(numericScene).toHaveCount(0);
  await expect(numericProjection.first()).toBeVisible();
});
