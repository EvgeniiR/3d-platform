import { expect, test } from './fixtures';
import {
  canvas,
  chooseScale,
  clickScene,
  copyShareLink,
  displaySwitch,
  flatSwitch,
  faceSpot,
  pointDefs,
  sceneSwitch,
  touchCancel,
  touchDrag,
  viewBoxOf,
  waitForScene,
} from './helpers';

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
  await (await displaySwitch(page, 'пунктир')).click();
  await expect(page.getByTestId('projection-hidden').locator('.proj-hidden')).toHaveCount(0);
});

test('положительный масштаб a применяется к координатам и размерным подписям', async ({ page }) => {
  const scale = page.getByLabel('Единица длины');
  await expect(scale).toHaveValue('plain');
  await chooseScale(page, 'масштаб a');
  await expect(scale).toHaveValue('symbol');
  await expect(page.locator('.coords thead')).toContainText('x/ay/az/a');

  await openProjection(page);
  const lengths = await page.getByTestId('projection-length').allTextContents();
  expect(new Set(lengths)).toEqual(new Set(['4a']));
  await expect(page.getByTestId('projection-height').first()).toHaveText('4a');

  // Масштаб — часть задачи, а не локальное состояние панели.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const url = await copyShareLink(page);
  expect(url).toContain('#s=');
  await page.goto(url);
  const confirmShare = page.getByRole('button', { name: 'Открыть сцену' });
  if (await confirmShare.isVisible()) await confirmShare.click();
  await waitForScene(page);
  await expect(page.getByLabel('Единица длины')).toHaveValue('symbol');
});

test('единица длины подписывает размеры на чертеже', async ({ page }) => {
  await chooseScale(page, 'см');
  await expect(page.locator('.coords thead')).toContainText('x, смy, смz, см');

  await openProjection(page);
  const lengths = await page.getByTestId('projection-length').allTextContents();
  // Пробел между числом и единицей неразрывный: они не должны разъехаться по строкам.
  expect(new Set(lengths)).toEqual(new Set(['4\u00a0см']));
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
  await expect(pointDefs(page).first()).toHaveText(/^центр грани [A-Z0-9]+$/);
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
  await clickScene(page, await faceSpot(page));
  await expect(pointDefs(page)).toHaveCount(2);
  expect(await page.getByTestId('projection-name').count()).toBeGreaterThan(before);
});

test.describe('жест пальцем', () => {
  test.use({ hasTouch: true });

  /**
   * Место внутри квадрата проекции куба. Смещение нужно, чтобы два касания подряд
   * не привязались к одной и той же точке: тогда вторая точка просто не появится,
   * и жест окажется ни при чём.
   */
  async function center(
    page: import('@playwright/test').Page,
    shift: readonly [number, number] = [0, 0],
  ): Promise<{ x: number; y: number }> {
    const box = await page.getByTestId('projection').boundingBox();
    if (!box) throw new Error('Чертёж не отрисован');
    return {
      x: box.x + box.width / 2 + box.width * shift[0],
      y: box.y + box.height / 2 + box.height * shift[1],
    };
  }

  test.beforeEach(async ({ page }) => {
    await page.getByRole('button', { name: 'Ставить точки' }).click();
    await openProjection(page);
  });

  test('дрожание пальца не отменяет постановку точки', async ({ page }) => {
    await touchDrag(page, await center(page), 6, 5);
    await expect(pointDefs(page)).toHaveCount(1);

    // Верхняя граница обычного дрожания — около 12 px по диагонали.
    await touchDrag(page, await center(page, [0.12, 0.12]), 9, 8);
    await expect(pointDefs(page)).toHaveCount(2);
  });

  test('осознанная протяжка панорамирует и точку не ставит', async ({ page }) => {
    const projection = page.getByTestId('projection');
    const before = await viewBoxOf(projection);
    await touchDrag(page, await center(page), 60, 0);

    await expect(pointDefs(page)).toHaveCount(0);
    expect((await viewBoxOf(projection))[0]).not.toBeCloseTo(before[0], 6);
  });

  test('панорама начинается с нуля, а не прыгает на величину порога', async ({ page }) => {
    const projection = page.getByTestId('projection');
    const box = await projection.boundingBox();
    const before = await viewBoxOf(projection);
    if (!box) throw new Error('Чертёж не отрисован');

    await touchDrag(page, await center(page), 15, 0);

    const after = await viewBoxOf(projection);
    const shiftPx = (Math.abs(after[0] - before[0]) / before[2]) * box.width;
    expect(shiftPx).toBeLessThan(2);
  });

  test('оборванное касание не оставляет жест висеть', async ({ page }) => {
    await touchCancel(page, await center(page), 40, 0);
    await touchDrag(page, await center(page), 0, 0, 1);
    await expect(pointDefs(page)).toHaveCount(1);
  });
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

test('при выбранной фигуре переключатель «фигура рядом» скрыт, но место держит', async ({ page }) => {
  // Место за ним остаётся: иначе панель меняла бы высоту и чертёж прыгал при
  // каждом переключении вида.
  await expect(sceneSwitch(page, 'фигура рядом')).toBeHidden();
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(sceneSwitch(page, 'фигура рядом')).toBeVisible();
  await page.locator('.center-tabs').getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(sceneSwitch(page, 'фигура рядом')).toBeHidden();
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

  await flatSwitch(page, 'высоты', '.proj-panel').click();
  await expect(page.getByTestId('projection-height')).toHaveCount(0);
});
