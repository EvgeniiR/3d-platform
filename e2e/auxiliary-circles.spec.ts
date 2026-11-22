import type { Locator, Page } from '@playwright/test';
import { createInitialState, reducer, type AppState } from '../src/app/store';
import { addPoint, updateSection, withSection } from '../src/model/sceneObjects';
import { SPACE_TARGET, type Scene } from '../src/model/types';
import { expect, test } from './fixtures';
import { openCircleForm, openDocumentState, openObjectCatalog, pointDefs, waitForScene, waitForStoredWork } from './helpers';

type Coordinates = [name: string, x: number, y: number, z: number];
function withCoordinates(scene: Scene, points: Coordinates[]): Scene {
  return points.reduce(
    (current, [name, x, y, z]) =>
      addPoint(current, {
        name,
        role: 'aux',
        def: { kind: 'coords', x: String(x), y: String(y), z: String(z) },
      }).scene,
    scene,
  );
}

async function openFixture(page: Page, state: AppState): Promise<void> {
  await page.goto('/');
  await waitForScene(page);
  await openDocumentState(page, state);
}

function inspector(page: Page): Locator {
  return page.locator('.column--left .object-inspector');
}

async function openActions(scope: Locator, group: string): Promise<void> {
  const toggle = scope.locator('.panel-disclosure > button').filter({ hasText: new RegExp(`^${group}$`) });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

async function chooseLineByName(page: Page, line: string): Promise<void> {
  const operation = page.locator('.construction-operation');
  await operation.getByRole('button', { name: 'Выбрать по имени', exact: true }).click();
  await operation.getByRole('button', { name: new RegExp(line) }).click();
}

test('constructs a circumcircle and exact secant points inside the cube', async ({ page }) => {
  const state = reducer(createInitialState(), { type: 'set-template-param', key: 'a', value: '10' });
  const scene = withCoordinates(state.scene, [
    ['K', 6, 4, 3],
    ['L', 4, 6, 3],
    ['M', 2, 4, 3],
    ['P', 1, 5, 3],
    ['Q', 7, 5, 3],
  ]);
  await openFixture(page, reducer({ ...state, scene }, { type: 'add-segment', a: 'P', b: 'Q' }));
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption('three-point');
  await page.getByLabel('Первая точка окружности').selectOption('K');
  await page.getByLabel('Вторая точка окружности').selectOption('L');
  await page.getByLabel('Третья точка окружности').selectOption('M');
  await page.getByRole('button', { name: 'Построить окружность', exact: true }).click();

  await openObjectCatalog(page);
  await page.getByTestId('circle-row').getByText('окружность через точки K, L, M', { exact: true }).click();
  const circle = inspector(page);
  await expect(circle.getByTestId('measure-row')).toHaveCount(0);
  await openActions(circle, 'Точки и проекции');
  await circle.getByRole('button', { name: 'Построить точки пересечения с прямой…', exact: true }).click();
  await chooseLineByName(page, 'PQ');
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'пересечение прямой PQ и окружности' })).toHaveCount(2);
});

test('checks the center and the exact numeric radius in the circle form', async ({ page }) => {
  const state = createInitialState();
  const points = withCoordinates(state.scene, [
    ['K', 2, 2, 1],
    ['L', 3, 2, 1],
    ['M', 2, 3, 1],
    ['P', 2, 2, 2],
  ]);
  const scene = withSection(points, ['K', 'L', 'M'], SPACE_TARGET);
  const plane = scene.sections[0];
  await openFixture(page, { ...state, scene });
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption('center-radius');
  await page.getByLabel('Плоскость окружности').selectOption(`section:${plane.id}`);
  await page.getByLabel('Центр окружности').selectOption('P');
  const radius = page.getByLabel('Радиус окружности');
  const build = page.getByRole('button', { name: 'Построить окружность', exact: true });
  await radius.fill('2');
  await expect(page.getByText('Центр окружности должен лежать в выбранной плоскости', { exact: true })).toBeVisible();
  await expect(build).toBeDisabled();
  await page.getByLabel('Центр окружности').selectOption('K');
  await radius.fill('-1');
  await expect(page.getByText('Радиус окружности должен быть положительным', { exact: true })).toBeVisible();
  await expect(build).toBeDisabled();
  await radius.fill('2');
  await build.click();
  await openObjectCatalog(page);
  await expect(page.getByTestId('circle-row')).toContainText('окружность с центром K в плоскости α');
});

test('builds a diameter on a translated sphere section and keeps its disk after reopening', async ({ page }) => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
  state = reducer(state, { type: 'set-template-param', key: 'r', value: '5' });
  let scene = withCoordinates(state.scene, [
    ['K', 0, 0, 0],
    ['L', 1, 0, 0],
    ['M', 0, 1, 0],
    ['P', -6, 0, 3],
    ['Q', 6, 0, 3],
  ]);
  scene = withSection(scene, ['K', 'L', 'M'], scene.bodies[0].id);
  const sectionId = scene.sections[0].id;
  scene = updateSection(scene, sectionId, { shift: '3/10' });
  await openFixture(page, reducer({ ...state, scene }, { type: 'add-segment', a: 'P', b: 'Q' }));
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  await openActions(inspector(page), 'Прямые и отрезки');
  await inspector(page).getByRole('button', { name: 'Построить хорду сечения по прямой…', exact: true }).click();
  await chooseLineByName(page, 'PQ');
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'пересечение прямой PQ с окружностью сечения' })).toHaveCount(2);
  const segments = page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');
  await expect(segments).toHaveCount(2);
  await segments.filter({ hasNotText: 'PQ' }).click();
  await inspector(page).getByRole('button', { name: 'Показать размеры', exact: true }).click();
  await expect(inspector(page).getByTestId('measure-row').filter({ hasText: 'Длина' })).toContainText('8');

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(page.getByTestId('circle-row')).toHaveCount(0);
  await expect(pointDefs(page).filter({ hasText: 'пересечение прямой PQ с окружностью сечения' })).toHaveCount(2);
  await page.getByTestId('section-row').click();
  await inspector(page).getByRole('button', { name: 'Показать размеры', exact: true }).click();
  await expect(inspector(page).getByTestId('measure-row').filter({ hasText: 'Площадь' })).toContainText(/16\s*π/);
});
