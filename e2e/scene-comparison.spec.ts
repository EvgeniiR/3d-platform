import type { Locator, Page } from '@playwright/test';
import { createInitialState, reducer, type AppState } from '../src/app/store';
import { planPolygon } from '../src/model/polygons';
import { resolvedPolyhedraOf, withPolyhedron } from '../src/model/polyhedra';
import { resolveScene } from '../src/model/resolveScene';
import { faceName } from '../src/model/sceneNames';
import { expect, test } from './fixtures';
import { inspectorAction, openDocumentState, openObjectCatalog, waitForScene } from './helpers';

const cube = (): AppState => reducer(createInitialState(), { type: 'set-template-param', key: 'a', value: '4' });
const inspector = (page: Page): Locator => page.locator('.column--left .object-inspector:visible');
const operation = (page: Page): Locator => page.locator('.column--left .construction-operation');

async function open(page: Page, state: AppState): Promise<void> {
  await page.goto('/');
  await waitForScene(page);
  await openDocumentState(page, state);
  await openObjectCatalog(page);
}

async function choicesByName(page: Page): Promise<Locator> {
  await operation(page).getByRole('button', { name: 'Выбрать по имени', exact: true }).click();
  return operation(page).locator('.construction-operand-picker__options').getByRole('button');
}

function row(page: Page, label: string): Locator {
  return inspector(page)
    .getByTestId('measure-row')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('dd');
}

async function revealRatio(page: Page, expected: string): Promise<void> {
  const reveal = inspector(page).getByRole('button', { name: 'Показать отношение объёмов', exact: true });
  await expect(row(page, 'Отношение объёмов')).toHaveCount(0);
  await expect(reveal).toHaveAttribute('aria-expanded', 'false');
  await reveal.click();
  await expect(row(page, 'Отношение объёмов')).toHaveText(expected);
}

test('a quarter cut compares its two solids in either selected order and starts from the figure card', async ({ page }) => {
  let state = reducer(cube(), { type: 'add-section', plane: { refs: ['A', 'B', 'C'] } });
  state = reducer(state, { type: 'set-section-shift', id: state.scene.sections[0].id, shift: '1/4' });
  await open(page, state);
  await page.getByTestId('section-row').click();
  await (await inspectorAction(page, 'Построить два многогранника по разные стороны от плоскости')).click();
  await expect(inspector(page)).toHaveAttribute('data-inspects', 'polyhedron');

  const compare = await inspectorAction(page, 'Сравнить объёмы…');
  expect((await compare.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await compare.click();
  const firstChoices = await choicesByName(page);
  await expect(firstChoices).toHaveCount(2);
  await firstChoices.last().click();
  await revealRatio(page, '1/3');
  await expect(row(page, 'Первый объём')).toHaveText('16');
  await expect(row(page, 'Второй объём')).toHaveText('48');

  await openObjectCatalog(page);
  await page.getByTestId('polyhedron-row').nth(1).click();
  await (await inspectorAction(page, 'Сравнить объёмы…')).click();
  await (await choicesByName(page)).last().click();
  await revealRatio(page, '3');

  await openObjectCatalog(page);
  await page.locator('.figure-overview').getByRole('button', { name: 'Сравнить объёмы…', exact: true }).click();
  await expect(operation(page).getByText('Основной многогранник', { exact: true })).toBeVisible();
  await (await choicesByName(page)).first().click();
  await revealRatio(page, '4');
});

test('two faces of one tetrahedron reveal the two altitude products together', async ({ page }) => {
  const state = cube();
  const scene = withPolyhedron(state.scene, ['A', 'B', 'D', 'A1']);
  const body = resolvedPolyhedraOf(scene)[0];
  const faceLabel = (absent: string): string => faceName(scene, body.faces.find((face) => !face.ids.includes(absent))!.ids);
  const first = faceLabel('A1');
  const second = faceLabel('A');
  await open(page, { ...state, scene });
  await page.getByTestId('polyhedron-row').click();
  await inspector(page).getByRole('button', { name: 'Грани многогранника', exact: true }).click();
  await inspector(page)
    .getByRole('button', { name: new RegExp(`^грань ${first} `, 'i') })
    .click();
  await (await inspectorAction(page, 'Сравнить произведения площадей оснований на высоты…')).click();
  const choices = await choicesByName(page);
  await expect(choices).toHaveCount(3);
  await choices.filter({ hasText: new RegExp(`^грань ${second} `, 'i') }).click();

  const reveal = inspector(page).getByRole('button', { name: 'Показать площади оснований и высоты', exact: true });
  await expect(row(page, 'S₁·h₁')).toHaveCount(0);
  await reveal.click();
  await expect(row(page, 'Первая площадь основания')).toHaveText('8');
  await expect(row(page, 'Вторая площадь основания')).toHaveText('8√3');
  await expect(row(page, 'S₁·h₁')).toHaveText('32');
  await expect(row(page, 'S₂·h₂')).toHaveText('32');
  await expect(row(page, 'Отношение S₁·h₁ / S₂·h₂')).toHaveText('1');
});

test('an authored polygon can compare its area with a face through the ordinary inspector', async ({ page }) => {
  const state = cube();
  const polygon = planPolygon(state.scene, resolveScene(state.scene), ['A', 'B', 'D'], 'Lesson triangle');
  if (!polygon.ok) throw new Error(polygon.error);
  await open(page, { ...state, scene: polygon.scene });
  await page
    .getByTestId('polygon-row')
    .getByText(/Lesson triangle/)
    .click();
  await (await inspectorAction(page, 'Сравнить площади…')).click();
  const choices = await choicesByName(page);
  await choices.filter({ hasText: /^грань ABCD$/i }).click();
  await expect(row(page, 'Отношение площадей')).toHaveCount(0);
  await inspector(page).getByRole('button', { name: 'Показать отношение площадей', exact: true }).click();
  await expect(row(page, 'Отношение площадей')).toHaveText('1/2');
});
