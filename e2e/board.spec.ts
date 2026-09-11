import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  canvas,
  displaySwitch,
  findPointSpot,
  nextFrames,
  openFigureEditor,
  openObjectCatalog,
  pointDefs,
  SPOT,
  touchDrag,
  touchFinger,
  touchTap,
  useCoarsePointer,
  vertexInputs,
  waitForScene,
} from './helpers';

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
  await openFigureEditor(page);
});

test('the left column starts as a compact overview', async ({ page }) => {
  // «Назад» подписано местом, куда возвращает, поэтому берётся позицией в шапке.
  await page.locator('.column--left .context-panel__head .btn').first().click();
  await expect(page.locator('.column--left [data-figure-route]').first())
    .toHaveAttribute('data-figure-route', 'overview');
  // Фигура, объекты сцены, величина размеров и подсказка для чистой сцены.
  await expect(page.locator('.column--left .overview-card')).toHaveCount(4);
  await expect(page.locator('.column--left .coords')).toHaveCount(0);
  await expect(page.locator('.column--left')).toContainText('Объекты и построения');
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

  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  await findPointSpot(page, 'A');

  await expect(readout).toContainText('A');
  await expect(readout).toContainText('(0; 0; 0)');
});

test('точку можно взять пальцем, а координаты видно и после отпускания', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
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
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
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
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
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
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await openObjectCatalog(page);

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  const from = { x: box.x + box.width * 0.45, y: box.y + box.height * 0.45 };

  // Восемь пикселей — обычное дрожание пальца на доске. С мышиным порогом такой тап
  // уходил в поворот камеры и не делал ничего.
  await touchTap(page, from, 6, 5);

  await expect(page.getByTestId('point-def')).toHaveCount(1);
});

test('отменить и вернуть можно кнопками на экране', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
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

/**
 * Состояние, в котором площадка встречает учителя. Проверяется целиком, а не по частям:
 * именно здесь жили две находки из ручного разбора — включённое ожидание данных задачи и
 * недостроенный многогранник, поданный как авария. Ни один тест на отдельную функцию их
 * не видел, потому что каждый начинался с «сначала выберите тип задачи».
 */
test('первое открытие и перезагрузка дают нейтральное рабочее место', async ({ page }) => {
  for (const stage of ['первое открытие', 'перезагрузка'] as const) {
    // Открытие с нуля, а не поверх состояния, оставленного общим beforeEach.
    if (stage === 'первое открытие') await page.goto('/');
    else await page.reload();
    await waitForScene(page);
    // Инструмент — «Выбрать»: щелчок по чертежу разглядывает объект, а не строит.
    await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }), stage)
      .toHaveAttribute('aria-pressed', 'true');
    // Никто ничего не ждёт от учителя: ни выбора данных задачи, ни исправления фигуры.
    await expect(page.locator('.capture-bar'), stage).toHaveCount(0);
    await expect(page.locator('.center-status'), stage).not.toContainText('Ошибка');
    await expect(page.locator('.center-status'), stage).not.toContainText('Вершин');
    // Левая колонка — обзор, а не редактор и не список.
    await expect(page.locator('.column--left [data-figure-route]').first(), stage)
      .toHaveAttribute('data-figure-route', 'overview');
    // И решение не показано до того, как его попросят.
    await expect(page.locator('.answer__value'), stage).toHaveCount(0);
  }
});

/**
 * Меню объекта у интерактивной доски.
 *
 * Правой кнопки здесь нет, поэтому то же меню открывает долгое нажатие. Полсекунды не
 * отмеряются паузой: утверждение о меню повторяет себя само, пока палец держат, и
 * ждёт ровно столько, сколько на этой машине нужно.
 */

/** Где на холсте стоит вершина: сцена отвечает сама, в режиме переноса. */
async function vertexAt(page: Page, name: string): Promise<{ x: number; y: number }> {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, name);
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  return { x: box.x + box.width * spot[0], y: box.y + box.height * spot[1] };
}

test('the visible second-object action builds a pair without a keyboard', async ({ page }) => {
  await useCoarsePointer(page);
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  const b1 = await findPointSpot(page, 'B1');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Scene canvas has no bounds');
  const at = (one: readonly [number, number], two: readonly [number, number]) => ({
    x: box.x + box.width * (one[0] + two[0]) / 2,
    y: box.y + box.height * (one[1] + two[1]) / 2,
  });
  const finger = await touchFinger(page);
  const tap = async (spot: { x: number; y: number }) => {
    await finger.down(spot);
    await finger.up();
  };

  await tap(at(a, b));
  const chooseSecond = page.getByRole('button', { name: 'Выбрать второй объект', exact: true });
  await expect(chooseSecond).toBeVisible();
  expect((await chooseSecond.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await chooseSecond.tap();
  await expect(page.locator('.capture-bar')).toContainText('Второй объект');

  // A miss keeps the first line and the explicit capture alive.
  await tap({ x: box.x + 12, y: box.y + box.height - 12 });
  await expect(page.locator('.capture-bar')).toContainText('Выберите другой объект');
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'edge');

  await tap(at(b, b1));
  const pair = page.locator('.column--left .pair-inspector');
  await expect(pair).toHaveAttribute('data-inspects', 'pair');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  const question = pair.getByRole('button', { name: 'Найти угол между прямыми' });
  expect((await question.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await question.tap();
  await expect(page.locator('.slot__count')).toHaveText(['2/2', '2/2']);
});

const objectMenu = (page: Page) => page.getByRole('menu', { name: 'Действия с объектом' });

test('долгое нажатие на вершине открывает меню с её именем', async ({ page }) => {
  await useCoarsePointer(page);
  const at = await vertexAt(page, 'A');

  const finger = await touchFinger(page);
  await finger.down(at);
  const menu = objectMenu(page);
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Вершина A');
  await finger.up();

  // То же касание не стало ещё и тапом: меню осталось, а не закрылось следом.
  await expect(menu).toBeVisible();
  // И меню знает об объекте то же, что правый щелчок: инспектор открыт на нём же.
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'point');

  // Пункты рассчитаны на палец: при грубом указателе цель не ниже 48 px.
  const heights = await menu.getByRole('menuitem').evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().height),
  );
  expect(heights.length).toBeGreaterThan(0);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(48);
});

test('сдвинутый палец поворачивает сцену и меню не открывает', async ({ page }) => {
  const at = await vertexAt(page, 'A');
  const label = () => page
    .locator('.viewport-labels .scene-label')
    .filter({ has: page.locator('.scene-label__name', { hasText: /^A$/ }) });
  const before = await label().boundingBox();
  if (!before) throw new Error('Не найдена подпись точки A');

  const finger = await touchFinger(page);
  await finger.down(at);
  await finger.moveTo({ x: at.x + 70, y: at.y + 20 });
  // Палец всё ещё на стекле. Удержание пережидается кадрами сцены, а не отмеренной
  // паузой: сорок пять кадров дольше полусекунды на любой машине, а на медленной —
  // дольше во столько же раз, во сколько она медленнее.
  await nextFrames(page, 45);
  await expect(objectMenu(page)).toHaveCount(0);
  await finger.up();

  // Сцена повернулась: подпись вершины уехала вместе с камерой.
  const after = await label().boundingBox();
  if (!after) throw new Error('Не найдена подпись точки A');
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(20);
  await expect(objectMenu(page)).toHaveCount(0);
});

test('пункт меню, выбранный касанием, срабатывает', async ({ page }) => {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  // Левая грань, в стороне от вершин, середин рёбер и проекций дальних рёбер.
  const at = { x: box.x + box.width * SPOT.faceFree[0], y: box.y + box.height * SPOT.faceFree[1] };

  const finger = await touchFinger(page);
  await finger.down(at);
  const menu = objectMenu(page);
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Грань /);
  await finger.up();

  const place = menu.getByRole('menuitem', { name: 'Поставить точку здесь' });
  await place.tap();
  await expect(menu).toHaveCount(0);

  // Инструмент не сменился, а точка появилась ровно одна.
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }))
    .toHaveAttribute('aria-pressed', 'true');
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(1);
});

test('Tasks starts with useful content and resumes the whole prepared board after reload', async ({ page }) => {
  await useCoarsePointer(page);
  await page.goto('/');
  await waitForScene(page);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).tap();
  const dialog = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await expect(dialog.getByRole('tab', { name: 'Задачник', exact: true })).toHaveAttribute('aria-selected', 'true');
  await dialog.locator('.library-item').first().tap();
  await expect(page.getByLabel('Название задачи')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Открыть задачу', exact: true }).tap();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.getByLabel('Название задачи')).not.toHaveValue('');
  const title = await page.getByLabel('Название задачи').inputValue();
  await expect.poll(() => page.locator('.save-status').innerText()).not.toContain('сохраняем');
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue(title);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).tap();
  await expect(dialog.getByRole('tab', { name: 'Сохранённые сцены', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.locator('.current-work')).toContainText(title);
  await dialog.getByRole('button', { name: 'Продолжить работу', exact: true }).tap();
  await expect(dialog).toHaveCount(0);
});

/** Review the entire initial board, including the optional introduction, before authoring. */
test('first-visit introduction is optional, dismissible, and leaves a neutral board after reload', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const welcome = page.getByRole('region', { name: 'Знакомство с площадкой' });
  await expect(welcome).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const before = await canvas(page).boundingBox();
  await welcome.getByRole('button', { name: 'Короткое знакомство' }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(welcome).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Закрыть', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Справка', exact: true })).toBeFocused();
  expect(await canvas(page).boundingBox()).toEqual(before);
  await page.reload();
  await waitForScene(page);
  await expect(welcome).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.column--left [data-figure-route]').first()).toHaveAttribute('data-figure-route', 'overview');
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Справка', exact: true }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('declining the first-visit card survives reload without opening a dialog', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.getByRole('button', { name: 'Не показывать снова', exact: true }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.help-welcome')).toHaveCount(0);
});

test('restored teacher work does not receive first-visit guidance', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.getByLabel('Название задачи').fill('Lesson prepared before introduction');
  await expect(page.locator('.help-welcome')).toHaveCount(0);
  // The visible durability detail belongs to this revision; a prior save may finish meanwhile.
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Lesson prepared before introduction');
  await expect(page.locator('.help-welcome')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('an incoming lesson link suppresses introduction even on a clean board', async ({ page }) => {
  await page.goto('/#i=abcdefghijklmnop');
  await waitForScene(page);
  await expect(page.locator('.help-welcome')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Короткое знакомство' })).toHaveCount(0);
});

test('blocked welcome preference storage still allows dismissal for the session', async ({ page }) => {
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key: string) {
      if (key === 'stereometry.help-welcome.dismissed') throw new DOMException('Storage blocked', 'SecurityError');
      return get.call(this, key);
    };
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'stereometry.help-welcome.dismissed') throw new DOMException('Storage blocked', 'SecurityError');
      return set.call(this, key, value);
    };
  });
  await page.goto('/');
  await waitForScene(page);
  await page.getByRole('button', { name: 'Не показывать снова', exact: true }).tap();
  await openFigureEditor(page);
  await page.locator('.column--left .context-panel__head .btn').first().tap();
  await expect(page.locator('.help-welcome')).toHaveCount(0);
  await page.getByRole('button', { name: 'Справка', exact: true }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
});

for (const width of [1366, 1680]) {
test(`first-visit guidance accompanies touch work and resets after reload at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
  await waitForScene(page);
  await useCoarsePointer(page);
  await page.getByRole('button', { name: 'Короткое знакомство', exact: true }).tap();
  await page.getByRole('button', { name: 'Попробовать с подсказкой', exact: true }).tap();
  const hint = page.getByRole('region', { name: 'Подсказка первого урока' });
  await expect(hint).toBeVisible();
  const geometry = await canvas(page).boundingBox();
  const sizes = await hint.locator('button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
  expect(sizes.every((height) => height >= 48)).toBe(true);
  expect(await hint.locator('.help-actions').evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(18);
  await hint.getByRole('button', { name: 'Далее →', exact: true }).tap();
  await expect(hint).toContainText('шаг 2 из 5');
  expect(await canvas(page).boundingBox()).toEqual(geometry);
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await page.reload();
  await waitForScene(page);
  await expect(hint).toHaveCount(0);
  await expect(page.locator('.help-welcome')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
});

}

// Storage availability must not determine whether the first board explains itself.
test('blocked draft storage retains optional guidance and a neutral board after reload', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
  });
  await page.goto('/');
  await waitForScene(page);
  const welcome = page.getByRole('region', { name: 'Знакомство с площадкой' });
  await expect(welcome).toBeVisible();
  await expect(page.locator('.save-status__detail')).toHaveText('не записано на устройстве');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await waitForScene(page);
  await expect(welcome).toBeVisible();
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
  await welcome.getByRole('button', { name: 'Не показывать снова', exact: true }).tap();
  await expect(welcome).toHaveCount(0);
});

test('known teacher work suppresses guidance even when its history cannot be restored', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.getByLabel('Название задачи').fill('Prepared lesson with unreadable history');
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
  await page.addInitScript(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (query: IDBValidKey | IDBKeyRange) {
      if (this.name === 'draftHistory') throw new DOMException('History blocked', 'UnknownError');
      return get.call(this, query);
    };
  });
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.save-status__detail')).toHaveText('не записано на устройстве');
  await expect(page.getByRole('region', { name: 'Знакомство с площадкой' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
