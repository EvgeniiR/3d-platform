import {
  chooseDrawingTool,
  armTaskField,
  openWorkPanel,
  chooseMethod,
  clickScene,
  exitWalkthrough,
  expectMethodAvailable,
  findPointSpot,
  libraryButton,
  openObjectCatalog,
  openTaskFields,
  taskFieldToken,
  openWalkthrough,
  waitForScene,
} from './helpers';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The construction tasks: the answer is the construction itself, and only the press
 * “Construct … in the drawing” puts it on the drawing, as one step of the history.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Where the named vertices are drawn, taken before the task's own capture takes the tool. */
async function spotsOf(page: Page, names: readonly string[]): Promise<Record<string, [number, number]>> {
  await chooseDrawingTool(page, 'Двигать точки');
  const spots: Record<string, [number, number]> = {};
  for (const name of names) spots[name] = await findPointSpot(page, name, { preferInterior: true });
  await chooseDrawingTool(page, 'Выбор объектов');
  return spots;
}

async function askTwoLines(page: Page, first: readonly [string, string], second: readonly [string, string]): Promise<void> {
  const spots = await spotsOf(page, [...first, ...second]);
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('construct-parallel-sections');
  await expect(page.locator('.capture-bar')).toContainText('Первая прямая');
  for (const [label, names] of [
    ['Первая прямая', first],
    ['Вторая прямая', second],
  ] as const) {
    await armTaskField(page, label);
    for (const name of names) await clickScene(page, spots[name]);
    if (label === 'Первая прямая') await expect(page.locator('.capture-bar')).toContainText('Вторая прямая');
    else await expect(page.locator('.capture-bar')).toHaveCount(0);
  }
  await openTaskFields(page);
  await expect(taskFieldToken(page, 'Первая прямая')).toHaveText(first.join(''));
  await openTaskFields(page);
  await expect(taskFieldToken(page, 'Вторая прямая')).toHaveText(second.map((name) => name.replace('1', '₁')).join(''));
}

test('parallel sections through two lines: the answer names both, the press builds them in one step', async ({ page }) => {
  await askTwoLines(page, ['A', 'C'], ['B', 'C1']);

  await expectMethodAvailable(page, 'synthetic', false);
  await expectMethodAvailable(page, 'traces', true);

  await openWalkthrough(page);
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Сечения [A-Z0-9₀-₉]+ и [A-Z0-9₀-₉]+ лежат в параллельных плоскостях$/);
  const words = await page.getByTestId('answer-words').textContent();

  // The school argument names the same pair.
  await chooseMethod(page, 'traces');
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(words ?? '');

  // Revealing built nothing: the drawing holds no section until the press, which lives with the task's data.
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(0);
  await exitWalkthrough(page);
  const press = page.getByRole('button', { name: 'Построить сечения на чертеже' });
  await expect(press).toBeEnabled();
  await press.click();
  await expect(press).toBeDisabled();
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(2);
  await openTaskFields(page);
  await expect(page.getByTestId('construction-from-task-hint')).toContainText('Уже на чертеже');

  // One step of history takes both away.
  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(0);
});

test('parallel sections through two lines that meet: the press says why it builds nothing', async ({ page }) => {
  await askTwoLines(page, ['A', 'B'], ['B', 'C']);
  await expect(page.getByRole('button', { name: 'Построить сечения на чертеже' })).toBeDisabled();
  await expect(page.getByTestId('construction-from-task-hint')).toHaveText(
    'Прямые не скрещиваются: единственной пары параллельных плоскостей через них нет.',
  );
});

test('a section as a task: the answer is the polygon built, and the press puts it on the drawing', async ({ page }) => {
  const spots = await spotsOf(page, ['B', 'D', 'A1']);
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('construct-section');
  await armTaskField(page, 'Секущая плоскость');
  await expect(page.locator('.capture-bar')).toBeVisible();
  for (const name of ['B', 'D', 'A1']) await clickScene(page, spots[name]);
  await openTaskFields(page);
  await expect(taskFieldToken(page, 'Секущая плоскость')).toHaveText('BDA₁');

  await page.getByRole('button', { name: 'Построить сечение на чертеже' }).click();
  await expect(page.getByRole('button', { name: 'Построить сечение на чертеже' })).toBeDisabled();

  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Сечение [A-Z0-9₀-₉]+ — треугольник$/);
});

test('on a notebook screen creating a section retains Problem and offers its inspector through Construction', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWorkPanel(page, 'problem');
  const spots = await spotsOf(page, ['B', 'D', 'A1']);
  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption('construct-section');
  await armTaskField(page, 'Секущая плоскость');
  await expect(page.locator('.capture-bar')).toBeVisible();
  for (const name of ['B', 'D', 'A1']) await clickScene(page, spots[name]);
  await openTaskFields(page);
  await expect(taskFieldToken(page, 'Секущая плоскость')).toHaveText('BDA₁');

  await page.getByRole('button', { name: 'Построить сечение на чертеже' }).click();
  // Creating an object keeps the teacher's reading surface; inspection is an explicit destination.
  await expect(page.getByRole('tab', { name: 'Задача', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.column--right')).toBeVisible();
  await expect(page.locator('.column--left')).toBeHidden();
  await openWorkPanel(page, 'construction');
  await expect(page.locator('.object-inspector')).toHaveAttribute('data-inspects', 'section');
  await openWorkPanel(page, 'problem');
  await expect(page.getByRole('button', { name: 'Построить сечение на чертеже' })).toBeDisabled();
});

/** A saved lesson of the given figure, with its task already asked: the fields hold the named points. */
function askedLesson(
  template: { id: string; params: Record<string, string> },
  extraPoints: object[],
  taskKind: string,
  slots: Record<string, string[]>,
) {
  return {
    format: 'stereometry-document',
    version: 19,
    scene: { template, extraPoints, segments: [], sections: [] },
    taskKind,
    slots,
  };
}

async function openDocument(page: Page, document: object, vertex: string): Promise<void> {
  await libraryButton(page).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл' }).click();
  await (await chooser).setFiles({ name: 'lesson.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(document)) });
  const replacement = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(page.locator('.viewport-labels .scene-label__name', { hasText: new RegExp(`^${vertex}$`) })).toBeVisible();
}

test('a line through a point: both methods answer alike, and the press draws the segment in one undoable step', async ({ page }) => {
  await openDocument(
    page,
    askedLesson(
      { id: 'pyramid', params: { n: '4', a: '6', h: '6' } },
      [{ name: 'K', def: { kind: 'midpoint', a: 'S', b: 'B' } }],
      'construct-parallel-line',
      { point: ['K'], line: ['S', 'C'] },
    ),
    'S',
  );
  await openTaskFields(page);
  await expect(page.getByLabel('Что найти')).toHaveValue('construct-parallel-line');

  const press = page.getByRole('button', { name: 'Построить прямую на чертеже' });
  const drawn = page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Искомая прямая — KM: точка M на ребре BC$/);

  await chooseMethod(page, 'traces');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Искомая прямая — KM: точка M на ребре BC$/);

  // Revealing drew nothing; the press, kept with the task's data, draws the segment.
  await openObjectCatalog(page);
  await expect(drawn).toHaveCount(0);
  await exitWalkthrough(page);
  await expect(press).toBeEnabled();
  await press.click();
  await openObjectCatalog(page);
  await expect(drawn).toHaveCount(1);
  await openTaskFields(page);
  await expect(press).toBeDisabled();

  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await openObjectCatalog(page);
  await expect(drawn).toHaveCount(0);
});

test('a projection: the centre of a cube along AB onto a face lands in that face', async ({ page }) => {
  await openDocument(
    page,
    askedLesson({ id: 'cube', params: { a: '6' } }, [{ name: 'O', def: { kind: 'midpoint', a: 'A', b: 'C1' } }], 'construct-projection', {
      point: ['O'],
      direction: ['A', 'B'],
      plane: ['B', 'C', 'C1'],
    }),
    'A',
  );
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Проекция точки O — точка [A-Z0-9₀-₉]+ в грани [A-Z0-9₀-₉]+$/);
  const words = await page.getByTestId('answer-words').textContent();

  // The school argument refuses this configuration in words and leaves the coordinate answer to stand.
  await chooseMethod(page, 'traces');
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await chooseMethod(page, 'coordinate');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(words ?? '');

  await exitWalkthrough(page);
  const press = page.getByRole('button', { name: 'Построить проекцию на чертеже' });
  await expect(press).toBeEnabled();
  await press.click();
  await expect(press).toBeDisabled();
  await openTaskFields(page);
  await expect(page.getByTestId('construction-from-task-hint')).toContainText('Уже на чертеже');
});
