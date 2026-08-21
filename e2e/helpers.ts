import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Общие приёмы работы со страницей. Главное здесь — щелчки по сцене:
 * координаты задаются долями от размера канваса, чтобы не зависеть от разрешения.
 */

/** Точки на грани куба в изометрии — доли ширины и высоты канваса. */
export const SPOT = {
  /** Левая грань, в стороне от вершин, середин рёбер и центра. */
  faceFree: [0.32, 0.62],
  /** Левая грань, другое место — чтобы получилась вторая точка. */
  faceFreeOther: [0.29, 0.5],
  /** Ещё одно место на левой грани. */
  faceThird: [0.36, 0.56],
  /** Правая грань. */
  rightFace: [0.62, 0.55],
  /** Верхняя грань — её обход вершин противоположен передним. */
  topFace: [0.5, 0.34],
} as const;

/**
 * Точное место щелчка зависит от кадра камеры и размера окна, поэтому проверяется
 * форма результата: точка на грани с долями, кратными четверти, вдоль названных рёбер.
 * После сокращения дроби знаменатель бывает только 1, 2 или 4.
 */
export const ON_FACE_SNAPPED =
  /^на грани [A-Z0-9]+: -?\d+(\/[24])? по [A-Z0-9]+, -?\d+(\/[24])? по [A-Z0-9]+$/;

/** То же, но с приближёнными значениями — так выглядит выключенная привязка. */
export const ON_FACE_FREE = /^на грани [A-Z0-9]+: -?\d+\.\d+ по [A-Z0-9]+, -?\d+\.\d+ по [A-Z0-9]+$/;

/** Точка на ребре: «на ребре AB, 1 : 3 от A». */
export const ON_EDGE = /^на ребре [A-Z0-9]+, \d+ : \d+ от [A-Z0-9]+$/;

export function canvas(page: Page): Locator {
  return page.locator('.viewport canvas');
}

/** Переключатель по подписи: сам чекбокс скрыт оформлением, нажатие ловит подпись. */
export function sceneSwitch(page: Page, label: string): Locator {
  return page.locator('label.switch').filter({ hasText: label });
}

/**
 * Переключатель показа объёмного чертежа лежит в списке под кнопкой «Оформление»
 * в строке подсказки — постоянной полосы под сценой у них больше нет.
 */
export async function displaySwitch(page: Page, label: string): Promise<Locator> {
  const button = page.locator('.center-status').getByRole('button', { name: 'Оформление' });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  return page.locator('.popover__panel').locator('label.switch').filter({ hasText: label });
}

/** Закрыть список показа: пока он открыт, он закрывает собой угол чертежа. */
export async function closeDisplayMenu(page: Page): Promise<void> {
  const button = page.locator('.center-status').getByRole('button', { name: 'Оформление' });
  if ((await button.getAttribute('aria-expanded')) === 'true') await page.keyboard.press('Escape');
}

/**
 * Подписи плоского чертежа остаются открытым рядом поверх него. Ряд у каждого
 * чертежа свой — и «длины» развёртки, и «длины» выносного чертежа зовутся
 * одинаково, поэтому панель указывается явно.
 */
export function flatSwitch(page: Page, label: string, panel: '.net-panel' | '.proj-panel'): Locator {
  return page.locator(panel).locator('label.switch').filter({ hasText: label });
}

/**
 * Wait for the frames the answer to a scene gesture is drawn in.
 *
 * The scene answers a pointer event in animation frames, not in milliseconds: drag
 * moves are collected and dispatched once per frame, and the drawing itself is painted
 * from `requestAnimationFrame`. Waiting for the frames waits exactly as long as they
 * take — a few milliseconds here, much longer on a loaded CI runner with software
 * rendering — instead of a fixed sleep that is either wasted or too short.
 */
export async function nextFrames(page: Page, count = 2): Promise<void> {
  await page.evaluate(
    (frames) => new Promise<void>((resolve) => {
      let left = frames;
      const step = () => (left -= 1) > 0 ? requestAnimationFrame(step) : resolve();
      requestAnimationFrame(step);
    }),
    count,
  );
}

/** Размеры холста — по ним доли превращаются в экранные точки. */
async function canvasBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Канвас сцены не отрисован');
  return box;
}

/** Щелчок по сцене в долях от размеров канваса. */
export async function clickScene(page: Page, [fx, fy]: readonly [number, number]): Promise<void> {
  const box = await canvasBox(page);
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await nextFrames(page);
}

/**
 * Что сцена обещает поставить в этом месте холста, или null, если ничего.
 * Требует режима, в котором подсветка вообще работает: «Ставить точки» или
 * «Строить отрезки».
 */
export async function previewAt(
  page: Page,
  [fx, fy]: readonly [number, number],
  box?: { x: number; y: number; width: number; height: number },
): Promise<string | null> {
  const at = box ?? (await canvasBox(page));
  await page.mouse.move(at.x + at.width * fx, at.y + at.height * fy);
  const preview = page.locator('.viewport-labels .scene-label--preview');
  // Пустой ответ — законный: над этим местом сцена не обещает ничего. Поэтому его
  // нельзя ждать таймаутом, и вместо ожидания даётся второй кадр: если подпись
  // должна была появиться, она появится в нём.
  for (const frames of [2, 3]) {
    await nextFrames(page, frames);
    if ((await preview.count()) > 0) return await preview.first().textContent();
  }
  return null;
}

/** Сетка проб по холсту — по ней ищут место с нужным поведением. */
const PROBES: [number, number][] = [0.58, 0.5, 0.66, 0.42].flatMap((fy) =>
  [0.34, 0.4, 0.28, 0.46].map((fx): [number, number] => [fx, fy]),
);

/**
 * Места внутри видимых граней — в долях от размеров канваса.
 *
 * Готовые доли из `SPOT` привязаны к пропорциям холста: стоит центру поделиться
 * между двумя чертежами, и та же доля уезжает с грани на ребро или на пустое место.
 * Поэтому места спрашиваем у самой сцены: ведём указателем по пробам и берём те,
 * над которыми она обещает точку на грани. Требует режима «Ставить точки».
 */
export async function faceSpots(page: Page, limit = PROBES.length): Promise<[number, number][]> {
  const box = await canvasBox(page);
  const found: [number, number][] = [];
  for (const probe of PROBES) {
    // «… по AB, … по AD» — обещание точки на грани, а не на ребре и не поверх вершины.
    if (/ по /.test((await previewAt(page, probe, box)) ?? '')) found.push(probe);
    if (found.length >= limit) break;
  }
  return found;
}

/** Первое такое место: перебор останавливается на нём, остальные пробы не нужны. */
export async function faceSpot(page: Page): Promise<[number, number]> {
  const [first] = await faceSpots(page, 1);
  if (!first) throw new Error('Свободного места на грани не нашлось');
  return first;
}

/**
 * Раздел «Дополнительные точки» свёрнут, пока точек нет: defaultOpen вычисляется
 * один раз при монтировании. Поэтому раскрываем не щелчком вслепую, а по состоянию.
 */
export async function openExtraPoints(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Дополнительные точки' });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** Раздел окружностей открыт: сам он открывается только когда окружности уже есть. */
export async function openCircles(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Окружности', exact: true });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** Описания дополнительных точек — по ним видно, каким способом задана каждая. */
export function pointDefs(page: Page): Locator {
  return page.getByTestId('point-def');
}

/** Ждём, пока сцена соберётся: канвас есть и вершины куба посчитаны. */
export async function waitForScene(page: Page): Promise<void> {
  await expect(canvas(page)).toBeVisible();
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);
}

/**
 * Wait until the work in progress is written to the draft the platform reopens.
 *
 * Saving is debounced, so a test that navigates away right after typing can outrun the
 * write. The status line is no help here: it describes the version already stored, so
 * between an edit and the write it still reads "saved". What a test has to wait for is
 * the draft on disk — the thing the next page load will read — recognised by a fragment
 * of what was just typed.
 */
export async function waitForSavedDraft(page: Page, fragment: string): Promise<void> {
  await expect.poll(() => readDraft(page), { message: `черновик с «${fragment}»` }).toContain(fragment);
}

/** Черновик на диске одной строкой — по ней узнают и содержимое, и записанную ревизию. */
async function readDraft(page: Page): Promise<string> {
  return await page.evaluate(() => new Promise<string>((resolve) => {
    const opening = indexedDB.open('stereometry-documents-scoped');
    opening.onerror = () => resolve('');
    opening.onsuccess = () => {
      const db = opening.result;
      if (!db.objectStoreNames.contains('draft')) return resolve('');
      const rows = db.transaction('draft', 'readonly').objectStore('draft').getAll();
      rows.onerror = () => resolve('');
      rows.onsuccess = () => { const value = JSON.stringify(rows.result); db.close(); resolve(value); };
    };
  }));
}

/**
 * Wait until the platform reports the work as stored, and say what diverged if it does not.
 *
 * «Сохраняем на устройстве…» means one of two different things: a write in flight, or a
 * screen whose revision the stored draft does not have. The words are the same, so a
 * failure on someone else's machine cannot be told apart from the text alone — the poll
 * therefore carries the revision on screen and the revision on disk with it.
 */
export async function waitForStoredWork(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      const element = page.locator('.save-status');
      const status = ((await element.textContent()) ?? '').replace(/\s+/g, ' ');
      const [revision, documentId, stage] = await Promise.all([
        element.getAttribute('data-revision'),
        element.getAttribute('data-document'),
        element.getAttribute('data-stage'),
      ]);
      const draft = await readDraft(page);
      const stored = /"revision":(\d+)/.exec(draft)?.[1] ?? '—';
      const sameDocument = documentId !== null && draft.includes(documentId);
      return `экран ${revision}/${stage}, черновик ${stored}${sameDocument ? '' : ' (другой документ)'}: ${status}`;
    }, { message: 'работа записана' })
    .toContain('Только на устройстве');
}

/** Перетаскивание по сцене: доли канваса, как и у щелчка. */
export async function dragScene(
  page: Page,
  [fromX, fromY]: readonly [number, number],
  [toX, toY]: readonly [number, number],
): Promise<void> {
  const box = await canvasBox(page);
  await page.mouse.move(box.x + box.width * fromX, box.y + box.height * fromY);
  await page.mouse.down();
  // Несколько шагов: первый уходит на порог, отличающий перетаскивание от щелчка.
  for (let step = 1; step <= 6; step += 1) {
    await page.mouse.move(
      box.x + box.width * (fromX + ((toX - fromX) * step) / 6),
      box.y + box.height * (fromY + ((toY - fromY) * step) / 6),
    );
  }
  await page.mouse.up();
  // Последний кадр переноса накоплен и ещё не разослан: ждём его и отрисовку.
  await nextFrames(page, 3);
}

/**
 * Грубый указатель без мобильной эмуляции.
 *
 * `hasTouch` даёт события касания, но `(pointer: coarse)` при этом продолжает не
 * совпадать, и все правила для доски остаются непроверенными. `isMobile` совпадение
 * даёт, но заодно меняет layout viewport и искажает проверки раскладки. Эмуляция
 * медиа через CDP — единственный рычаг, который делает ровно то, что нужно.
 */
export async function useCoarsePointer(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'pointer', value: 'coarse' },
      { name: 'any-pointer', value: 'coarse' },
      { name: 'hover', value: 'none' },
    ],
  });
}

/**
 * Настоящее касание: Playwright умеет только тап, поэтому палец ведём через CDP.
 * Подшаги обязательны — дрожание пальца отличается от осознанной протяжки не
 * итоговым смещением, а тем, как оно набиралось.
 */
export async function touchDrag(
  page: Page,
  from: { x: number; y: number },
  dx: number,
  dy: number,
  steps = 8,
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    });

  await send('touchStart', from.x, from.y);
  for (let step = 1; step <= steps; step += 1) {
    await send('touchMove', from.x + (dx * step) / steps, from.y + (dy * step) / steps);
  }
  await send('touchEnd', from.x + dx, from.y + dy);
  await nextFrames(page, 3);
}

async function svgPointerPath(
  target: Locator,
  points: { x: number; y: number }[],
  end: 'pointerup' | 'pointercancel' = 'pointerup',
): Promise<void> {
  await expect(target).toHaveAttribute('data-native-pointer-stream', 'ready');
  await target.evaluate((element, input) => {
    const emit = (type: string, point: { x: number; y: number }, buttons: number) => {
      element.dispatchEvent(new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: point.x,
        clientY: point.y,
        pointerId: 41,
        pointerType: 'touch',
        isPrimary: true,
        button: 0,
        buttons,
      }));
    };
    emit('pointerdown', input.points[0], 1);
    for (const point of input.points.slice(1)) emit('pointermove', point, 1);
    emit(input.end, input.points[input.points.length - 1], 0);
  }, { points, end });
  await nextFrames(target.page(), 3);
}

/** SVG pointer handlers without the flaky CDP touch hit-test path. */
export async function svgTouchDrag(target: Locator, from: { x: number; y: number }, dx: number, dy: number, steps = 8): Promise<void> {
  await svgPointerPath(target, Array.from({ length: steps + 1 }, (_, step) => ({
    x: from.x + (dx * step) / steps,
    y: from.y + (dy * step) / steps,
  })));
}

/**
 * Дрожание от центра SVG-многоугольника. Центр и события вычисляются в одной
 * browser task: responsive container query не успевает сделать экранную
 * координату устаревшей между измерением грани и pointerdown.
 */
export async function svgTouchJitterAtPolygon(polygon: Locator, dx: number, dy: number): Promise<void> {
  await expect(polygon).toBeVisible();
  await polygon.evaluate((element, input) => {
    const face = element as SVGPolygonElement;
    const svg = face.ownerSVGElement;
    const matrix = face.getScreenCTM();
    if (!svg || svg.dataset.nativePointerStream !== 'ready' || !matrix || face.points.numberOfItems === 0) {
      throw new Error('SVG polygon is not ready for a pointer gesture');
    }

    let x = 0;
    let y = 0;
    for (let point = 0; point < face.points.numberOfItems; point += 1) {
      x += face.points.getItem(point).x;
      y += face.points.getItem(point).y;
    }
    const center = new DOMPoint(x / face.points.numberOfItems, y / face.points.numberOfItems)
      .matrixTransform(matrix);
    const out = Array.from({ length: 5 }, (_, step) => ({
      x: center.x + (input.dx * step) / 4,
      y: center.y + (input.dy * step) / 4,
    }));
    const points = [...out, ...out.slice(0, -1).reverse()];
    const emit = (type: string, point: { x: number; y: number }, buttons: number) => {
      const hit = document.elementFromPoint(point.x, point.y);
      if (!hit || !svg.contains(hit)) throw new Error('Pointer path left the tested SVG');
      hit.dispatchEvent(new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: point.x,
        clientY: point.y,
        pointerId: 41,
        pointerType: 'touch',
        isPrimary: true,
        button: 0,
        buttons,
      }));
    };
    emit('pointerdown', points[0], 1);
    for (const point of points.slice(1)) emit('pointermove', point, 1);
    emit('pointerup', points[points.length - 1], 0);
  }, { dx, dy });
}

export async function svgTouchCancel(target: Locator, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  await svgPointerPath(target, [from, { x: from.x + dx, y: from.y + dy }], 'pointercancel');
}

/** Кадр плоского чертежа: по нему видно, панорамировали его или нет. */
export async function viewBoxOf(locator: Locator): Promise<number[]> {
  const value = await locator.getAttribute('viewBox');
  if (!value) throw new Error('У чертежа нет viewBox');
  return value.trim().split(/\s+/).map(Number);
}

/**
 * Где на канвасе лежит точка с такой подписью. Экранное место зависит от кадра камеры
 * и размера окна, поэтому берём его от самой подписи: она нарисована рядом с точкой,
 * отступив от центра фигуры. Идём от подписи к центру канваса, пока сцена не покажет
 * курсор `grab` — то есть пока под указателем не окажется перетаскиваемая точка.
 * Требует включённого режима «Двигать точки».
 */
export async function findPointSpot(page: Page, name: string): Promise<[number, number]> {
  const box = await canvas(page).boundingBox();
  // Берём саму подпись, а не строку имени внутри неё: подпись привязана к точке
  // серединой, и её середина не уезжает от того, включены ли координаты.
  const label = await page
    .locator('.viewport-labels .scene-label')
    .filter({ has: page.locator('.scene-label__name', { hasText: new RegExp(`^${name}$`) }) })
    .boundingBox();
  if (!box || !label) throw new Error(`Не найдена подпись точки ${name}`);

  const toX = box.x + box.width / 2 - (label.x + label.width / 2);
  const toY = box.y + box.height / 2 - (label.y + label.height / 2);
  const length = Math.hypot(toX, toY) || 1;

  for (let shift = 0; shift <= 60; shift += 4) {
    const x = label.x + label.width / 2 + (toX / length) * shift;
    const y = label.y + label.height / 2 + (toY / length) * shift;
    await page.mouse.move(x, y);
    if ((await canvas(page).evaluate((el) => el.style.cursor)) !== 'grab') continue;
    // Курсора мало: рядом может оказаться соседняя вершина, и тогда щелчок уйдёт не туда.
    // Кто именно под указателем, сцена говорит сама — именем в углу.
    const readout = page.locator('.scene-readout__name');
    if ((await readout.count()) > 0 && (await readout.first().textContent()) === name) {
      return [(x - box.x) / box.width, (y - box.y) / box.height];
    }
  }
  throw new Error(`Точку ${name} не удалось поймать под курсором`);
}

/** Значения полей таблицы вершин — по ним видно, что именно сдвинулось. */
export function vertexInputs(page: Page): Locator {
  return page.locator('table.coords input');
}

export async function addPointByCoords(page: Page, x: string, y: string, z: string): Promise<void> {
  await page.getByLabel('Способ задания точки').selectOption('coords');
  await page.getByLabel('Координата x новой точки').fill(x);
  await page.getByLabel('Координата y новой точки').fill(y);
  await page.getByLabel('Координата z новой точки').fill(z);
  await page.getByRole('button', { name: 'Добавить точку' }).click();
}

/** Величина длины выбирается списком: «без единицы», «масштаб a», «см» и т. п. */
export async function chooseScale(page: Page, label: string): Promise<void> {
  await page.getByLabel('Единица длины').selectOption({ label });
}

/**
 * Ссылка на сцену. Без аккаунта площадка кладёт сцену прямо в адрес — именно эту
 * форму и проверяют тесты: облака в офлайн-сборке нет.
 */
export async function copyShareLink(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Поделиться' }).click();
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await page.getByRole('button', { name: 'Копировать' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole('dialog', { name: 'Поделиться сценой' }).getByRole('button', { name: 'Готово' }).click();
  return url;
}
