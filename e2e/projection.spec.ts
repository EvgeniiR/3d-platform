import { expect, test } from '@playwright/test';
import { canvas, clickScene, pointDefs, sceneSwitch, SPOT, waitForScene } from './helpers';

/**
 * Выносной чертёж. Проверяется то, чего не видит модуль: что чертёж дошёл до экрана,
 * что смена базы его перестраивает и что щелчок по нему ставит ту же точку,
 * что и щелчок по фигуре.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

async function openProjection(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
}

/** Список выбора базы: грани и вершины. */
function basePicker(page: import('@playwright/test').Page) {
  return page.getByLabel('Относительно чего строить чертёж');
}

test('вид на грань куба — квадрат из четырёх сплошных линий', async ({ page }) => {
  await openProjection(page);

  // Из двенадцати рёбер четыре боковых сошлись в точки, а четыре верхних легли
  // ровно на нижние: остаётся квадрат, и ни одной пунктирной линии под ним.
  await expect(page.getByTestId('projection-edge')).toHaveCount(4);
  await expect(page.getByTestId('projection-hidden')).toHaveCount(0);

  // Куб со стороной 4: все подписанные длины — четвёрки.
  const lengths = await page.getByTestId('projection-length').allTextContents();
  expect(lengths.length).toBeGreaterThan(0);
  expect(new Set(lengths)).toEqual(new Set(['4']));

  // Углы квадрата прямые, и чертёж их такими и показывает.
  await expect(page.getByTestId('projection-right-angle')).toHaveCount(4);
});

test('взгляд из вершины даёт шестиугольник с тремя невидимыми рёбрами', async ({ page }) => {
  await openProjection(page);
  await basePicker(page).selectOption({ label: 'A' });

  // Смотрим вдоль диагонали AC₁: двенадцать рёбер, три из них закрыты телом.
  await expect(page.getByTestId('projection-hidden')).toHaveCount(3);
  await expect(page.getByTestId('projection-edge')).toHaveCount(9);

  // Глобальный режим относится и к выносному чертежу: геометрическая скрытость
  // остаётся известна, но по просьбе пользователя линии становятся сплошными.
  await expect(page.getByTestId('projection-hidden').locator('.proj-hidden')).toHaveCount(3);
  await sceneSwitch(page, 'пунктир').click();
  await expect(page.getByTestId('projection-hidden').locator('.proj-hidden')).toHaveCount(0);
});

test('положительный масштаб a применяется к координатам и размерным подписям', async ({ page }) => {
  const scale = page.locator('label.switch').filter({ hasText: 'Единица длины a' });
  await expect(scale.locator('input')).not.toBeChecked();
  await scale.click();
  await expect(scale.locator('input')).toBeChecked();
  await expect(page.locator('.coords thead')).toContainText('x/ay/az/a');

  await openProjection(page);
  const lengths = await page.getByTestId('projection-length').allTextContents();
  expect(new Set(lengths)).toEqual(new Set(['4a']));
  await expect(page.getByTestId('projection-height').first()).toHaveText('4a');

  // Масштаб — часть задачи, а не локальное состояние панели.
  await page.getByRole('button', { name: 'Ссылка' }).click();
  const url = page.url();
  await page.goto(url);
  await waitForScene(page);
  await expect(page.locator('label.switch').filter({ hasText: 'Единица длины a' }).locator('input')).toBeChecked();
});

test('щелчок по чертежу ставит точку на грани, как и щелчок по фигуре', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await openProjection(page);

  const box = await page.getByTestId('projection').boundingBox();
  if (!box) throw new Error('Чертёж не отрисован');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await expect(pointDefs(page)).toHaveCount(1);
  // Центр грани узнаётся отдельно и называется своим именем — та же привязка,
  // что и в 3D: чертёж не заводит своей математики.
  await expect(pointDefs(page).first()).toHaveText(/^центр [A-Z0-9]+$/);
});

test('точка с чертежа видна на фигуре, и наоборот', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await openProjection(page);
  await expect(page.getByTestId('projection')).toBeVisible();

  const labels = page.locator('.viewport-labels .scene-label');
  const labelsBefore = await labels.count();
  const box = await page.getByTestId('projection').boundingBox();
  if (!box) throw new Error('Чертёж не отрисован');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await expect(pointDefs(page)).toHaveCount(1);
  // Точка появилась и в 3D-сцене: подпись рисует уже сцена, а не чертёж.
  await expect(labels).toHaveCount(labelsBefore + 1);

  // Ставим в сцене — чертёж подхватывает.
  const before = await page.getByTestId('projection-name').count();
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(2);
  expect(await page.getByTestId('projection-name').count()).toBeGreaterThan(before);
});

test('рядом с фигурой чертёж меняется, а сцена остаётся на месте', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(sceneSwitch(page, 'фигура рядом').locator('input')).toBeChecked();
  await expect(canvas(page)).toBeVisible();
  await expect(page.getByTestId('net')).toBeVisible();

  // Один щелчок по ленте меняет только чертёж: сцена не мигает и не пропадает,
  // а подсветка ленты говорит правду о том, что сейчас на экране.
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(canvas(page)).toBeVisible();
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect(page.getByTestId('net')).toHaveCount(0);

  // Переключатель не сбросился сменой чертежа — скрытой памяти в ленте больше нет.
  await sceneSwitch(page, 'фигура рядом').click();
  await expect(canvas(page)).toHaveCount(0);
  await expect(page.getByTestId('projection')).toBeVisible();
});

test('при выбранной фигуре переключателя «фигура рядом» нет', async ({ page }) => {
  await expect(sceneSwitch(page, 'фигура рядом')).toHaveCount(0);
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(sceneSwitch(page, 'фигура рядом')).toHaveCount(1);
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(sceneSwitch(page, 'фигура рядом')).toHaveCount(0);
});

test('под курсором показано, что появится по щелчку', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await openProjection(page);
  await expect(page.getByTestId('projection-preview')).toHaveCount(0);

  const box = await page.getByTestId('projection').boundingBox();
  if (!box) throw new Error('Чертёж не отрисован');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // Та же функция, что и щелчок, — разойтись подсветка с делом не может.
  await expect(page.getByTestId('projection-preview')).toHaveCount(1);
  await expect(page.getByTestId('projection-preview')).toContainText(/центр/);
});

test('переключатель высот убирает подписи расстояний до плоскости', async ({ page }) => {
  await openProjection(page);
  // У куба верхнее основание поднято над плоскостью чертежа ровно на 4.
  await expect(page.getByTestId('projection-height').first()).toBeVisible();
  expect(await page.getByTestId('projection-height').first().textContent()).toBe('4');

  await page.locator('label.switch').filter({ hasText: 'высоты' }).click();
  await expect(page.getByTestId('projection-height')).toHaveCount(0);
});
