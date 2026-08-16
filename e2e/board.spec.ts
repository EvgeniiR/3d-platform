import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { canvas, displaySwitch, findPointSpot, touchDrag, vertexInputs, waitForScene } from './helpers';

/**
 * Площадкой пользуются с интерактивной доски и без клавиатуры, поэтому здесь
 * проверяется именно это: координаты видно без наведения, точку можно взять пальцем,
 * а отмена доступна кнопкой на экране.
 */

test.use({ hasTouch: true });

async function dragByFinger(page: Page, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  await touchDrag(page, from, dx, dy);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('отрезки расположены перед дополнительными точками', async ({ page }) => {
  const titles = await page
    .locator('.column--left .section__title, .column--left .section__toggle')
    .allTextContents();
  // Порядок разделов — от фигуры к тому, что на ней строят: сначала само тело и его
  // вершины, потом построения поверх них.
  expect(titles).toEqual([
    'Многогранник', 'Вершины', 'Отрезки', 'Окружности', 'Круглые тела', 'Дополнительные точки',
  ]);
});

test('переключатель показывает координаты у каждой точки', async ({ page }) => {
  const shown = page.locator('.viewport-labels .scene-label__coords:not([hidden])');
  await expect(shown).toHaveCount(0);

  await (await displaySwitch(page, 'координаты')).click();
  await expect(shown).toHaveCount(8);
  // Записаны точно, как в таблице: скобки, точка с запятой, дроби вместо приближений.
  await expect(shown.first()).toHaveText(/^\(-?[\d/√−]+; -?[\d/√−]+; -?[\d/√−]+\)$/);

  await (await displaySwitch(page, 'координаты')).click();
  await expect(shown).toHaveCount(0);
});

test('наведение показывает координаты в углу сцены', async ({ page }) => {
  const readout = page.getByTestId('point-readout');
  await expect(readout).toBeHidden();

  await page.getByRole('button', { name: 'Двигать точки' }).click();
  await findPointSpot(page, 'A');

  await expect(readout).toContainText('A');
  await expect(readout).toContainText('(0; 0; 0)');
});

test('точку можно взять пальцем, а координаты видно и после отпускания', async ({ page }) => {
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  await page.getByRole('button', { name: 'вверх и вниз' }).click();

  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  const before = await vertexInputs(page).evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLInputElement).value),
  );

  await dragByFinger(page, { x: box.x + box.width * spot[0], y: box.y + box.height * spot[1] }, 0, -90);

  const after = await vertexInputs(page).evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLInputElement).value),
  );
  expect(after).not.toEqual(before);
  // У пальца нет наведения, поэтому показ координат остаётся после того, как точку отпустили.
  await expect(page.getByTestId('point-readout')).toContainText('A');
});

test('палец берёт вершину, промахнувшись мимо неё на полтора десятка пикселей', async ({ page }) => {
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  const before = await vertexInputs(page).evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLInputElement).value),
  );

  // Мимо вершины на 18 px: раньше зона попадания была около 14 px по экрану,
  // и такой промах поворачивал сцену вместо переноса точки.
  await dragByFinger(
    page,
    { x: box.x + box.width * spot[0] + 18, y: box.y + box.height * spot[1] },
    0,
    -70,
  );

  await expect(page.getByTestId('point-readout')).toContainText('A');
  const after = await vertexInputs(page).evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLInputElement).value),
  );
  expect(after).not.toEqual(before);
});

test('снос пальцем за край канваса не даёт разрывного скачка', async ({ page }) => {
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');

  // Пятьдесят равных шагов вправо, далеко за край канваса: то же, что и мышью.
  await touchDrag(
    page,
    { x: box.x + box.width * spot[0], y: box.y + box.height * spot[1] },
    600,
    0,
    50,
  );

  const after = await vertexInputs(page).evaluateAll((nodes) =>
    nodes.map((node) => Number((node as HTMLInputElement).value)).filter((value) => Number.isFinite(value)),
  );
  // Куб занимает четыре единицы: точка ушла, но осталась в разумных пределах.
  expect(Math.max(...after.map(Math.abs))).toBeLessThan(40);

  // И весь снос по-прежнему отменяется одним нажатием.
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('button', { name: 'Отменить' })).toBeDisabled();
});

test('тап пальцем по грани ставит точку, хотя палец и дрожит', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  const toggle = page.getByRole('button', { name: 'Дополнительные точки' });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  const from = { x: box.x + box.width * 0.45, y: box.y + box.height * 0.45 };

  // Восемь пикселей — обычное дрожание пальца на доске. С мышиным порогом такой тап
  // уходил в поворот камеры и не делал ничего.
  await dragByFinger(page, from, 6, 5);

  await expect(page.getByTestId('point-def')).toHaveCount(1);
});

test('отменить и вернуть можно кнопками на экране', async ({ page }) => {
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const undo = page.getByRole('button', { name: 'Отменить' });
  const redo = page.getByRole('button', { name: 'Вернуть' });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();

  const before = await vertexInputs(page).evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLInputElement).value),
  );
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  await dragByFinger(page, { x: box.x + box.width * spot[0], y: box.y + box.height * spot[1] }, 70, 40);

  await expect(undo).toBeEnabled();
  await undo.click();
  expect(
    await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value)),
  ).toEqual(before);

  await expect(redo).toBeEnabled();
  await redo.click();
  expect(
    await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value)),
  ).not.toEqual(before);
});
