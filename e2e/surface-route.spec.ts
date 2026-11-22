import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  openFigureEditor,
  openFigureRoute,
  openObjectCatalog,
  openPointForm,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
} from './helpers';

test('a route across two faces unfolds straight and keeps its own length after reopening', async ({ page }, testInfo) => {
  const touch = testInfo.project.name === 'board';
  if (touch) await useCoarsePointer(page);
  const press = (locator: Locator) => (touch ? locator.tap() : locator.click());
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page);
  await page.getByLabel('Длина ребра', { exact: true }).fill('1');
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('face-center');

  const face = page.getByLabel('Грань для центра');
  for (const ids of ['A|B|C|D', 'A|A1|B|B1']) {
    const options = await face.locator('option').evaluateAll((elements) => elements.map((element) => (element as HTMLOptionElement).value));
    const value = options.find((option) => option.split('|').sort().join('|') === ids);
    expect(value).toBeTruthy();
    await face.selectOption(value!);
    await press(page.getByRole('button', { name: 'Добавить точку', exact: true }));
  }

  await openObjectCatalog(page);
  const faces = page.locator('[data-catalog-group="faces"]');
  await press(faces.getByRole('button', { name: 'Грани', exact: false }).first());
  await press(faces.getByText('ABCD', { exact: true }));
  await press(page.getByRole('button', { name: 'Построить маршрут по поверхности…', exact: true }));
  await expect(page.getByLabel('Грань начала маршрута', { exact: true })).toHaveValue('A|B|C|D');

  const submit = page.getByRole('button', { name: 'Построить маршрут', exact: true });
  await expect(submit).toBeDisabled();
  const field = (label: string) =>
    page.locator('.object-inspector:visible .field').filter({ has: page.getByLabel(label, { exact: true }) });
  const named = async (label: string, name: RegExp) => {
    const operand = field(label);
    await press(operand.getByRole('button', { name: 'По имени', exact: true }));
    await press(operand.getByRole('button', { name }));
  };
  await named('Начало маршрута', /^M$/);
  await named('Грань конца маршрута', /^AA₁B₁B$/);

  // Choose the last operand by tapping the exact mark on the figure's net.
  await press(page.getByRole('button', { name: 'Развёртка', exact: true }));
  await expect(page.getByTestId('net')).toBeVisible();
  await press(field('Конец маршрута').getByRole('button', { name: 'На чертеже', exact: true }));
  await press(page.getByTestId('net-point').and(page.locator('[data-point-id="N"]')).first());
  await expect(submit).toBeEnabled();
  await press(submit);

  await expect(page.locator('.net-panel [data-surface-route]')).toHaveCount(2);
  const measure = page.getByTestId('measure-row').filter({ hasText: 'Длина маршрута по двум граням' });
  await expect(measure).toHaveCount(0);
  await press(page.getByRole('button', { name: 'Показать длину маршрута', exact: true }));
  await expect(measure.locator('dd')).toHaveText('1');
  await expect(page.getByTestId('measure-row').filter({ hasText: 'Расстояние между концами в пространстве' }).locator('dd')).toHaveText(
    '√2/2',
  );
  await press(page.getByRole('button', { name: 'Показать развёртку маршрута', exact: true }));
  const net = page.getByTestId('surface-route-net');
  await expect(net).toBeVisible();
  await expect(net.locator('polygon')).toHaveCount(2);
  const collinear = await page.getByTestId('surface-route-net-path').evaluate((element) => {
    const path = (element as SVGPolylineElement).points;
    const [a, c, b] = Array.from({ length: path.numberOfItems }, (_, index) => path.getItem(index));
    return (c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x);
  });
  expect(collinear).toBeCloseTo(0, 6);

  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await press(page.getByTestId('point-row').filter({ hasText: 'точка маршрута M–N' }));
  await expect(measure).toHaveCount(0);
  await press(page.getByRole('button', { name: 'Показать длину маршрута', exact: true }));
  await expect(measure.locator('dd')).toHaveText('1');
  await openFigureRoute(page, 'overview');
});
