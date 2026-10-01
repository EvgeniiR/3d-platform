import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseMethod, nextFrames, openMethodChoice, waitForScene } from './helpers';
import { createInitialState, reducer, toDocumentState, type Action, type AppState } from '../src/app/store';

/*
 * The trace method is a construction the class watches grow: each step draws its own
 * trace, its own continued edge and its own new point (D-060), and the polygon it ends
 * with has the same exact area every other argument gives the task (D-091).
 */

async function openTask(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Все задачи' }).click();
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  // By the exact title: «…: диагональное сечение» is also the start of «…: диагональное сечение BB₁D».
  await library.locator('.library-item').filter({ has: page.getByText(title, { exact: true }) }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue(title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

/** Opens a document built from store actions, as a teacher's saved file would open. */
async function openDocument(page: Page, state: AppState): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const chooser = page.waitForEvent('filechooser');
  await library.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (await chooser).setFiles({ name: 'section.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
  const confirm = page.getByRole('dialog', { name: 'Открыть другую сцену?', exact: true });
  const title = page.getByRole('textbox', { name: 'Название задачи', exact: true });
  await expect.poll(async () => await confirm.isVisible() || await title.inputValue() === state.scene.title).toBe(true);
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: 'Открыть сцену', exact: true }).click();
  await expect(title).toHaveValue(state.scene.title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

/** A regular triangular pyramid with K on SA, L the midpoint of SB, and the task on the section through K and L parallel to SC. */
function pyramidThroughKLParallelToSC(): AppState {
  const run = (state: AppState, ...actions: Action[]) => actions.reduce(reducer, state);
  const id = (state: AppState, name: string) => state.scene.points.find((point) => point.name === name)!.id;
  let state = run(createInitialState(), { type: 'set-template', id: 'pyramid' }, { type: 'set-template-param', key: 'n', value: '3' }, { type: 'set-template-param', key: 'a', value: '6' }, { type: 'set-template-param', key: 'h', value: '6' });
  state = run(state,
    { type: 'add-derived-point', def: { kind: 'ratio', a: id(state, 'S'), b: id(state, 'A'), m: '1', n: '2' }, name: 'K' },
    { type: 'add-derived-point', def: { kind: 'midpoint', a: id(state, 'S'), b: id(state, 'B') }, name: 'L' });
  state = run(state, { type: 'add-section', plane: { refs: [id(state, 'K'), id(state, 'L'), id(state, 'S'), id(state, 'C')], form: 'parallel-line' } });
  state = run(state, { type: 'set-task-from-section', id: state.scene.sections[0].id });
  return { ...state, scene: { ...state.scene, title: 'Пирамида: сечение через K и L ∥ SC' } };
}

const method = (page: Page) => page.getByLabel('Метод решения', { exact: true });
const cueLabel = (page: Page, text: string) => page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${text}$`) });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the trace method builds the hexagonal section step by step and answers like the geometric argument', async ({ page }) => {
  await openTask(page, 'Куб: сечение через середины рёбер');
  await expect(method(page).locator('option', { hasText: 'Метод следов' })).not.toContainText('недоступен');
  await chooseMethod(page, 'traces');
  await expect(method(page)).toHaveValue('traces');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await expect(page.locator('.answer__value')).toHaveCount(0);

  // The first step: the trace on the base, drawn as the side MN with the given points, and
  // the edge CD continued to it — the point X the face CC₁D₁D needs is marked where MN is drawn.
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(page.locator('.step__title').first()).toHaveText('След на грани ABCD');
  await expect(page.locator('.step').first()).toContainText('след α на этой грани');
  await expect(page.locator('.step').first()).toContainText('Продолжим CD до пересечения со следом — точка X.');
  await expect(cueLabel(page, 'MN')).toBeVisible();
  // Its drawing: the continued edge, labelled from the vertex it leaves, and the new point.
  await expect(cueLabel(page, 'CX')).toBeVisible();
  await expect(cueLabel(page, 'X')).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  let revealed = 1;

  // The upper face is parallel to the base: its trace is drawn parallel to MN, which the
  // step shows beside the new side, instead of continuing another edge.
  const parallel = page.locator('.step').filter({ has: page.locator('.step__title').filter({ hasText: 'След на грани A₁B₁C₁D₁ параллелен MN' }) });
  for (; revealed < 8 && (await parallel.count()) === 0; revealed += 1) {
    await page.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
    await expect(page.locator('.step')).toHaveCount(revealed + 1);
  }
  await expect(parallel).toHaveClass(/is-active/);
  await expect(parallel).toContainText('две параллельные плоскости третья пересекает по параллельным прямым');
  await expect(cueLabel(page, 'MN')).toBeVisible();
  await expect(page.locator('.steps')).not.toContainText('Продолжаем ребро');

  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').last()).toHaveText('Площадь сечения');
  await expect(page.locator('.steps')).toContainText('Замыкаем многоугольник сечения');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const traced = await page.locator('.answer__value').textContent();
  expect(traced).toContain('12');

  // The geometric argument reaches the very same exact answer.
  await chooseMethod(page, 'synthetic');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.scene-label--cue')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  expect(await page.locator('.answer__value').textContent()).toBe(traced);
});

test('the trace method builds a diagonal section with a parallel trace', async ({ page }) => {
  await openTask(page, 'Параллелепипед: диагональное сечение');
  await expect(method(page).locator('option', { hasText: 'Метод следов' })).not.toContainText('недоступен');
  await chooseMethod(page, 'traces');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').filter({ hasText: 'След на грани A₁B₁C₁D₁ параллелен AC' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(page.locator('.answer__value')).toContainText('60');
});

test('the trace method stays listed with its reason where a parallel would need a proof', async ({ page }) => {
  await openTask(page, 'Четырёхугольная пирамида: сечение через середины боковых рёбер');
  await chooseMethod(page, 'traces');
  await expect(method(page)).toHaveValue('traces');
  await expect(page.locator('.solution-method__reason')).toContainText('только одна точка секущей плоскости — M');
  await expect(page.getByRole('button', { name: 'Решить', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Выбрать: Геометрический', exact: true }).click();
  await expect(method(page)).toHaveValue('synthetic');
});

test('the trace method builds a section through two points parallel to a line from that line itself', async ({ page }) => {
  await openDocument(page, pyramidThroughKLParallelToSC());
  await expect(method(page).locator('option', { hasText: 'Метод следов' })).not.toContainText('недоступен');
  await chooseMethod(page, 'traces');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();

  // K and L share the face ABS: the first trace is the side KL.
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await expect(page.locator('.step__title').first()).toHaveText('След на грани ABS');
  await expect(cueLabel(page, 'KL')).toBeVisible();

  // SC lies in the planes of BCS and ACS, so α meets both in lines parallel to SC — drawn
  // through L and K from the premise alone, the line SC shown beside each.
  await page.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  const throughL = page.locator('.step').nth(1);
  await expect(throughL).toHaveClass(/is-active/);
  await expect(throughL.locator('.step__title')).toHaveText('След на грани BCS параллелен SC');
  await expect(throughL).toContainText('Плоскость α параллельна SC по условию, а SC лежит в плоскости грани BCS');
  await expect(cueLabel(page, 'SC')).toBeVisible();
  await expect(cueLabel(page, 'LP₁')).toBeVisible();
  await page.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  await expect(page.locator('.step').nth(2).locator('.step__title')).toHaveText('След на грани ACS параллелен SC');
  await expect(cueLabel(page, 'KP₂')).toBeVisible();
  await page.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  await expect(page.locator('.step').nth(3).locator('.step__title')).toHaveText('След на грани ABC');
  await expect(page.locator('.steps')).not.toContainText('Продолжаем ребро');

  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await expect(page.locator('.step__title').last()).toHaveText('Площадь сечения');
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const traced = await page.locator('.answer__value').textContent();

  // The coordinate argument reaches the very same exact answer; the geometric one argues from three points only.
  const choice = await openMethodChoice(page);
  await expect(choice.locator('option', { hasText: 'Геометрический' })).toContainText('недоступен');
  await chooseMethod(page, 'coordinate');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  expect(await page.locator('.answer__value').textContent()).toBe(traced);
});
