import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseMethod,
  expectMethod,
  expectMethodAvailable,
  libraryButton,
  libraryDialog,
  nextFrames,
  openLibraryTaskWithMethod,
  openStep,
  openTaskbookTask,
  openWalkthrough,
  waitForScene,
  walkthroughEntry,
} from './helpers';
import { createInitialState, reducer, toDocumentState, type Action, type AppState } from '../src/app/store';
import { LIBRARY } from '../src/tasks/library';

/*
 * The trace method is a construction the class watches grow: each step draws its own
 * trace, its own continued edge and its own new point (D-060), and the polygon it ends
 * with has the same exact area every other argument gives the task (D-091).
 */

/** Opens a document built from store actions, as a teacher's saved file would open. */
async function openDocument(page: Page, state: AppState): Promise<void> {
  await libraryButton(page).click();
  const library = libraryDialog(page);
  const chooser = page.waitForEvent('filechooser');
  await library.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'section.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
  const confirm = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  const title = page.getByRole('textbox', { name: 'Название задачи', exact: true });
  await expect.poll(async () => (await confirm.isVisible()) || (await title.inputValue()) === state.scene.title).toBe(true);
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(title).toHaveValue(state.scene.title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

/** A regular triangular pyramid with K on SA, L the midpoint of SB, and the task on the section through K and L parallel to SC. */
function pyramidThroughKLParallelToSC(): AppState {
  const run = (state: AppState, ...actions: Action[]) => actions.reduce(reducer, state);
  const id = (state: AppState, name: string) => state.scene.points.find((point) => point.name === name)!.id;
  let state = run(
    createInitialState(),
    { type: 'set-template', id: 'pyramid' },
    { type: 'set-template-param', key: 'n', value: '3' },
    { type: 'set-template-param', key: 'a', value: '6' },
    { type: 'set-template-param', key: 'h', value: '6' },
  );
  state = run(
    state,
    { type: 'add-derived-point', def: { kind: 'ratio', a: id(state, 'S'), b: id(state, 'A'), m: '1', n: '2' }, name: 'K' },
    { type: 'add-derived-point', def: { kind: 'midpoint', a: id(state, 'S'), b: id(state, 'B') }, name: 'L' },
  );
  state = run(state, {
    type: 'add-section',
    plane: { refs: [id(state, 'K'), id(state, 'L'), id(state, 'S'), id(state, 'C')], form: 'parallel-line' },
  });
  state = run(state, { type: 'set-task-from-section', id: state.scene.sections[0].id });
  return { ...state, scene: { ...state.scene, title: 'Пирамида: сечение через K и L ∥ SC' } };
}

const cueLabel = (page: Page, text: string) => page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${text}$`) });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the trace method builds the hexagonal section step by step and answers like the coordinate argument', async ({ page }) => {
  await openTaskbookTask(page, 'Куб: сечение через середины рёбер', { exact: true });
  await expectMethodAvailable(page, 'traces', true);
  await chooseMethod(page, 'traces');
  await expectMethod(page, 'traces');
  await openWalkthrough(page);
  await expect(page.locator('.answer__value')).toHaveCount(0);

  // The compact school proof of the symmetric hexagon: the corners come from the midlines the premises give,
  // one idea per step, and each step names its own drawing cues (D-060).
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(page.locator('.step__title').first()).toHaveText('Середина противоположного ребра');
  await expect(page.locator('.scene-label--cue').first()).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await page.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  await expect(page.locator('.step')).toHaveCount(2);
  await expect(page.locator('.step__title').nth(1)).toHaveText('Граница шестиугольного сечения');
  await expect(page.locator('.answer__value')).toHaveCount(0);

  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').last()).toHaveText('Площадь правильного шестиугольника');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const traced = await page.locator('.answer__value').textContent();
  expect(traced).toContain('12');

  // The coordinate argument reaches the very same exact answer.
  await chooseMethod(page, 'coordinate');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.scene-label--cue')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  expect(await page.locator('.answer__value').textContent()).toBe(traced);
});

test('the trace method joins known vertices into the complete face traces of a diagonal section', async ({ page }) => {
  await openTaskbookTask(page, 'Параллелепипед: диагональное сечение', { exact: true });
  await expectMethodAvailable(page, 'traces', true);
  await chooseMethod(page, 'traces');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  // Every corner is already a box vertex; joining them constructs the face traces without a new auxiliary point.
  await expect(page.locator('.step__title')).toHaveText([
    'Полный контур сечения',
    'Длины сторон сечения',
    'Площадь прямоугольника сечения',
  ]);
  const boundary = await openStep(page, 'Полный контур сечения');
  // The step writes out the memberships that put every corner in the plane, then closes the contour with it.
  await expect(boundary).toContainText('Полные отрезки пересечения граней замыкают контур всего сечения выпуклого многогранника.');
  expect((await boundary.locator('annotation[encoding="application/x-tex"]').allTextContents()).join(' ')).toContain(
    '\\Sigma=ACC_{1}A_{1}',
  );
  await expect(cueLabel(page, 'AC')).toBeVisible();
  await expect(cueLabel(page, 'CC₁')).toBeVisible();
  await expect(page.getByTestId('walkthrough').locator('.method-line__route')).toContainText('следами по граням');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(page.locator('.answer__value')).toContainText('60');
});

test('the trace method builds a section by parallel traces and answers like the coordinate argument', async ({ page }) => {
  // A plane through K parallel to a diagonal section: each face trace is drawn parallel to a known line.
  await openTaskbookTask(page, 'Куб: площадь сечения через K параллельно диагональному сечению', { exact: true });
  await expectMethodAvailable(page, 'traces', true);
  await chooseMethod(page, 'traces');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').filter({ hasText: 'След на грани A₁B₁C₁D₁ параллелен A₁C₁' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const traced = await page.locator('.answer__value').textContent();
  await chooseMethod(page, 'coordinate');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  expect(await page.locator('.answer__value').textContent()).toBe(traced);
});

test('the trace method answers a section parallel to the base by the school proof', async ({ page }) => {
  await openLibraryTaskWithMethod(page, 'Четырёхугольная пирамида: сечение через середины боковых рёбер', 'traces');
  await expectMethod(page, 'traces');
  await expect(page.locator('.solution-method__reason')).toHaveCount(0);
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title')).toHaveText(['Сечение параллельно основанию', 'Площадь сечения по подобию']);
});

test('the trace method stays listed with its reason where a parallel would need a proof', async ({ page }) => {
  // The same section on a polyhedron that is not its template: the midline theorem no longer gives the
  // parallel to the base, and the construction by faces alone has no second point on a side face.
  const task = LIBRARY.find((candidate) => candidate.title === 'Четырёхугольная пирамида: сечение через середины боковых рёбер')!;
  let state = reducer(createInitialState(), { type: 'load-library-task', task });
  state = reducer(state, { type: 'set-solution-method', method: 'traces' });
  await openDocument(page, { ...state, scene: { ...state.scene, template: null } });
  await expectMethod(page, 'traces');
  await expect(page.locator('.solution-method__reason')).toContainText('только одна точка секущей плоскости — M');
  await expect(walkthroughEntry(page)).toBeDisabled();
  await chooseMethod(page, 'coordinate');
  await expect(walkthroughEntry(page)).toBeEnabled();
});

test('the trace method builds a section through two points parallel to a line from that line itself', async ({ page }) => {
  await openDocument(page, pyramidThroughKLParallelToSC());
  await expectMethodAvailable(page, 'traces', true);
  await chooseMethod(page, 'traces');
  await openWalkthrough(page);

  // The premise gives K and L; the school proof draws the parallel to SC through each of them in the face
  // that holds the line SC, from the line itself, and then closes the contour from the four corners.
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(page.locator('.step__title').first()).toHaveText('Свойства заданной фигуры');
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  const parallels = page.locator('.step__title').filter({ hasText: /^Параллель через точку/ });
  await expect(parallels).toHaveCount(2);
  // The proof draws the parallel through L first, to the base edge BC, and then the one through K.
  const throughL = await openStep(page, 'Параллель через точку');
  await expect(throughL).toContainText('SC');
  await expect(cueLabel(page, 'SC')).toBeVisible();
  await expect(cueLabel(page, 'LP₁')).toBeVisible();
  const throughK = await openStep(page, 'Параллель через точку (2)');
  await expect(throughK).toContainText('SC');
  await expect(cueLabel(page, 'SC')).toBeVisible();
  await expect(cueLabel(page, 'KP₂')).toBeVisible();
  await expect(page.locator('.step__title').filter({ hasText: 'Полный контур сечения' })).toHaveCount(1);
  await expect(page.locator('.step__title').last()).toHaveText('Площадь по параллельным основаниям: KLP₁P₂');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const traced = await page.locator('.answer__value').textContent();

  // The coordinate argument reaches the very same exact answer, and so does the geometric one: the
  // school proof of the section is the same competition under both names.
  for (const method of ['coordinate', 'synthetic'] as const) {
    await expectMethodAvailable(page, method, true);
    await chooseMethod(page, method);
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
    expect(await page.locator('.answer__value').textContent()).toBe(traced);
  }
});
