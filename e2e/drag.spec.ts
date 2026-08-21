import { expect, test } from './fixtures';
import {
  ON_FACE_SNAPPED,
  SPOT,
  addPointByCoords,
  canvas,
  clickScene,
  dragScene,
  findPointSpot,
  nextFrames,
  openObjectCatalog,
  openFigureEditor,
  pointDefs,
  vertexInputs,
  waitForScene,
} from './helpers';

/**
 * Перетаскивание проверяется только здесь: рейкаст по плоскости сноса и захват
 * указателя модульным тестам не видны. Сама арифметика перевода места в определение
 * закрыта тестами в src/model/drag.test.ts, поэтому тут проверяются инварианты —
 * что точка сдвинулась, осталась на узлах сетки и вернулась по отмене.
 */

/** Значения полей таблицы вершин. */
function coordValues(page: import('@playwright/test').Page): Promise<string[]> {
  return vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page);
});

test('точку на грани можно протащить, и она остаётся точкой на грани', async ({ page }) => {
  await openObjectCatalog(page);
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  const before = await pointDefs(page).first().textContent();

  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0] + 0.06, spot[1] - 0.08]);

  // Вид определения не меняется — только числа, и те по-прежнему кратны четверти.
  await expect(pointDefs(page).first()).toHaveText(ON_FACE_SNAPPED);
  expect(await pointDefs(page).first().textContent()).not.toBe(before);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('Ctrl+Z возвращает точку на прежнее место одним нажатием', async ({ page }) => {
  await openObjectCatalog(page);
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  const before = await pointDefs(page).first().textContent();

  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0] + 0.06, spot[1] - 0.08]);
  expect(await pointDefs(page).first().textContent()).not.toBe(before);

  await page.keyboard.press('Control+z');
  await expect(pointDefs(page).first()).toHaveText(before ?? '');
});

test('вершина едет по узлам сетки, и отмена возвращает её', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const before = await coordValues(page);

  const spot = await findPointSpot(page, 'A');
  await dragScene(page, spot, [spot[0] + 0.09, spot[1] + 0.05]);

  const after = await coordValues(page);
  const changed = after.filter((value, index) => value !== before[index]);
  expect(changed.length).toBeGreaterThan(0);
  // Точное число зависит от проекции, а вот кратность половине — нет.
  for (const value of changed) expect(value).toMatch(/^-?\d+(\/2)?$/);

  // Правка вершины разводит фигуру с заготовкой, и панель об этом предупреждает.
  await expect(page.locator('.callout--warning').filter({ hasText: 'вручную' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вернуть заготовку' })).toBeVisible();

  // Диагональный перенос уводит вершину из плоскостей боковых граней. Грани и рёбра
  // считаются по вершинам, поэтому фигура остаётся целой: ни ошибки, ни пропавшего
  // каркаса — вместо погнутого четырёхугольника получаются треугольники.
  await expect(page.locator('.callout--error')).toBeHidden();
  await expect(page.locator('.center-status .status--error')).toBeHidden();

  await page.getByRole('button', { name: 'Отменить' }).click();
  expect(await coordValues(page)).toEqual(before);
});

/**
 * Путь назад стоит там же, где сказано о беде. Раньше единственная кнопка возврата
 * жила в левой панели ниже таблицы координат, за сгибом, и учитель, сломавший фигуру
 * движением мыши, до неё не добирался.
 */
test('полоса под сценой называет причину и возвращает фигуру одной кнопкой', async ({ page }) => {
  const before = await coordValues(page);
  await page.getByLabel('x вершины B', { exact: true }).fill('2+');

  const strip = page.locator('.center-status');
  await expect(strip.locator('.status--error')).toContainText('Координаты точки B');

  await strip.getByRole('button', { name: 'Вернуть как было' }).click();
  expect(await coordValues(page)).toEqual(before);
  await expect(strip.locator('.status--error')).toBeHidden();
});

test('перенос по высоте включается кнопкой, без клавиатуры', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  await page.getByRole('button', { name: 'вверх и вниз' }).click();
  const before = await coordValues(page);

  const spot = await findPointSpot(page, 'A');
  await dragScene(page, spot, [spot[0], spot[1] - 0.12]);

  const after = await coordValues(page);
  const changed = after.map((value, index) => (value === before[index] ? -1 : index)).filter((index) => index >= 0);
  expect(changed.length).toBeGreaterThan(0);
  // В строке таблицы четыре поля: имя, x, y, z. Меняться должно только последнее.
  for (const index of changed) expect(index % 4).toBe(3);
});

/**
 * Координаты вершин числами. Нечисловые ячейки (имя вершины, точное выражение)
 * становятся null, но сохраняют своё место: иначе выборки разной длины не сравнить.
 */
async function coordNumbers(page: import('@playwright/test').Page): Promise<(number | null)[]> {
  const values = await coordValues(page);
  return values.map((value) => (value !== '' && Number.isFinite(Number(value)) ? Number(value) : null));
}

function finite(values: (number | null)[]): number[] {
  return values.filter((value): value is number => value !== null);
}

test('снос за край канваса не даёт разрывного скачка', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');

  const spot = await findPointSpot(page, 'A');
  await page.mouse.move(box.x + box.width * spot[0], box.y + box.height * spot[1]);
  await page.mouse.down();

  // Пятьдесят равных шагов вправо, последние — далеко за краем канваса. Каждый шаг
  // одинаков по экрану, поэтому и в мире они обязаны оставаться соизмеримыми.
  const samples: (number | null)[][] = [];
  for (let step = 1; step <= 50; step += 1) {
    await page.mouse.move(box.x + box.width * spot[0] + step * 12, box.y + box.height * spot[1]);
    if (step % 10 === 0) samples.push(await coordNumbers(page));
  }
  await page.mouse.up();
  await nextFrames(page, 3);

  // Куб занимает четыре единицы. Даже уехав за канвас, точка остаётся в разумных пределах.
  const final = finite(await coordNumbers(page));
  expect(Math.max(...final.map(Math.abs))).toBeLessThan(40);

  // Ни одно окно из десяти шагов не сдвигает координату скачком.
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const current = samples[index];
    for (let coordinate = 0; coordinate < current.length; coordinate += 1) {
      const from = previous[coordinate];
      const to = current[coordinate];
      if (from === null || to === null) continue;
      expect(Math.abs(to - from)).toBeLessThan(12);
    }
  }

  // Одно нажатие возвращает всё движение целиком.
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('button', { name: 'Отменить' })).toBeDisabled();
});

test('скользящий луч не начинает скрытый жест и объясняет отказ', async ({ page }) => {
  // Точка в середине куба: вид спереди наводит на неё луч почти параллельно
  // плоскости переноса, и один пиксель дрожания означал бы там десятки единиц.
  await openObjectCatalog(page);
  await addPointByCoords(page, '2', '2', '2');
  await expect(pointDefs(page)).toHaveCount(1);
  const before = await pointDefs(page).first().textContent();

  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  await page.getByRole('button', { name: 'спереди' }).click();
  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0] + 0.15, spot[1]]);

  await expect(pointDefs(page).first()).toHaveText(before ?? '');
  await expect(page.getByTestId('drag-status')).toBeVisible();

  // Скрытого шага истории жест тоже не оставил: одна отмена убирает саму точку.
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(pointDefs(page)).toHaveCount(0);
});

/*
 * Правило «камеру во время жеста не двигать» проверяется модульно —
 * src/scene/dragGuard.test.ts, refitDecision. Подпись вершины для этого не годится:
 * она отступает от центра сцены, а центр смещается вместе с уезжающей точкой,
 * то есть подпись двигалась бы и при полностью неподвижной камере.
 */

test('Escape посреди жеста возвращает точку на место', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  const before = await coordValues(page);

  const spot = await findPointSpot(page, 'A');
  await page.mouse.move(box.x + box.width * spot[0], box.y + box.height * spot[1]);
  await page.mouse.down();
  for (let step = 1; step <= 6; step += 1) {
    await page.mouse.move(box.x + box.width * spot[0] + step * 10, box.y + box.height * spot[1] + step * 6);
  }
  // Перенос отдаёт накопленный кадр раз в анимационный кадр — его и ждём.
  await nextFrames(page, 3);
  expect(await coordValues(page)).not.toEqual(before);

  await page.keyboard.press('Escape');
  await page.mouse.up();
  await nextFrames(page, 3);

  expect(await coordValues(page)).toEqual(before);
  await expect(page.getByRole('button', { name: 'Отменить' })).toBeDisabled();
});

test('вращение сцены с пустого места не двигает точки', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const before = await coordValues(page);

  // Угол канваса заведомо пуст: там начинается вращение камеры, а не перетаскивание.
  await dragScene(page, [0.06, 0.9], [0.3, 0.7]);

  expect(await coordValues(page)).toEqual(before);
  await expect(page.getByRole('button', { name: 'Отменить' })).toBeDisabled();
});
