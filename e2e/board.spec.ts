import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseMethod,
  canvas,
  displaySwitch,
  findPointSpot,
  nextFrames,
  openCircleForm,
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
  waitForStoredWork,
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
  const overview = page.locator('.column--left .figure-overview');
  await expect(page.locator('.column--left [data-figure-route]').first())
    .toHaveAttribute('data-figure-route', 'overview');
  // Two cards, the figure and its constructions; the unit is a row under them, and the
  // tools stay in the rail rather than repeating in a quick-start card.
  await expect(overview.locator('.overview-card')).toHaveCount(2);
  await expect(overview).toContainText('Объекты и построения');
  await expect(overview).not.toContainText('Быстрый старт');
  await expect(page.locator('.column--left .coords')).toHaveCount(0);
  // A clean board has nothing constructed, so no counter stands there reading zero.
  await expect(overview.locator('.object-counts')).toHaveCount(0);
  await expect(overview).not.toContainText(': 0');
  // What the rail cannot show is how an object's menu opens — and that is said here.
  await expect(overview).toContainText('Пока ничего не построено');
  await expect(overview).toContainText('правая кнопка мыши');
  await expect(overview).toContainText('долгое нажатие пальцем');
  await expect(overview.getByRole('combobox', { name: 'Единица длины' })).toBeVisible();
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
    await expect(page.getByRole('button', { name: 'Пометки', exact: true }), stage).toBeVisible();
    await expect(page.locator('.scene-ink'), stage).toHaveCount(0);
    // Никто ничего не ждёт от учителя: ни выбора данных задачи, ни исправления фигуры.
    await expect(page.locator('.capture-bar'), stage).toHaveCount(0);
    await expect(page.locator('.center-status'), stage).not.toContainText('Ошибка');
    await expect(page.locator('.center-status'), stage).not.toContainText('Вершин');
    // Левая колонка — обзор, а не редактор и не список.
    await expect(page.locator('.column--left [data-figure-route]').first(), stage)
      .toHaveAttribute('data-figure-route', 'overview');
    // И решение не показано до того, как его попросят.
    await expect(page.locator('.answer__value'), stage).toHaveCount(0);
    await expect(page.getByLabel('Метод решения', { exact: true }), stage).toHaveValue('coordinate');
    await expect(page.locator('.step'), stage).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Решить', exact: true }), stage).toBeDisabled();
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

/**
 * An action over several objects, start to finish, with a finger alone.
 *
 * At a board there is no Ctrl and no keyboard to hold it with, so the whole route has to
 * live on the screen: the object's own inspector offers the action, the request bar says
 * what is still missing, and a tap on the next drawing names it. A slip of the finger is
 * the ordinary case there, and it must not throw the started construction away.
 */
test('an action over several objects is started and finished by finger alone', async ({ page }) => {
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
  // The first object chosen already says that actions over several objects exist.
  const group = page.locator('.column--left [data-action-group="several"]');
  await expect(group.locator('h4')).toHaveText('С другими объектами');
  const question = group.getByRole('button', { name: 'Найти угол с другой прямой…', exact: true });
  await expect(question).toBeVisible();
  expect((await question.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  await question.tap();
  await expect(page.locator('.capture-bar')).toContainText('Найти угол с другой прямой');
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');

  // A miss keeps the first line and the explicit capture alive.
  await tap({ x: box.x + 12, y: box.y + box.height - 12 });
  await expect(page.locator('.toast')).toContainText('Объект не выбран. Укажите вторую прямую');
  await expect(page.locator('.capture-bar__progress')).toHaveText('1 из 2');
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'edge');

  await tap(at(b, b1));
  // Naming the last object runs the action itself — there is no second press to find.
  const several = page.locator('.column--left [data-inspects="several"]');
  await expect(several.locator('.several-inspector__objects li')).toHaveCount(2);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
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
test('first welcome, skip, and reload leave the whole board neutral', async ({ page }) => {
  await page.evaluate(() => localStorage.removeItem('stereometry.help-welcome.dismissed'));
  await page.goto('/');
  await waitForScene(page, false);
  const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
  await expect(welcome).toBeVisible();
  // An invitation nobody asked for must not open with the refusal already highlighted.
  await expect(welcome).toBeFocused();
  await welcome.getByRole('button', { name: 'Пропустить', exact: true }).tap();
  await page.reload();
  await waitForScene(page, false);
  await expect(welcome).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.column--left [data-figure-route]').first()).toHaveAttribute('data-figure-route', 'overview');
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
});

 test('blocked preference storage still permits the first welcome to be skipped for the session', async ({ page }) => {
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key) { if (key === 'stereometry.help-welcome.dismissed') throw new Error('blocked'); return get.call(this, key); };
    Storage.prototype.setItem = function (key, value) { if (key === 'stereometry.help-welcome.dismissed') throw new Error('blocked'); set.call(this, key, value); };
  });
  await page.goto('/'); await waitForScene(page, false);
  await page.getByRole('button', { name: 'Пропустить', exact: true }).tap();
  await page.getByRole('button', { name: 'Справка', exact: true }).tap();
  await page.getByRole('button', { name: 'Закрыть', exact: true }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});


test('circle tools are usable by touch and resume without an active construction tool', async ({ page }) => {
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption('face-incircle');
  await page.getByLabel('Грань для окружности').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Построить окружность', exact: true }).tap();
  await openObjectCatalog(page);
  await page.getByTestId('circle-row').tap();
  const inspector = page.locator('.object-inspector');
  const contacts = inspector.getByRole('button', { name: 'Построить точки касания', exact: true });
  const radii = inspector.getByRole('button', { name: 'Провести радиусы к точкам касания', exact: true });
  for (const control of [contacts, radii]) {
    const box = await control.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(40);
    expect(box?.height).toBeGreaterThanOrEqual(40);
  }
  await contacts.tap();
  await radii.tap();
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(5);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);
  await page.getByRole('button', { name: 'Проекция', exact: true }).tap();
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).tap();
  const at = await page.getByTestId('projection-circle').evaluate(element => {
    const ellipse = element as SVGGraphicsElement;
    const attr = (name: string) => Number(ellipse.getAttribute(name));
    const position = new DOMPoint(
      attr('cx') + attr('rx') * Math.cos(Math.PI / 6),
      attr('cy') + attr('ry') * Math.sin(Math.PI / 6),
    ).matrixTransform(ellipse.getScreenCTM()!);
    return { x: position.x, y: position.y };
  });
  await page.touchscreen.tap(at.x, at.y);
  await expect(pointDefs(page)).toHaveCount(6);
  await expect(pointDefs(page).last()).toContainText('окружности');
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.getByTestId('projection-circle')).toHaveCount(1);
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(6);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);
});


test('the classroom board switches prepared methods with visible controls and reloads the chosen explanation', async ({ page }) => {
  await useCoarsePointer(page);
  await page.goto('/');
  await waitForScene(page);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).tap();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).tap();
  await library.getByRole('button', { name: 'Все задачи' }).tap();
  await library.locator('.library-item').filter({ hasText: 'Куб: расстояние от A до плоскости BDC₁' }).tap();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).tap();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Куб: расстояние от A до плоскости BDC₁');
  await chooseMethod(page, 'volume');
  await page.getByRole('button', { name: 'Решить', exact: true }).tap();
  // Solved, the choice is one line; the list stands behind «Сменить».
  await expect(page.locator('.method-line')).toContainText('Метод объёмов');
  await expect(page.getByLabel('Метод решения', { exact: true })).toHaveCount(0);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Метод решения', { exact: true })).toHaveValue('volume');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  // A reopened lesson enters teaching directly; presentation prepares the hidden proof.
  await page.getByRole('button', { name: 'Режим показа', exact: true }).tap();
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).tap();
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).tap();
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).tap();
  const selector = page.getByLabel('Метод решения', { exact: true });
  const change = page.getByRole('button', { name: /^Сменить/ });
  expect((await change.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await change.tap();
  expect((await selector.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await page.locator('.solution-method__options').getByRole('button', { name: 'Координатно-векторный', exact: true }).tap();
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.step')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).tap();
  await expect(page.locator('.step')).toHaveCount(1);
  await page.getByRole('button', { name: 'Завершить показ', exact: true }).tap();
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await expect(selector).toHaveValue('coordinate');
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.step')).toHaveCount(0);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');
});
