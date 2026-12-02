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
  openFigureEditor,
  openFigureRoute,
  openObjectCatalog,
  openWalkthrough,
  waitForSavedDraft,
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
  const note = active.locator('.step__note');
  await expect(note).toContainText('Лучи HO и HS');
  await expect(note).toContainText('линейный угол');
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
  // A section whose measuring step holds its own plane before the last step does.
  const loaded = reducer(createInitialState(), {
    type: 'load-library-task',
    task: findLibraryTask('supplement1-tetrahedron-parallel-ac-bk')!,
  });
  const scene = loaded.scene;
  const state = {
    ...loaded,
    solutionMethod: 'traces' as const,
    presentation: { ...loaded.presentation, stepReveal: 'question' as const, projectionLengths: false, projectionHeights: false },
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

test('a teacher chooses a dihedral angle on an octahedron, with both arms and the mark saved', async ({ page }, info) => {
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openFigureEditor(page, false);
  await page.getByLabel('Заготовка фигуры').selectOption('octahedron');
  await waitForScene(page, true, ['A', 'B', 'C', 'D', 'S', 'S₁']);
  await openFigureRoute(page, 'add');
  const form = page.locator('.add-object-panel');
  const choice = form.locator('[data-add-choice="mark"]');
  if (info.project.name === 'board') await choice.tap();
  else await choice.click();
  await form.getByLabel('Что отметить').selectOption('dihedral');
  await form.getByLabel('Ребро двугранного угла', { exact: true }).selectOption({ label: 'AB' });
  const vertex = form.getByLabel('Вершина линейного угла', { exact: true });
  await expect(vertex).toHaveValue('');
  await vertex.selectOption({ label: 'A' });
  await form.getByLabel('Точка первой полуплоскости', { exact: true }).selectOption({ label: 'S' });
  const second = form.getByLabel('Точка второй полуплоскости', { exact: true });
  const build = form.getByRole('button', { name: 'Построить линейный угол', exact: true });
  await second.selectOption({ label: 'B' });
  await expect(build).toBeDisabled();
  await expect(form.getByRole('status').filter({ hasText: 'вне прямой ребра' })).toBeVisible();
  await second.selectOption({ label: 'S₁' });
  if (info.project.name === 'board') await build.tap();
  else await build.click();
  const properties = form.getByRole('button', { name: 'Открыть свойства', exact: true });
  if (info.project.name === 'board') await properties.tap();
  else await properties.click();
  const inspector = page.locator('.object-inspector:visible');
  await expect(inspector.getByTestId('measure-list')).toHaveCount(0);
  const reveal = inspector.getByRole('button', { name: 'Показать величину угла', exact: true });
  if (info.project.name === 'board') await reveal.tap();
  else await reveal.click();
  await expect(inspector.getByTestId('measure-row').filter({ hasText: 'Косинус' }).locator('dd')).toHaveText(/^[−-]1\/3$/);
  await waitForSavedDraft(page, '"kind":"dihedral-arm"');
  await page.reload();
  await waitForScene(page, true, ['A', 'B', 'C', 'D', 'S', 'S₁']);
  await openObjectCatalog(page);
  await expect(page.locator('[data-catalog-group="drawn"] .object-row')).toHaveCount(2);
  await expect(page.getByTestId('mark-row')).toHaveCount(1);
});
