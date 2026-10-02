import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseMethod, clickScene, findPointSpot, openObjectCatalog, openTaskFields, waitForScene } from './helpers';

/**
 * The construction tasks: the answer is the construction itself, and only the press
 * “Construct … in the drawing” puts it on the drawing, as one step of the history.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const slot = (page: Page, label: string) => page.locator('.slot').filter({ has: page.getByText(label, { exact: true }) });

/** Where the named vertices are drawn, taken before the task's own capture takes the tool. */
async function spotsOf(page: Page, names: readonly string[]): Promise<Record<string, [number, number]>> {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spots: Record<string, [number, number]> = {};
  for (const name of names) spots[name] = await findPointSpot(page, name, { preferInterior: true });
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  return spots;
}

async function askTwoLines(page: Page, first: readonly [string, string], second: readonly [string, string]): Promise<void> {
  const spots = await spotsOf(page, [...first, ...second]);
  await page.getByLabel('Что найти').selectOption('construct-parallel-sections');
  await expect(page.locator('.capture-bar')).toBeVisible();
  for (const name of [...first, ...second]) await clickScene(page, spots[name]);
  await openTaskFields(page);
  await expect(slot(page, 'Первая прямая').locator('.chip')).toHaveCount(2);
  await expect(slot(page, 'Вторая прямая').locator('.chip')).toHaveCount(2);
}

test('parallel sections through two lines: the answer names both, the press builds them in one step', async ({ page }) => {
  await askTwoLines(page, ['A', 'C'], ['B', 'C1']);

  const method = page.getByLabel('Метод решения', { exact: true });
  await expect(method.locator('option', { hasText: 'Геометрический' })).toContainText('недоступен');
  await expect(method.locator('option', { hasText: 'Метод следов' })).not.toContainText('недоступен');

  await page.getByRole('button', { name: 'Решить', exact: true }).click();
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
  await page.getByRole('button', { name: 'Изменить', exact: true }).click();
  const press = page.getByRole('button', { name: 'Построить сечения на чертеже' });
  await expect(press).toBeEnabled();
  await press.click();
  await expect(press).toBeDisabled();
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(2);
  await expect(page.getByTestId('construction-from-task-hint')).toContainText('Уже на чертеже');

  // One step of history takes both away.
  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(0);
});

test('parallel sections through two lines that meet: the press says why it builds nothing', async ({ page }) => {
  await askTwoLines(page, ['A', 'B'], ['B', 'C']);
  await expect(page.getByRole('button', { name: 'Построить сечения на чертеже' })).toBeDisabled();
  await expect(page.getByTestId('construction-from-task-hint')).toHaveText('Прямые не скрещиваются: пара параллельных плоскостей через них не единственна.');
});

test('a section as a task: the answer is the polygon built, and the press puts it on the drawing', async ({ page }) => {
  const spots = await spotsOf(page, ['B', 'D', 'A1']);
  await page.getByLabel('Что найти').selectOption('construct-section');
  await expect(page.locator('.capture-bar')).toBeVisible();
  for (const name of ['B', 'D', 'A1']) await clickScene(page, spots[name]);
  await openTaskFields(page);
  await expect(slot(page, 'Секущая плоскость').locator('.chip')).toHaveCount(3);

  await page.getByRole('button', { name: 'Построить сечение на чертеже' }).click();
  await expect(page.getByRole('button', { name: 'Построить сечение на чертеже' })).toBeDisabled();

  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Сечение [A-Z0-9₀-₉]+ — треугольник$/);
});

test('on a notebook screen the press hands the screen to the section\'s own column instead of opening both drawers', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const tabs = page.locator('.workspace__tabs');
  await tabs.getByRole('button', { name: 'Задача и решение', exact: true }).click();
  const spots = await spotsOf(page, ['B', 'D', 'A1']);
  await page.getByLabel('Что найти').selectOption('construct-section');
  await expect(page.locator('.capture-bar')).toBeVisible();
  for (const name of ['B', 'D', 'A1']) await clickScene(page, spots[name]);
  await expect(slot(page, 'Секущая плоскость').locator('.chip')).toHaveCount(3);

  await page.getByRole('button', { name: 'Построить сечение на чертеже' }).click();
  // The new section's inspector takes the screen, as when a section is picked on the drawing:
  // with the task drawer still open the drawing was left a strip the drawing tabs did not fit.
  await expect(page.locator('.column--left')).toBeInViewport();
  await expect(page.locator('.column--right')).not.toBeInViewport();
  await expect(tabs.getByRole('button', { name: 'Задача и решение', exact: true })).toHaveAttribute('aria-expanded', 'false');
  // The task drawer is one press away, with the press already answered.
  await tabs.getByRole('button', { name: 'Задача и решение', exact: true }).click();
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
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл' }).click();
  await (await chooser).setFiles({ name: 'lesson.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(document)) });
  const replacement = page.getByRole('dialog', { name: 'Открыть другую сцену?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть сцену', exact: true }).click();
  await expect(page.locator('.viewport-labels .scene-label__name', { hasText: new RegExp(`^${vertex}$`) })).toBeVisible();
}

test('a line through a point: both methods answer alike, and the press draws the segment in one undoable step', async ({ page }) => {
  await openDocument(page, askedLesson(
    { id: 'pyramid', params: { n: '4', a: '6', h: '6' } },
    [{ name: 'K', def: { kind: 'midpoint', a: 'S', b: 'B' } }],
    'construct-parallel-line',
    { point: ['K'], line: ['S', 'C'] },
  ), 'S');
  await expect(page.getByLabel('Что найти')).toHaveValue('construct-parallel-line');

  const press = page.getByRole('button', { name: 'Построить прямую на чертеже' });
  const drawn = page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Искомая прямая — KM: точка M на ребре BC$/);

  await chooseMethod(page, 'traces');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Искомая прямая — KM: точка M на ребре BC$/);

  // Revealing drew nothing; the press, kept with the task's data, draws the segment.
  await openObjectCatalog(page);
  await expect(drawn).toHaveCount(0);
  await page.getByRole('button', { name: 'Изменить', exact: true }).click();
  await expect(press).toBeEnabled();
  await press.click();
  await openObjectCatalog(page);
  await expect(drawn).toHaveCount(1);
  await expect(press).toBeDisabled();

  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await openObjectCatalog(page);
  await expect(drawn).toHaveCount(0);
});

test('a projection: the centre of a cube along AB onto a face lands in that face', async ({ page }) => {
  await openDocument(page, askedLesson(
    { id: 'cube', params: { a: '6' } },
    [{ name: 'O', def: { kind: 'midpoint', a: 'A', b: 'C1' } }],
    'construct-projection',
    { point: ['O'], direction: ['A', 'B'], plane: ['B', 'C', 'C1'] },
  ), 'A');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(/^Проекция точки O — точка [A-Z0-9₀-₉]+ в грани [A-Z0-9₀-₉]+$/);
  const words = await page.getByTestId('answer-words').textContent();

  // The school argument refuses this configuration in words and leaves the coordinate answer to stand.
  await chooseMethod(page, 'traces');
  await expect(page.getByTestId('answer-words')).toHaveCount(0);
  await chooseMethod(page, 'coordinate');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.getByTestId('answer-words')).toHaveText(words ?? '');

  await page.getByLabel('Задача', { exact: true }).getByRole('button', { name: 'Изменить', exact: true }).click();
  const press = page.getByRole('button', { name: 'Построить проекцию на чертеже' });
  await expect(press).toBeEnabled();
  await press.click();
  await expect(press).toBeDisabled();
  await expect(page.getByTestId('construction-from-task-hint')).toContainText('Уже на чертеже');
});
