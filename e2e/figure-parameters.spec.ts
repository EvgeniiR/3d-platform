import type { Locator, Page } from '@playwright/test';
import { openWorkPanel } from './helpers';
import { expect, test } from './fixtures';
import { openFigureEditor, openFigureRoute, openPointForm, useCoarsePointer, waitForScene, waitForStoredWork } from './helpers';

async function readStatement(page: Page, check: (statement: Locator) => Promise<void>): Promise<void> {
  await openWorkPanel(page, 'problem');
  const statement = page.getByRole('textbox', { name: 'Условие, связанное с фигурой', exact: true });
  await expect(statement).toBeVisible();
  await check(statement);
  await openWorkPanel(page, 'construction');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('a cube diagonal is the only given dimension and survives undo, reload, and an invalid draft', async ({ page }) => {
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('midpoint');
  await page.getByLabel('Первая точка', { exact: true }).selectOption('A');
  await page.getByLabel('Вторая точка', { exact: true }).selectOption('B');
  await page.getByRole('button', { name: 'Добавить точку', exact: true }).click();

  await openFigureEditor(page);
  const givens = page.getByLabel('Куб задан', { exact: true });
  await givens.selectOption('face-diagonal');
  const diagonal = page.getByLabel('Диагональ грани', { exact: true });
  await expect(diagonal).toHaveValue(/^4\*?(?:√2|sqrt\(2\))$/);
  await expect(page.getByLabel('Длина ребра', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Это другая фигура', exact: true })).toHaveCount(0);

  await page.getByLabel('История изменений').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(givens).toHaveValue('edge');
  await expect(page.getByLabel('Длина ребра', { exact: true })).toHaveValue('4');
  await page.getByLabel('История изменений').getByRole('button', { name: 'Вернуть', exact: true }).click();
  await expect(givens).toHaveValue('face-diagonal');

  await diagonal.fill('6*sqrt(2)');
  await expect(page.getByLabel('x вершины B', { exact: true })).toHaveValue('6');
  await diagonal.fill('sqrt(');
  await expect(diagonal).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.figure-parameters__values .field__error')).toContainText(/скоб|выраж|числ/i);
  await expect(page.getByLabel('x вершины B', { exact: true })).toHaveValue('6');
  await expect(
    page.getByText('На чертеже остаётся последняя построенная фигура. Исправьте данные, чтобы перестроить её.', { exact: true }),
  ).toBeVisible();

  await openFigureRoute(page, 'overview');
  const summary = page.locator('.figure-summary__facts').first();
  await expect(summary).toContainText('диагональ грани');
  await expect(summary.locator('dd')).toContainText('6*sqrt(2)');
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);

  await waitForStoredWork(page);
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);
  await openFigureEditor(page);
  await expect(givens).toHaveValue('face-diagonal');
  await expect(diagonal).toHaveValue('6*sqrt(2)');
  await expect(diagonal).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('x вершины B', { exact: true })).toHaveValue('6');
});

test('pyramid radii and apothem stay separate from coordinate placement and malformed input', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('pyramid');
  await page.getByLabel('Основание задано', { exact: true }).selectOption('circumradius');
  await page.getByLabel('Вершина задана', { exact: true }).selectOption('apothem');
  const radius = page.getByLabel('Радиус описанной окружности основания', { exact: true });
  await radius.fill('sqrt(2)');
  const apothem = page.getByLabel('Апофема', { exact: true });
  await apothem.fill('sqrt(17)');
  await expect(page.getByLabel('z вершины S', { exact: true })).toHaveValue('4');
  await expect(page.getByLabel('Сторона основания', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Высота', { exact: true })).toHaveCount(0);
  await expect(page.locator('.figure-parameters__coordinates').getByLabel('Начало координат')).toHaveValue('center');

  for (const control of [
    radius,
    apothem,
    page.getByLabel('Основание задано', { exact: true }),
    page.getByLabel('Вершина задана', { exact: true }),
  ]) {
    const bounds = await control.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(40);
    expect(bounds?.width).toBeGreaterThanOrEqual(40);
  }

  await apothem.fill('0');
  await expect(apothem).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.figure-parameters__values .field__error')).toContainText('нужно положительное число');
  await expect(page.getByLabel('z вершины S', { exact: true })).toHaveValue('4');
  await apothem.fill('sqrt(17)');
  await expect(apothem).not.toHaveAttribute('aria-invalid', 'true');
  await waitForStoredWork(page);
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await openFigureEditor(page);
  await expect(page.getByLabel('Основание задано', { exact: true })).toHaveValue('circumradius');
  await expect(page.getByLabel('Вершина задана', { exact: true })).toHaveValue('apothem');
  await expect(page.getByLabel('z вершины S', { exact: true })).toHaveValue('4');
});

test('a triangular prism keeps only its three stated base sides and recovers from a degenerate triangle', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('general-prism');
  await page.getByLabel('AB', { exact: true }).fill('3');
  await page.getByLabel('AC', { exact: true }).fill('4');
  await page.getByLabel('∠BAC', { exact: true }).selectOption('90');
  await page.getByLabel('Высота', { exact: true }).fill('2');
  await page.getByLabel('Вершина A₁ проектируется в', { exact: true }).selectOption('A');
  await page.getByLabel('Основание задано', { exact: true }).selectOption('sss');
  const thirdSide = page.getByLabel('BC', { exact: true });
  await expect(thirdSide).toHaveValue('5');
  await expect(page.getByLabel('∠BAC', { exact: true })).toHaveCount(0);
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/AB\s*=\s*3/);
    await expect(statement).toContainText(/AC\s*=\s*4/);
    await expect(statement).toContainText(/BC\s*=\s*5/);
    await expect(statement).not.toContainText('∠BAC');
  });

  await thirdSide.fill('7');
  await expect(page.locator('.column--left .callout--error')).toContainText('строгим неравенствам треугольника');
  await expect(thirdSide).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('x вершины C', { exact: true })).toHaveValue('0');
  await expect(page.getByLabel('y вершины C', { exact: true })).toHaveValue('4');
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/BC\s*=\s*5/);
  });
  await thirdSide.fill('5');
  await expect(page.locator('.column--left .callout--error')).toHaveCount(0);

  await waitForStoredWork(page);
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/BC\s*=\s*5/);
  });
  await openFigureEditor(page);
  await expect(page.getByLabel('Основание задано', { exact: true })).toHaveValue('sss');
  await expect(thirdSide).toHaveValue('5');
  await expect(page.getByLabel('z вершины A₁', { exact: true })).toHaveValue('2');
});

test('renamed vertices stay visible in parameter labels and projection givens after mode changes and reload', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('general-prism');
  await page.getByRole('textbox', { name: 'Имя вершины A', exact: true }).fill('X');
  await page.getByRole('textbox', { name: 'Имя вершины A1', exact: true }).fill('Y');
  await expect(page.getByLabel('XB', { exact: true })).toHaveValue('4');
  await expect(page.getByLabel('XC', { exact: true })).toHaveValue('3');
  await expect(page.getByLabel('∠BXC', { exact: true })).toHaveValue('60');
  const projection = page.getByLabel('Вершина Y проектируется в', { exact: true });
  await projection.selectOption('mid-AB');
  await expect(projection.locator('option:checked')).toContainText('XB');
  await page.getByLabel('Основание задано', { exact: true }).selectOption('sss');
  await expect(page.getByLabel('BC', { exact: true })).toBeVisible();
  await expect(page.getByLabel('∠BXC', { exact: true })).toHaveCount(0);
  await page.getByLabel('Положение верхней вершины задано', { exact: true }).selectOption('lateral-edge');
  await expect(page.getByLabel('XY', { exact: true })).toBeVisible();
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/XB\s*=/);
    await expect(statement).toContainText(/XC\s*=/);
    await expect(statement).toContainText(/XY\s*=/);
    await expect(statement).toContainText('вершина Y проектируется в середину XB');
    await expect(statement).not.toContainText(/\bAB\s*=/);
  });
  await waitForStoredWork(page);
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await openFigureEditor(page);
  await expect(page.getByLabel('XB', { exact: true })).toHaveValue('4');
  await expect(page.getByLabel('XY', { exact: true })).toBeVisible();
  await expect(projection.locator('option:checked')).toContainText('XB');
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText('вершина Y проектируется в середину XB');
  });
});

test('repairing a refused prism height confirms a pending side-count change before removing constructions', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('prism');
  await openPointForm(page);
  await page.getByLabel('Первая точка', { exact: true }).selectOption('A');
  await page.getByLabel('Вторая точка', { exact: true }).selectOption('B');
  await page.getByRole('button', { name: 'Добавить точку', exact: true }).click();
  await openFigureEditor(page);
  const height = page.getByLabel('Боковое ребро', { exact: true });
  await height.fill('0');
  await page.getByLabel('Сторон в основании', { exact: true }).selectOption('6');
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);
  await height.fill('5');
  const confirmation = page.getByRole('dialog', { name: 'Это другая фигура', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Оставить как есть', exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(height).toHaveValue('0');
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);

  await height.fill('5');
  await confirmation.getByRole('button', { name: 'Собрать заново', exact: true }).click();
  await expect(page.locator('.coords tbody tr')).toHaveCount(12);
  await openFigureRoute(page, 'overview');
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(0);
  await page.getByLabel('История изменений').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);
  await openFigureEditor(page);
  await expect(page.getByLabel('Сторон в основании', { exact: true })).toHaveValue('4');
  await expect(height).toHaveValue('5');
  await expect(page.locator('.column--left .callout--error')).toHaveCount(0);
});

test('six tetrahedron edges replace the apex projection givens and recover from incompatible distances', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('general-tetrahedron');
  await page.getByLabel('AB', { exact: true }).fill('3');
  await page.getByLabel('AC', { exact: true }).fill('4');
  await page.getByLabel('∠BAC', { exact: true }).selectOption('90');
  await page.getByLabel('Высота', { exact: true }).fill('2');
  await page.getByLabel('Вершина D проектируется в', { exact: true }).selectOption('A');
  await page.getByLabel('Тетраэдр задан', { exact: true }).selectOption('six-edges');
  for (const edge of ['AB', 'AC', 'BC', 'AD', 'BD', 'CD']) await expect(page.getByLabel(edge, { exact: true })).toBeVisible();
  await expect(page.getByLabel('Высота', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Вершина D проектируется в', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Положение верхней вершины задано', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('z вершины D', { exact: true })).toHaveValue('2');
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/AD\s*=\s*2/);
    await expect(statement).toContainText('BD');
    await expect(statement).toContainText('CD');
    await expect(statement).not.toContainText(/высота|проектируется|∠BAC/i);
  });

  const edge = page.getByLabel('AD', { exact: true });
  await edge.fill('1/10');
  await expect(page.locator('.column--left .callout--error')).toBeVisible();
  await expect(edge).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('z вершины D', { exact: true })).toHaveValue('2');
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/AD\s*=\s*2/);
  });
  await edge.fill('2');
  await expect(page.locator('.column--left .callout--error')).toHaveCount(0);

  await waitForStoredWork(page);
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/AD\s*=\s*2/);
  });
  await openFigureEditor(page);
  await expect(page.getByLabel('Тетраэдр задан', { exact: true })).toHaveValue('six-edges');
  await expect(page.getByLabel('z вершины D', { exact: true })).toHaveValue('2');
});

test('a trapezoid prism changes between height, leg, and angle data with explicit recovery', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('trapezoid-prism');
  await expect(page.getByLabel('Высота трапеции', { exact: true })).toHaveValue('3');
  await expect(page.getByLabel('Высота призмы', { exact: true })).toHaveValue('5');
  const givens = page.getByLabel('Трапеция задана', { exact: true });
  await givens.selectOption('leg');
  const leg = page.getByLabel('AD = BC', { exact: true });
  await expect(leg).toHaveValue(/^(?:√13|sqrt\(13\))$/);
  await expect(page.getByLabel('Высота трапеции', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('y вершины C', { exact: true })).toHaveValue('3');
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/AD\s*=\s*BC/);
    await expect(statement).not.toContainText('высота трапеции');
  });

  await leg.fill('2');
  await expect(page.locator('.column--left .callout--error')).toContainText('больше половины разности оснований');
  await expect(leg).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('y вершины C', { exact: true })).toHaveValue('3');
  await leg.fill('sqrt(13)');
  await expect(page.locator('.column--left .callout--error')).toHaveCount(0);

  // atan(3/2) is not one of the supported exact angle choices. The selector
  // asks for an explicit new angle instead of silently replacing the trapezoid.
  await givens.selectOption('angle');
  const angle = page.getByLabel('∠BAD', { exact: true });
  await expect(angle).toHaveValue('');
  await expect(angle).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.column--left .callout--error')).toContainText('Введите новые исходные данные');
  await expect(page.getByLabel('y вершины C', { exact: true })).toHaveValue('3');
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/AD\s*=\s*BC/);
  });
  await angle.selectOption('45');
  await expect(page.locator('.column--left .callout--error')).toHaveCount(0);
  await expect(page.getByLabel('y вершины C', { exact: true })).toHaveValue('2');
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/∠BAD\s*=\s*45°/);
    await expect(statement).not.toContainText(/AD\s*=\s*BC/);
  });

  await waitForStoredWork(page);
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/∠BAD\s*=\s*45°/);
  });
  await openFigureEditor(page);
  await expect(givens).toHaveValue('angle');
  await expect(angle).toHaveValue('45');
  await expect(page.getByLabel('y вершины C', { exact: true })).toHaveValue('2');
});

test.describe('touch parameter choices', () => {
  test.use({ hasTouch: true });

  test('the figure editor and mode selectors remain available with a coarse pointer', async ({ page }) => {
    await useCoarsePointer(page);
    await page.locator('.figure-overview').getByRole('button', { name: 'Изменить фигуру', exact: true }).tap();
    const givens = page.getByLabel('Куб задан', { exact: true });
    const bounds = await givens.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(48);
    expect(bounds?.width).toBeGreaterThanOrEqual(48);
    await givens.selectOption('space-diagonal');
    const diagonal = page.getByLabel('Диагональ куба', { exact: true });
    await expect(diagonal).toBeVisible();
    await expect(page.getByLabel('Длина ребра', { exact: true })).toHaveCount(0);
    expect((await diagonal.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    await page.locator('.column--left .context-panel__head').getByRole('button', { name: 'Обзор фигуры', exact: true }).tap();
    await expect(page.locator('.figure-summary__facts').first()).toContainText('диагональ куба');
  });
});

test('a parallelogram diagonal defines an obtuse base and asks for an explicit unsupported inverse angle', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('parallelepiped');
  await page.getByLabel('AB', { exact: true }).fill('4');
  await page.getByLabel('AD', { exact: true }).fill('3');
  await page.getByLabel('∠BAD', { exact: true }).selectOption('90');
  const mode = page.getByLabel('Основание задано', { exact: true });
  await mode.selectOption('diagonal');
  const diagonal = page.getByLabel('AC', { exact: true });
  await expect(diagonal).toHaveValue('5');
  await expect(page.getByLabel('∠BAD', { exact: true })).toHaveCount(0);
  await diagonal.fill('3');
  await expect(page.getByLabel('x вершины D', { exact: true })).toHaveValue(/^[-−]2$/);
  await expect(page.getByLabel('y вершины D', { exact: true })).toHaveValue(/^(?:√5|sqrt\(5\))$/);
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/AC\s*=\s*3/);
    await expect(statement).not.toContainText('∠BAD');
  });
  await diagonal.fill('1');
  await expect(page.locator('.column--left .callout--error')).toBeVisible();
  await expect(page.getByLabel('x вершины D', { exact: true })).toHaveValue(/^[-−]2$/);
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/AC\s*=\s*3/);
  });
  await diagonal.fill('3');
  await page.getByRole('textbox', { name: 'Имя вершины A', exact: true }).fill('X');
  await expect(page.getByLabel('XC', { exact: true })).toHaveValue('3');
  await waitForStoredWork(page);
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await openFigureEditor(page);
  await expect(mode).toHaveValue('diagonal');
  await expect(page.getByLabel('XC', { exact: true })).toHaveValue('3');
  await mode.selectOption('sas');
  const angle = page.getByLabel('∠BXD', { exact: true });
  await expect(angle).toHaveValue('');
  await expect(angle).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('x вершины D', { exact: true })).toHaveValue(/^[-−]2$/);
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/XC\s*=\s*3/);
  });
  await angle.selectOption('120');
  await expect(page.locator('.column--left .callout--error')).toHaveCount(0);
  await readStatement(page, async (statement) => {
    await expect(statement).toContainText(/∠BXD\s*=\s*120°/);
  });
});

test('restoring a figure with a deleted native vertex never promotes an auxiliary point', async ({ page }) => {
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('midpoint');
  await page.getByLabel('Первая точка', { exact: true }).selectOption('A');
  await page.getByLabel('Вторая точка', { exact: true }).selectOption('B');
  await page.getByRole('button', { name: 'Добавить точку', exact: true }).click();
  await openFigureEditor(page);
  await page.getByRole('button', { name: 'Удалить вершину A₁', exact: true }).click();
  await expect(page.locator('.coords tbody tr')).toHaveCount(7);
  const edge = page.getByLabel('Длина ребра', { exact: true });
  await edge.fill('5');
  const confirmation = page.getByRole('dialog', { name: 'Это другая фигура', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Оставить как есть', exact: true }).click();
  await expect(page.locator('.coords tbody tr')).toHaveCount(7);
  await edge.fill('5');
  await confirmation.getByRole('button', { name: 'Собрать заново', exact: true }).click();
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);
  await expect(page.getByLabel('x вершины B', { exact: true })).toHaveValue('5');
  await openFigureRoute(page, 'overview');
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(0);
  await page.getByLabel('История изменений').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);
  await openFigureEditor(page);
  await expect(page.locator('.coords tbody tr')).toHaveCount(7);
  await waitForStoredWork(page);
  await page.reload();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);
  await openFigureEditor(page);
  await expect(page.locator('.coords tbody tr')).toHaveCount(7);
});

test('a cube edge from volume uses cubic units, rejects an unsupported root, and survives history and reload', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Единица длины', { exact: true }).selectOption('unit:cm');
  await openFigureEditor(page);
  const definition = page.getByLabel('Фигура задана', { exact: true });
  await definition.selectOption('a');
  const volume = page.getByLabel('Объём, см³', { exact: true });
  await expect(volume).toHaveValue('64');
  await expect(page.getByLabel('Длина ребра, см', { exact: true })).toHaveCount(0);
  await volume.fill('125');
  await expect(page.getByLabel('x вершины B', { exact: true })).toHaveValue('5');
  await page.getByLabel('История изменений').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(volume).toHaveValue('64');
  await page.getByLabel('История изменений').getByRole('button', { name: 'Вернуть', exact: true }).click();
  await expect(volume).toHaveValue('125');
  await volume.fill('2');
  await expect(page.locator('.column--left .callout--error')).toContainText('точный кубический корень пока не поддерживается');
  await expect(page.getByLabel('x вершины B', { exact: true })).toHaveValue('5');
  await openFigureRoute(page, 'overview');
  await expect(page.locator('.figure-summary__facts').first()).toContainText('125 см³');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openFigureEditor(page);
  await expect(definition).toHaveValue('a');
  await expect(volume).toHaveValue('125');
  await expect(page.getByLabel('x вершины B', { exact: true })).toHaveValue('5');
});
