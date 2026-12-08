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

  // The school proof of the symmetric hexagon: the corners come from the parallelograms of the cube and the
  // midline the premises give, one idea per step, and each step names its own drawing cues (D-060).
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(page.locator('.step__title').first()).toHaveText('CC₁A₁A — параллелограмм');
  await expect(page.locator('.scene-label--cue').first()).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await page.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  await expect(page.locator('.step')).toHaveCount(2);
  await expect(page.locator('.step__title').nth(1)).toHaveText('MN ∥ AC');
  await expect(page.locator('.answer__value')).toHaveCount(0);

  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').filter({ hasText: 'BCD₁A₁ — параллелограмм' })).toHaveCount(1);
  await expect(page.locator('.step__title').filter({ hasText: 'OK ∥ AC' })).toHaveCount(1);
  await expect(page.locator('.step__title').filter({ hasText: 'KNMP₁P₂P₃ — правильный шестиугольник' })).toHaveCount(1);
  await expect(page.locator('.step__title').last()).toHaveText('площадь сечения KNMP₁P₂P₃ плоскостью (MNK)');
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
  await openTaskbookTask(page, 'Прямоугольный параллелепипед: диагональное сечение', { exact: true });
  await expectMethodAvailable(page, 'traces', true);
  await chooseMethod(page, 'traces');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  // Every corner is already a box vertex; joining them constructs the face traces without a new auxiliary point.
  await expect(page.locator('.step__title')).toHaveText([
    'граница сечения CAA₁C₁ плоскостью (ACA₁)',
    'длина AC',
    'площадь сечения CAA₁C₁ плоскостью (ACA₁)',
  ]);
  const boundary = await openStep(page, 'граница сечения CAA₁C₁ плоскостью (ACA₁)');
  // The step locates the remaining corner and closes the contour.
  await expect(boundary).toContainText(
    'Они образуют замкнутый контур CAA₁C₁, поэтому многоугольник CAA₁C₁ — всё сечение выпуклого многогранника.',
  );
  expect((await boundary.locator('annotation[encoding="application/x-tex"]').allTextContents()).join(' ')).toContain(
    '\\text{многогранник}\\cap (ACA_{1})=CAA_{1}C_{1}',
  );
  // The length step proves that the section is a rectangle before it measures the side.
  await expect(await openStep(page, 'длина AC')).toContainText('CAA₁C₁ — прямоугольник');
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
  await expect(page.locator('.step__title').filter({ hasText: 'P₃P₄ ∥ A₁C₁' })).toHaveCount(1);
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
  await expect(page.locator('.step__title')).toHaveText([
    'MN ∥ AB',
    'граница сечения KNMP₁ плоскостью (MNK)',
    'площадь сечения KNMP₁ плоскостью (MNK)',
  ]);
  // The midline gives the parallel to the base, the corner on SD is the midpoint by Thales, and the area of the
  // section is the base area scaled by the square of the similarity ratio.
  await expect(await openStep(page, 'MN ∥ AB')).toContainText('KP₁ ∥ CD');
  await expect(await openStep(page, 'граница сечения KNMP₁ плоскостью (MNK)')).toContainText('по теореме Фалеса');
  await expect(await openStep(page, 'площадь сечения KNMP₁ плоскостью (MNK)')).toContainText('подобных фигур');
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
  await expect(page.locator('.step__title').first()).toHaveText('След на грани ABS');
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  const parallels = page.locator('.step__title').filter({ hasText: /параллелен SC$/ });
  await expect(parallels).toHaveCount(2);
  // The proof draws the parallel through L first, in the face BCS, and then the one through K.
  const throughL = await openStep(page, 'След на грани BCS параллелен SC');
  await expect(throughL).toContainText('SC');
  await expect(cueLabel(page, 'SC')).toBeVisible();
  await expect(cueLabel(page, 'LP₁')).toBeVisible();
  const throughK = await openStep(page, 'След на грани ACS параллелен SC');
  await expect(throughK).toContainText('SC');
  await expect(cueLabel(page, 'SC')).toBeVisible();
  await expect(cueLabel(page, 'KP₂')).toBeVisible();
  await expect(page.locator('.step__title').filter({ hasText: 'Замыкаем многоугольник сечения' })).toHaveCount(1);
  await expect(page.locator('.step__title').last()).toHaveText('Площадь сечения');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const traced = await page.locator('.answer__value').textContent();

  // The coordinate argument reaches the very same exact answer.
  await expectMethodAvailable(page, 'coordinate', true);
  await chooseMethod(page, 'coordinate');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  expect(await page.locator('.answer__value').textContent()).toBe(traced);

  // The gap: the search finds no geometric proof of this section, not even at 150,000 units of work. The method
  // stays listed and blocked, and a document saved with it explains the refusal instead of showing an answer.
  await expectMethodAvailable(page, 'synthetic', false);
  await openDocument(page, reducer(pyramidThroughKLParallelToSC(), { type: 'set-solution-method', method: 'synthetic' }));
  await expectMethod(page, 'synthetic');
  await expect(page.locator('.solution-method__reason')).toContainText('школьное доказательство');
  await expect(walkthroughEntry(page)).toBeDisabled();
  await expect(page.locator('.answer__value')).toHaveCount(0);
});
