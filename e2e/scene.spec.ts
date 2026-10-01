import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  ON_EDGE,
  canvas,
  ON_FACE_FREE,
  ON_FACE_SNAPPED,
  SPOT,
  addPointByCoords,
  chooseCameraView,
  clickScene,
  closeDisplayMenu,
  copyShareLink,
  displaySwitch,
  faceSpot,
  faceSpots,
  nextFrames,
  pointLabelAnchors,
  previewAt,
  findPointSpot,
  openFigureEditor,
  openObjectCatalog,
  openPointForm,
  pointDefs,
  revealMeasures,
  sceneSwitch,
  vertexInputs,
  waitForSavedDraft,
  waitForScene,
  SHOWN_NAME_PATTERN,
  openTaskFields
} from './helpers';

/**
 * Проверяется только то, чего не видно модульным тестам: попадание луча по грани,
 * живая сцена three.js и круг «построил — сохранил — открыл заново».
 * Вся арифметика и редьюсер закрыты тестами в src/.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
});

test('right drag pans without opening the context menu', async ({ page }) => {
  const bounds = await page.locator('.viewport canvas').boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  const x = bounds.x + bounds.width * 0.5;
  const y = bounds.y + bounds.height * 0.5;

  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(x + 80, y + 50, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  await expect(page.getByRole('menu', { name: 'Действия с объектом' })).toHaveCount(0);

  await page.mouse.click(x, y, { button: 'right' });
  await expect(page.getByRole('menu', { name: 'Действия с объектом' })).toBeVisible();
});

/**
 * The background menu speaks about the drawing itself. «Отменить последнее» comes first
 * and stays visible when there is nothing to undo: otherwise the list of entries would
 * jump around from one construction to the next.
 */
test('the background menu takes the last construction back', async ({ page }) => {
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  // A corner of the canvas is certain to miss the figure.
  const x = bounds.x + 12;
  const y = bounds.y + 12;

  await page.mouse.click(x, y, { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Сцена');
  const undo = menu.getByRole('menuitem', { name: 'Отменить последнее' });
  await expect(undo).toBeDisabled();
  await expect(menu.getByRole('menuitem', { name: 'Вписать фигуру' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Изометрия' })).toBeVisible();
  await page.keyboard.press('Escape');

  await addPointByCoords(page, '2', '-1', '3/2');
  await expect(pointDefs(page)).toHaveText(['координаты']);

  await page.mouse.click(x, y, { button: 'right' });
  await menu.getByRole('menuitem', { name: 'Отменить последнее' }).click();
  await expect(pointDefs(page)).toHaveCount(0);
});

/**
 * A menu entry acts where the finger pointed. The proof is the definition of the point
 * that appeared: the scene itself promises, under the pointer, what a click there would
 * build — and the entry must build exactly that, without changing the tool.
 */
test('«Поставить точку здесь» ставит точку под курсором, не меняя инструмента', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  const spot = await faceSpot(page);
  const promised = await previewAt(page, spot);
  expect(promised, 'сцена должна обещать точку на грани').not.toBeNull();

  const select = page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' });
  await select.click();
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  const at = [bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1]] as const;
  await page.mouse.click(at[0], at[1], { button: 'right' });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Грань /);
  await menu.getByRole('menuitem', { name: 'Поставить точку здесь' }).click();

  // Инструмент не сменился: учитель был в «Выбрать» и там же остался.
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(pointDefs(page).first()).toContainText(promised as string);

  // Одно построение — один шаг отмены.
  await page.keyboard.press('Control+z');
  await expect(pointDefs(page)).toHaveCount(0);
});

/** The same entry along a line: it lands on the edge, not on the face beside it. */
test('«Поставить точку здесь» на ребре даёт точку ребра', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  const spot: [number, number] = [
    a[0] + (b[0] - a[0]) * 0.2,
    a[1] + (b[1] - a[1]) * 0.2 - 0.02,
  ];

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  const promised = await previewAt(page, spot);
  expect(promised, 'сцена должна обещать точку на ребре').not.toBeNull();

  const select = page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' });
  await select.click();
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Ребро /);
  await menu.getByRole('menuitem', { name: 'Поставить точку здесь' }).click();

  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await openObjectCatalog(page);
  await expect(pointDefs(page).first()).toHaveText(ON_EDGE);
  await page.keyboard.press('Control+z');
  await expect(pointDefs(page)).toHaveCount(0);
});

/** A right click selects the object: the menu and the inspector speak about one thing. */
test('a right click names the vertex and opens that same vertex in the inspector', async ({ page }) => {
  // Where the vertex sits on the canvas is answered by the scene itself, in move mode.
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Вершина A');
  // The keyboard enters the menu on its first entry — today a statement field the vertex
  // fills; the constructions follow it.
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await expect(menu.getByRole('menuitem', { name: 'Начать отрезок отсюда' })).toBeVisible();

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'point');
  await expect(inspector.locator('.context-panel__head')).toContainText('Вершина A');
});

/** У мыши правая кнопка уже есть: задержанная левая ничего нового не значит. */
test('долгое удержание левой кнопки меню не открывает', async ({ page }) => {
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  const x = bounds.x + bounds.width * 0.32;
  const y = bounds.y + bounds.height * 0.62;

  await page.mouse.move(x, y);
  await page.mouse.down();
  // Кнопку держат дольше выдержки долгого нажатия: сорок пять кадров сцены дольше
  // полусекунды на любой машине, а на медленной — дольше во столько же раз.
  await nextFrames(page, 45);
  await expect(page.getByRole('menu', { name: 'Действия с объектом' })).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByRole('menu', { name: 'Действия с объектом' })).toHaveCount(0);
});

/**
 * То же меню без мыши. Клавиша Menu и Shift+F10 открывают его для выделенного объекта,
 * и место берётся у самого объекта: меню в углу холста не сказало бы, о чём оно.
 * Escape — одна ступенька: меню уходит, а инструмент и выделение остаются на месте.
 */
test('клавиша Menu открывает меню выделенного объекта у него самого', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  const select = page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' });
  await select.click();
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  const at = { x: bounds.x + bounds.width * spot[0], y: bounds.y + bounds.height * spot[1] };
  await page.mouse.click(at.x, at.y);

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector.locator('.context-panel__head')).toContainText('Вершина A');

  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Вершина A');
  const box = await menu.boundingBox();
  if (!box) throw new Error('Меню не отрисовано');
  // Beside the vertex, not in a corner of the canvas and not over the vertex either: the
  // keyboard anchors the menu at the vertex's projection, and the menu opens from there
  // like one opened by a press — downwards, or upwards with its bottom edge at the vertex.
  // The click that selected A is near that projection, not on it, hence the tolerance.
  const viewport = page.viewportSize();
  expect(Math.abs(box.x - at.x)).toBeLessThan(60);
  const opensDown = Math.abs(box.y - at.y) < 30;
  const opensUp = Math.abs(box.y + box.height - at.y) < 30;
  expect(opensDown || opensUp, `menu y ${box.y}…${box.y + box.height}, vertex y ${at.y}`).toBe(true);
  expect(box.y).toBeGreaterThanOrEqual(8);
  expect(box.y + box.height).toBeLessThanOrEqual((viewport?.height ?? 0) - 8);
  // Точки нажатия у клавиатуры нет, поэтому и пунктов «здесь» в таком меню нет.
  await expect(menu.getByRole('menuitem', { name: 'Поставить точку здесь' })).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(inspector.locator('.context-panel__head')).toContainText('Вершина A');

  // Клавиша Menu делает ровно то же.
  await page.keyboard.press('ContextMenu');
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Вершина A');
});

/*
 * The menu names the object it was opened on, so it must not cover that object. Near the
 * bottom of the drawing a menu that only slid back into the window stood over the edge its
 * title named; it now opens upwards from the press, and to the left near the right edge.
 */
test.describe('on a 1920×1080 screen', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('a menu opened near the bottom of the drawing opens upwards, clear of the edge it names', async ({ page }) => {
    // The middle of each vertex's hit zone, which is the vertex itself: the press has to
    // land on the line between the two.
    await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
    const a = await findPointSpot(page, 'A', { preferInterior: true });
    const b = await findPointSpot(page, 'B', { preferInterior: true });
    await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
    const bounds = (await canvas(page).boundingBox())!;
    const menu = page.getByRole('menu', { name: 'Действия с объектом' });
    const viewport = page.viewportSize()!;

    for (const share of [0.35, 0.5, 0.65]) {
      const x = bounds.x + bounds.width * (a[0] + (b[0] - a[0]) * share);
      const y = bounds.y + bounds.height * (a[1] + (b[1] - a[1]) * share);
      await page.mouse.click(x, y, { button: 'right' });
      await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Ребро /);
      const box = (await menu.boundingBox())!;
      const where = `press (${Math.round(x)}, ${Math.round(y)}), menu x ${Math.round(box.x)}…${Math.round(box.x + box.width)}, y ${Math.round(box.y)}…${Math.round(box.y + box.height)}`;
      // The edge is in the lower part of the drawing, where a menu of this length does not fit below.
      expect(y + box.height, where).toBeGreaterThan(viewport.height - 8);
      // The press arrives in whole pixels, so its anchor is within a pixel of the aimed spot.
      expect(Math.abs(box.y + box.height - y), where).toBeLessThan(1.5);
      expect(Math.abs(box.x - x), where).toBeLessThan(1.5);
      expect(box.y, where).toBeGreaterThanOrEqual(8);
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
    }
  });
});

/** Ничего не выделено — меню говорит о самом чертеже и встаёт посередине холста. */
test('без выделения клавиша Menu даёт меню сцены посреди холста', async ({ page }) => {
  await page.keyboard.press('ContextMenu');
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Сцена');
  const bounds = await canvas(page).boundingBox();
  const box = await menu.boundingBox();
  if (!bounds || !box) throw new Error('Scene canvas has no bounds');
  expect(Math.abs(box.x - (bounds.x + bounds.width / 2))).toBeLessThan(40);
  expect(Math.abs(box.y - (bounds.y + bounds.height / 2))).toBeLessThan(40);
});

test('точка по координатам не становится вершиной и не ломает грани', async ({ page }) => {
  await addPointByCoords(page, '2', '-1', '3/2');

  await expect(pointDefs(page)).toHaveText(['координаты']);
  // Вершин по-прежнему восемь: свободная точка в выпуклую оболочку не попадает.
  await openFigureEditor(page);
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);
  await expect(page.locator('.coords__error')).toHaveCount(0);
});

test('щелчок по грани ставит точку с параметрами по четвертям', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);

  await expect(pointDefs(page)).toHaveText([ON_FACE_SNAPPED]);
});

test('точку можно поставить на любой грани, а не только на передних', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();

  // Верхняя грань: у неё обход вершин противоположен передним, и односторонний
  // материал делал её невидимой для луча — щелчки по ней пропадали молча.
  await clickScene(page, SPOT.topFace);
  await expect(pointDefs(page)).toHaveCount(1);

  await clickScene(page, SPOT.rightFace);
  await expect(pointDefs(page)).toHaveCount(2);
});

test('щелчок у ребра ставит точку на ребре, а не на грани', async ({ page }) => {
  // Экранные места вершин ищем по подписям — так же, как в проверках перетаскивания.
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // Пятая часть ребра AB, сдвинутая на пару процентов внутрь грани, чтобы луч наверняка
  // попал. Дальше от середины, чем кажется по экрану: перспектива растягивает ближний конец.
  await clickScene(page, [a[0] + (b[0] - a[0]) * 0.2, a[1] + (b[1] - a[1]) * 0.2 - 0.02]);

  await expect(pointDefs(page).first()).toHaveText(ON_EDGE);
});

test('без граней поверхность не выбирается, а дальнее ребро доступно насквозь', async ({ page }) => {
  // DD₁ проходит за видимыми гранями куба. Запоминаем его экранное положение до
  // перехода в режим точек: координаты берутся по настоящим вершинам, не на глаз.
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const d = await findPointSpot(page, 'D');
  const d1 = await findPointSpot(page, 'D1');
  const hiddenEdge = [
    d[0] + (d1[0] - d[0]) * 0.3,
    d[1] + (d1[1] - d[1]) * 0.3,
  ] as const;

  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  // Места внутри граней выбирает сама сцена: доля от размеров канваса попадала бы
  // то на грань, то на ребро — смотря как поделён центр.
  const onFace = await faceSpots(page);
  await (await displaySwitch(page, 'Заливка поверхностей')).click();
  await closeDisplayMenu(page);
  await expect(page.locator('.center-status')).toContainText('Каркас');

  // Пустое место бывшей поверхности больше не создаёт точку на грани. Берём то из
  // них, за которым не оказалось дальнего ребра: сквозная доступность рёбер — предмет
  // отдельной проверки ниже.
  let empty: [number, number] | null = null;
  for (const spot of onFace) {
    if ((await previewAt(page, spot)) === null) {
      empty = spot;
      break;
    }
  }
  expect(empty, 'в каркасе не нашлось пустого места бывшей грани').not.toBeNull();

  await clickScene(page, empty as [number, number]);
  await expect(pointDefs(page)).toHaveCount(0);

  // Та же поверхность больше не заслоняет дальнее ребро.
  await clickScene(page, hiddenEdge);
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(pointDefs(page).first()).toHaveText(ON_EDGE);

  // В режиме построения пустая поверхность также ничего не начинает, а уже
  // доступная точка на дальнем ребре может стать концом отрезка.
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, empty as [number, number]);
  await expect(page.locator('.segment-end')).toBeHidden();
  await clickScene(page, hiddenEdge);
  await expect(page.locator('.segment-end')).toBeVisible();
});

test('без привязки точка встаёт ровно туда, куда щёлкнули', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await sceneSwitch(page, 'К характерным точкам').click();
  await clickScene(page, SPOT.faceFree);

  // Приближённые значения вместо дробей — признак того, что округления не было.
  await expect(pointDefs(page).first()).toHaveText(ON_FACE_FREE);
});

test('повторный щелчок по тому же месту не плодит точки', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  await clickScene(page, SPOT.faceFree);

  await expect(pointDefs(page)).toHaveCount(1);
});

test('центр выбирается только по настоящей валидированной грани', async ({ page }) => {
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('face-center');
  const faces = page.getByLabel('Грань для центра');
  await expect(faces).toBeVisible();
  const labels = await faces.locator('option').allTextContents();
  expect(labels.some((label) => label.includes('ABCA₁'))).toBe(false);
  expect(labels.some((label) => label.includes('пересечение диагоналей'))).toBe(true);
});

test('the incentre of a face is offered with its radius and named as itself', async ({ page }) => {
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('face-incenter');
  const faces = page.getByLabel('Грань для центра');
  // Cube of edge 4: every face is a square, and its inscribed circle has radius 2.
  const labels = await faces.locator('option').allTextContents();
  expect(labels.some((label) => label.includes('r = 2'))).toBe(true);

  await faces.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Добавить точку' }).click();

  await openObjectCatalog(page);
  await expect(pointDefs(page).first()).toHaveText(new RegExp(`^центр вписанной окружности грани ${SHOWN_NAME_PATTERN}$`));
  await expect(page.locator('.object-row__error')).toHaveCount(0);
});

test('a face with no inscribed circle says so instead of offering one', async ({ page }) => {
  // Ребро 4×3×5: каждая грань — прямоугольник, в который окружность не вписывается,
  // а описанная около него есть.
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('box');
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('face-incenter');

  await expect(page.getByLabel('Грань для центра').locator('option')).toHaveCount(1);
  await expect(page.locator('.derived-form .hint').first()).toContainText('вписать окружность');

  await page.getByLabel('Способ задания точки').selectOption('face-circumcenter');
  await expect(page.getByLabel('Грань для центра').locator('option')).not.toHaveCount(1);
});

test('отрезок от точки на грани до точки, заданной координатами', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, SPOT.rightFace);

  // Пока второй конец не указан, под сценой предлагают задать его координатами.
  const form = page.locator('.segment-end');
  await expect(form).toBeVisible();
  await expect(page.locator('.center-status')).toContainText('Отрезок начат в');

  await page.getByLabel('Координата z второго конца отрезка').fill('8');
  await page.getByRole('button', { name: 'провести' }).click();

  await expect(form).toBeHidden();
  const drawn = page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');
  await expect(drawn).toHaveCount(1);
  // Концы: точка на грани и свободная точка — обе дополнительные.
  await expect(pointDefs(page)).toHaveCount(2);
});

test('новый размер ребра применяется сразу и сохраняет точку на грани', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  const before = await pointDefs(page).first().textContent();
  expect(before).toMatch(ON_FACE_SNAPPED);

  // Кнопки «Построить» больше нет — фигура перестраивается на ввод, без подтверждения.
  await openFigureEditor(page);
  await page.getByLabel('Длина ребра').fill('6');

  // Фигура стала больше: у вершины напротив A теперь координата 6, а не 4.
  const values = await vertexInputs(page).evaluateAll((els) =>
    els.map((el) => (el as HTMLInputElement).value),
  );
  expect(values).toContain('6');
  expect(values).not.toContain('4');
  // Точка описана относительно вершин, поэтому переезжает вместе с гранью.
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveText([before ?? '']);
});

test('смена заготовки спрашивает, прежде чем стереть построенное', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(1);

  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('pyramid');
  const dialog = page.getByRole('dialog', { name: 'Это другая фигура' });
  await expect(dialog).toBeVisible();

  // Передумали — фигура и точка на месте.
  await dialog.getByRole('button', { name: 'Оставить как есть' }).click();
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(1);

  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('pyramid');
  await page.getByRole('button', { name: 'Собрать заново' }).click();
  await expect(page.locator('.coords tbody tr')).toHaveCount(5);
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(0);
});

test('«Новая задача» оставляет предыдущую работу в recovery', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(1);

  // Both dialogs are unconditional here: the work on the screen is meaningful, so the
  // replacement always asks. A conditional click would swallow a renamed or vanished
  // button and report it two lines later as an unexplained count mismatch.
  await page.getByRole('button', { name: 'Новая задача', exact: true }).click();
  await page.getByRole('dialog', { name: 'Начать новую задачу?' })
    .getByRole('button', { name: 'Начать новую задачу' })
    .click();
  await expect(pointDefs(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await page.getByRole('tab', { name: /Восстановление/ }).click();
  await page.getByRole('button', { name: 'Восстановить' }).click();
  // The work comes straight back, and the silence on the way is the rule rather than an
  // accident: «Новая задача» restarts the document (`reset-figure` — revision 1, `new`
  // provenance), and a replacement asks only when there is work on the screen to lose.
  // Asserting the points first is what makes the second line mean something: the dialog
  // would have to be answered before they could return.
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('ссылка восстанавливает точки на гранях и построенный отрезок', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, SPOT.faceFree);
  await clickScene(page, SPOT.faceFreeOther);
  const before = await pointDefs(page).allTextContents();
  expect(before).toHaveLength(2);

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const originalUrl = page.url();
  const url = await copyShareLink(page);
  // Адрес рабочей вкладки ссылка не трогает.
  expect(page.url()).toBe(originalUrl);
  expect(url).toContain('#s=');

  await page.goto(url);
  expect(page.url()).toContain('#s=');
  const sharedFormat = await page.evaluate(() => {
    const token = location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
    const padded = token + '='.repeat((4 - (token.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return (JSON.parse(new TextDecoder().decode(bytes)) as { format?: string }).format;
  });
  expect(sharedFormat).toBe('stereometry-document');
  const linkDialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(linkDialog).toBeVisible();
  await linkDialog.getByRole('button', { name: 'Открыть', exact: true }).click();
  await expect(linkDialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await waitForScene(page);
  await openObjectCatalog(page);

  await expect(pointDefs(page)).toHaveText(before);
  await expect(page.locator('.coords__error')).toHaveCount(0);
});

test('проекция точки на плоскость грани строится из формы и называет себя', async ({ page }) => {
  await addPointByCoords(page, '1', '1', '8');
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('foot-plane');
  await page.getByLabel('Исходная точка').selectOption({ label: 'M' });
  await page.getByLabel('Грань плоскости').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Добавить точку' }).click();

  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'проекция M на плоскость' })).toHaveCount(1);
});

test('a base-rim point accepts 15-degree steps and blocks unsupported angles', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('rim-angle');
  await page.getByLabel('Круглое тело', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Угол на окружности основания').fill('30');
  await page.getByRole('button', { name: 'Добавить точку' }).click();

  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: 'угол 30°' })).toHaveCount(1);
  const pointCount = await pointDefs(page).count();
  // Leaving this route resets the creation form, so select the relation and body again.
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('rim-angle');
  await page.getByLabel('Круглое тело', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Угол на окружности основания').fill('20');

  // An unsupported angle is blocked before it can become an invalid persisted object.
  await expect(page.locator('.derived-form').getByText('Здесь поддерживаются углы, кратные 15°: например, 15, 30 или 45.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Добавить точку' })).toBeDisabled();
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(pointCount);
  await expect(page.locator('.object-row__error')).toHaveCount(0);
});

/**
 * The statement is assembled with the right button, at the drawing itself.
 *
 * The whole road is checked here: the field named with its counter, the waiting field
 * that says so and leads, the filled field that is no longer offered, the turn passing
 * to the next field, and the solution computed out of all of it.
 */
test('the statement is assembled with the right button at the drawing', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spots = {
    A: await findPointSpot(page, 'A'),
    B: await findPointSpot(page, 'B'),
    C: await findPointSpot(page, 'C'),
  };
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();

  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  const rightClick = async (name: keyof typeof spots): Promise<void> => {
    const spot = spots[name];
    await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });
  };

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  const slot = (label: string) =>
    page.locator('.slot').filter({ has: page.getByText(label, { exact: true }) });

  await rightClick('A');
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Вершина A');
  await menu.getByRole('menuitem', { name: 'В условие: Первая прямая (0/2)' }).click();
  await expect(slot('Первая прямая').locator('.slot__count')).toHaveText('1/2');

  await rightClick('B');
  // The waiting field leads and says how much of it is already gathered.
  await expect(menu.getByRole('menuitem').first())
    .toHaveText('В условие: Первая прямая (1/2) — ждёт объект');
  await menu.getByRole('menuitem').first().click();
  await expect(slot('Первая прямая').locator('.slot__count')).toHaveText('2/2');

  // A filled field is not offered again, and the turn has passed to the next one.
  await rightClick('C');
  await expect(menu.getByRole('menuitem', { name: /Первая прямая/ })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'В условие: Вторая прямая (0/2)' }).click();
  await rightClick('A');
  await menu.getByRole('menuitem', { name: 'В условие: Вторая прямая (1/2)' }).click();
  await expect(slot('Вторая прямая').locator('.slot__count')).toHaveText('2/2');

  await page.getByRole('button', { name: 'Решить' }).click();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value')).toBeVisible();
});

/** A line fills a line field whole — both of its ends, in one menu entry. */
test('an edge fills a line field with one menu entry', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();

  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  const spot: [number, number] = [a[0] + (b[0] - a[0]) * 0.4, a[1] + (b[1] - a[1]) * 0.4];
  await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Ребро /);
  await menu.getByRole('menuitem', { name: 'В условие: Первая прямая (0/2)' }).click();

  const first = page.locator('.slot').filter({ has: page.getByText('Первая прямая', { exact: true }) });
  await expect(first.locator('.slot__count')).toHaveText('2/2');
  await expect(first.locator('.chip')).toHaveCount(2);
});

/** A corner of the canvas, certain to miss the figure: no face, no edge, no point there. */
async function emptySpot(page: Page): Promise<{ x: number; y: number }> {
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  return { x: bounds.x + 12, y: bounds.y + bounds.height - 12 };
}

/**
 * A miss says «none of these». A whiteboard has no Escape, and without this there was
 * nothing to take the selection off with: the inspector stayed open until the next hit.
 */
test('a click on empty space clears the selection and leaves a waiting task field alone', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  await clickScene(page, spot);

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'point');

  // Waiting for task data is started by a visible button — a miss does not cancel it.
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(page);
  await page.locator('.slot').first().getByText('Выбрать на чертеже').click();
  await expect(page.locator('.capture-bar')).toBeVisible();

  const empty = await emptySpot(page);
  await page.mouse.click(empty.x, empty.y);
  await nextFrames(page);

  await expect(inspector).toHaveCount(0);
  await expect(page.locator('.capture-bar')).toBeVisible();
});

test('a press on the scene clears accidental browser text selection', async ({ page }) => {
  const selected = await page.locator('h1').evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return selection?.toString() ?? '';
  });
  expect(selected).not.toBe('');

  await clickScene(page, SPOT.faceFree);

  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? ''))
    .toBe('');
});

test('task capture and construction tools hand the next click to each other explicitly', async ({ page }) => {
  await openTaskFields(page);
  const firstSlot = page.locator('.slot').first();
  await firstSlot.getByText('Выбрать на чертеже').click();
  await expect(page.locator('.capture-bar')).toBeVisible();

  // Choosing a construction tool stops the task field from intercepting its clicks.
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку', exact: true }).click();
  await expect(page.locator('.capture-bar')).toHaveCount(0);

  // Conversely, changing to a task that needs data while Draw is active arms Select.
  const draw = page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' });
  await draw.click();
  await expect(draw).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Что найти').selectOption('distance-point-line');
  await expect(draw).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.capture-bar')).toBeVisible();
});

test('clearing a task field while Draw is active makes the next point fill it instead of starting a line', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const c = await findPointSpot(page, 'C', { preferInterior: true });
  await openTaskFields(page);
  const firstSlot = page.locator('.slot').first();
  const picker = firstSlot.getByRole('combobox', { name: /Добавить точку/ });
  await picker.selectOption({ label: 'A' });
  await picker.selectOption({ label: 'B' });
  await expect(firstSlot.locator('.slot__chip, .chip')).toHaveCount(2);

  const draw = page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' });
  await draw.click();
  await firstSlot.locator('.slot__clear').click();
  await expect(draw).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.capture-bar')).toBeVisible();

  await clickScene(page, c);
  await expect(firstSlot.locator('.chip')).toContainText('C');
  await expect(page.locator('.center-status')).not.toContainText('Отрезок начат');
});

test('Ctrl and Cmd clicks select two lines and create the natural task directly', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  const b1 = await findPointSpot(page, 'B1');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();

  const line = (from: readonly [number, number], to: readonly [number, number]): [number, number] =>
    [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const additiveClick = async (spot: readonly [number, number], modifier: 'Control' | 'Meta') => {
    await page.keyboard.down(modifier);
    await clickScene(page, spot);
    await page.keyboard.up(modifier);
  };

  await clickScene(page, line(a, b));
  // The action started from one object opens a request; Escape hands the drawing back to
  // ordinary selection, and Ctrl then forms the same set directly.
  await page.getByRole('button', { name: 'Найти угол с другой прямой…', exact: true }).click();
  await expect(page.locator('.capture-bar')).toContainText('Найти угол с другой прямой');
  await page.keyboard.press('Escape');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'edge');
  await additiveClick(line(b, b1), 'Control');
  const inspector = page.locator('.column--left .several-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'several');
  await expect(inspector.locator('.several-inspector__objects li')).toHaveCount(2);
  // The strip names the set and quotes the button the left column now offers, rather
  // than retelling it in words of its own.
  const offered = inspector.locator('.object-action-entry .btn:not([disabled])').first();
  await expect(page.locator('.center-status')).toContainText(
    `Выбраны: ребро AB и ребро BB₁ — в левой колонке «${await offered.innerText()}»`,
  );

  // Cmd follows the same toggle rule as Ctrl, including compaction after removing one.
  await additiveClick(line(b, b1), 'Meta');
  await expect(inspector).toHaveCount(0);
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'edge');
  await additiveClick(line(b, b1), 'Meta');
  await expect(inspector).toBeVisible();

  await inspector.getByRole('button', { name: 'Найти угол между прямыми' }).click();
  await expect(page.getByLabel('Что найти')).toHaveValue('angle-lines');
  const slots = page.locator('.slot');
  await expect(slots.nth(0).locator('.slot__count')).toHaveText('2/2');
  await expect(slots.nth(1).locator('.slot__count')).toHaveText('2/2');

  // Both semantic selections travel to another drawing, not just the primary one.
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect.poll(async () => page.locator('.net-svg [data-selected="true"], .net-svg .is-selected').count())
    .toBeGreaterThanOrEqual(2);
});

test('Delete does not guess which member of a selected pair to remove', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  const b1 = await findPointSpot(page, 'B1');
  const middle = (one: readonly [number, number], two: readonly [number, number]): [number, number] =>
    [(one[0] + two[0]) / 2, (one[1] + two[1]) / 2];

  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, a);
  await clickScene(page, b1);
  const drawn = page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');
  await expect(drawn).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  await clickScene(page, middle(a, b1));
  await page.keyboard.down('Control');
  await clickScene(page, middle(b, b1));
  await page.keyboard.up('Control');
  await expect(page.locator('.column--left .several-inspector')).toBeVisible();

  await page.keyboard.press('Delete');
  await expect(page.locator('.column--left .several-inspector')).toBeVisible();
  await page.getByRole('button', { name: 'К списку объектов' }).click();
  await expect(drawn).toHaveCount(1);
});

test('the neutral status names the selection and advances to its exact next action', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();

  await clickScene(page, SPOT.faceFree);
  const status = page.locator('.center-status');
  await expect(status).toContainText(/Выбрана грань .+ — можно построить центр/);
  await page.locator('.column--left .object-inspector')
    .getByRole('button', { name: 'Добавить центр грани' })
    .click();
  await expect(status).toContainText('можно построить вписанную окружность');

  await clickScene(page, a);
  await page.keyboard.down('Control');
  await clickScene(page, b);
  await page.keyboard.up('Control');
  // The strip follows the same rule for a set of objects: it names them all and quotes
  // the very button the left column offers instead of retelling it in words of its own.
  const offered = page.locator('.column--left [data-inspects="several"] .object-action-entry .btn:not([disabled])').first();
  await expect(status).toContainText(`Выбраны: вершина A и вершина B — в левой колонке «${await offered.innerText()}»`);
});

/**
 * Delete removes what is selected, and the way back stands where the loss is: the line
 * under the drawing names the deleted object and offers it back in one press.
 */
test('Delete removes the selected segment and the line under the drawing brings it back', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b1 = await findPointSpot(page, 'B1');
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, a);
  await clickScene(page, b1);
  const drawn = page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');
  await expect(drawn).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'segment');

  await page.keyboard.press('Delete');
  await expect(drawn).toHaveCount(0);
  await expect(page.getByTestId('removal-notice')).toContainText('удалён');

  await page.locator('.center-status').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(drawn).toHaveCount(1);
});

/** A vertex takes the figure with it — the key asks in the same words the menu uses. */
test('Delete asks first over a vertex', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  await clickScene(page, spot);
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'point');

  await page.keyboard.press('Delete');
  const question = page.getByRole('dialog');
  await expect(question).toContainText('Удалить вершину A?');
  await question.getByRole('button', { name: 'Оставить как есть' }).click();
  await expect(page.locator('.viewport-labels .scene-label__name').filter({ hasText: /^A$/ })).toHaveCount(1);
});

/** The digits are the keyboard way into the tools; inside a field they stay digits. */
test('digits switch tools, and inside a text field they do not', async ({ page }) => {
  const rail = page.locator('.toolrail');
  await page.keyboard.press('2');
  await expect(rail.getByRole('button', { name: 'Поставить точку', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('3');
  await expect(rail.getByRole('button', { name: 'Строить отрезки' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('1');
  await expect(rail.getByRole('button', { name: 'Выбор объектов' })).toHaveAttribute('aria-pressed', 'true');

  await openFigureEditor(page);
  const coordinate = vertexInputs(page).first();
  await coordinate.click();
  const before = await coordinate.inputValue();
  await page.keyboard.press('2');
  await expect(rail.getByRole('button', { name: 'Поставить точку', exact: true })).toHaveAttribute('aria-pressed', 'false');
  expect(await coordinate.inputValue()).not.toBe(before);
});

/**
 * A click asks about an object; it does not publish the answer. What matters is checked
 * here: neither the drawing nor the column names a size until asked, the reveal in the
 * inspector closes again on the next object, and once the switch is on the label on the
 * drawing and the row of the inspector are one and the same text.
 */
test('the selected object keeps its size closed until it is asked for', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  await clickScene(page, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'edge');
  const measure = page.locator('.viewport-labels .scene-label--measure');
  // Выбранное ребро названо, но не измерено: ни в сцене, ни в колонке.
  await expect(measure).toHaveCount(0);
  await expect(inspector.getByTestId('measure-row')).toHaveCount(0);

  await revealMeasures(inspector);
  const length = inspector.getByTestId('measure-row').first();
  await expect(length).toContainText('Длина');
  // Раскрытие спрашивает про этот объект, а не про все: чертёж остаётся чистым.
  await expect(measure).toHaveCount(0);

  // Следующий объект снова закрыт — открытое однажды не открыто навсегда.
  await clickScene(page, SPOT.faceFree);
  await expect(inspector).toHaveAttribute('data-inspects', 'face');
  await expect(inspector.getByTestId('measure-row')).toHaveCount(0);

  // Переключатель — намеренный показ: подпись встаёт у самой грани и слово в слово
  // повторяет строку инспектора.
  const toggle = await displaySwitch(page, 'Длины и площади');
  await toggle.click();
  await closeDisplayMenu(page);
  await expect(measure).toHaveCount(1);
  await revealMeasures(inspector);
  const area = inspector.getByTestId('measure-row').first();
  await expect(area).toContainText('Площадь');
  await expect(measure).toHaveText(await area.locator('dd').innerText());

  // Nothing is selected, so there is nothing to label.
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(bounds.x + 12, bounds.y + bounds.height - 12);
  await nextFrames(page);
  await expect(inspector).toHaveCount(0);
  await expect(measure).toHaveCount(0);

  // Ребро подписано той же записью, что и в колонке.
  await clickScene(page, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  await expect(inspector).toHaveAttribute('data-inspects', 'edge');
  await revealMeasures(inspector);
  await expect(measure).toHaveText(
    await inspector.getByTestId('measure-row').first().locator('dd').innerText(),
  );
});

/**
 * Скрыть построение и вернуть его.
 *
 * Проверяется всё, чего не видно модульным тестам: объект уходит с холста вместе со
 * своей подписью, перестаёт ловить щелчки, остаётся в каталоге с пометкой, возвращается
 * общим Ctrl+Z и переживает перезагрузку страницы.
 */
test('скрытая точка уходит с чертежа, остаётся в каталоге и возвращается', async ({ page }) => {
  // Точка на грани, а не внутри тела: изнутри её закрывала бы сама грань.
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, await faceSpot(page));
  await openObjectCatalog(page);
  const row = page.getByTestId('point-row');
  await expect(row).toHaveCount(1);
  const name = ((await row.locator('strong').textContent()) ?? '').trim();
  const label = page
    .locator('.viewport-labels .scene-label')
    .filter({ has: page.locator('.scene-label__name', { hasText: new RegExp(`^${name}$`) }) });
  await expect(label).toHaveCount(1);

  // Где точка лежит на холсте, сцена отвечает сама.
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, name, { preferInterior: true });
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  const at = { x: bounds.x + bounds.width * spot[0], y: bounds.y + bounds.height * spot[1] };

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(`Точка ${name}`);
  await menu.getByRole('menuitem', { name: 'Скрыть точку' }).click();

  // Точка ушла с холста целиком — вместе со своей подписью.
  await expect(label).toHaveCount(0);
  // И перестала быть активной областью: щелчок в её месте её больше не находит.
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await expect(menu.locator('.scene-context-menu__title')).not.toHaveText(`Точка ${name}`);
  await page.keyboard.press('Escape');

  // В каталоге она осталась и говорит о себе.
  await openObjectCatalog(page);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('не на чертеже');
  await expect(page.getByTestId('visibility-toggle').first()).toHaveAttribute('aria-label', 'Показать точку');

  // Ctrl+Z отменяет скрытие наравне с любой правкой сцены.
  await page.keyboard.press('Control+z');
  await expect(label).toHaveCount(1);

  // Скрываем снова — теперь глазом каталога — и перезагружаем страницу.
  await openObjectCatalog(page);
  await page.getByTestId('visibility-toggle').first().click();
  await expect(label).toHaveCount(0);
  await waitForSavedDraft(page, '"hidden":true');
  await page.reload();
  await waitForScene(page);
  await expect(label).toHaveCount(0);

  // «Показать всё скрытое» стоит в меню пустого места и возвращает построение.
  await page.mouse.click(bounds.x + 12, bounds.y + 12, { button: 'right' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Сцена');
  await menu.getByRole('menuitem', { name: 'Показать всё скрытое' }).click();
  await expect(label).toHaveCount(1);

  // Показывать больше нечего — пункт исчезает.
  await page.mouse.click(bounds.x + 12, bounds.y + 12, { button: 'right' });
  await expect(menu.getByRole('menuitem', { name: 'Показать всё скрытое' })).toHaveCount(0);
});

/** Вершину многогранника скрывать нечем: фигура задана своими вершинами. */
test('у вершины многогранника пункта «Скрыть» нет', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const spot = await findPointSpot(page, 'A');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });

  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText('Вершина A');
  await expect(menu.getByRole('menuitem', { name: /^Скрыть/ })).toHaveCount(0);

  // И в каталоге у вершин глаза нет, а у построений он есть.
  await page.keyboard.press('Escape');
  await openObjectCatalog(page);
  const vertices = page.locator('[data-catalog-group="vertices"]');
  await vertices.locator('.catalog-group__toggle').click();
  await expect(vertices.getByTestId('visibility-toggle')).toHaveCount(0);
});

/**
 * Where each vertex name stands and how deep it lies.
 *
 * The label layer writes a `z-index` onto every name from its distance to the camera —
 * the nearest name wins. So the depth order of two names on one vertical is the plain
 * answer to «which side is the camera on».
 */
async function labelPlaces(page: Page): Promise<Record<string, { x: number; y: number; depth: number }>> {
  return await page.evaluate(() => {
    const places: Record<string, { x: number; y: number; depth: number }> = {};
    for (const label of document.querySelectorAll<HTMLElement>('.viewport-labels [data-point-label]')) {
      const name = label.querySelector('.scene-label__name')?.textContent ?? '';
      const box = label.getBoundingClientRect();
      places[name] = {
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
        depth: Number(getComputedStyle(label).zIndex) || 0,
      };
    }
    return places;
  });
}

/**
 * The view from below is a viewpoint of its own, not a mirror the teacher has to imagine.
 *
 * A round body shows nothing of its lower base from above: whatever is drawn on it is
 * behind the body itself. The bottom view answers that, and it has to be as sound as the
 * top one — a camera looking straight along `Oz` meets its own up vector, and a degenerate
 * basis would leave the drawing empty rather than upside down.
 */
test('the view from below stands opposite the view from above', async ({ page }) => {
  const inFrame = async (): Promise<boolean> => {
    const frame = await canvas(page).boundingBox();
    const places = await labelPlaces(page);
    const names = Object.values(places);
    if (!frame || names.length < 8) return false;
    return names.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)
      && x >= frame.x && x <= frame.x + frame.width && y >= frame.y && y <= frame.y + frame.height);
  };

  await chooseCameraView(page, 'сверху');
  await nextFrames(page);
  expect(await inFrame(), 'the top view holds the figure inside the frame').toBe(true);
  const above = await labelPlaces(page);
  // Looking along an axis, its letter would sit in the middle of the figure and be read
  // as a label of what lies under it, so it is not drawn — from either side of Oz.
  await expect(page.locator('[data-axis-label="z"]')).toBeHidden();

  await chooseCameraView(page, 'снизу');
  await nextFrames(page);
  expect(await inFrame(), 'the bottom view holds the figure inside the frame').toBe(true);
  const below = await labelPlaces(page);
  await expect(page.locator('[data-axis-label="z"]')).toBeHidden();

  // The base is seen from the other side: B and D swap sides of the screen, and the
  // column they stand in does not move.
  expect(above.B.y - above.D.y).toBeGreaterThan(40);
  expect(below.D.y - below.B.y).toBeGreaterThan(40);
  expect(Math.abs((above.B.x - above.D.x) - (below.B.x - below.D.x))).toBeLessThan(60);

  // And the camera really is underneath: the bottom of the cube is now the near side.
  expect(above['A₁'].depth).toBeGreaterThan(above.A.depth);
  expect(below.A.depth).toBeGreaterThan(below['A₁'].depth);
});

// The standard isometry turns about the vertical for a figure it would draw with a face
// nearly edge-on: a regular triangular prism and a regular tetrahedron stood with one face
// collapsed into a line (the vertices behind it hid each other and the solid read as a flat
// triangle) until the view was chosen per figure (`src/scene/isoView.ts`).
for (const { template, faces } of [
  { template: 'prism', faces: [['A', 'B', 'B1'], ['B', 'C', 'B1'], ['C', 'A', 'C1']] },
  { template: 'tetrahedron', faces: [['A', 'B', 'C'], ['A', 'B', 'D'], ['B', 'C', 'D'], ['C', 'A', 'D']] },
] as const) {
  test(`the first view of a regular ${template} shows none of its faces edge-on`, async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    await openFigureEditor(page);
    await page.getByLabel('Заготовка фигуры').selectOption(template);
    await expect.poll(async () => (await pointLabelAnchors(page)).length).toBeGreaterThanOrEqual(4);
    await nextFrames(page, 6);
    const places = Object.fromEntries((await pointLabelAnchors(page)).map(({ id, x, y }) => [id, [x, y]]));
    // The faces of a regular figure have one true area, so the drawn areas show how much of each survives.
    const areas = faces.map(([a, b, c]) => Math.abs(
      (places[b][0] - places[a][0]) * (places[c][1] - places[a][1])
      - (places[c][0] - places[a][0]) * (places[b][1] - places[a][1]),
    ) / 2);
    expect(Math.min(...areas) / Math.max(...areas), `${template}: ${areas.map(Math.round)}`).toBeGreaterThan(0.2);
  });
}
