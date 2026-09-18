import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { clickScene, closeDisplayMenu, copyShareLink, displaySwitch, openObjectCatalog, openFigureEditor, pointDefs, SPOT, waitForScene, openTaskFields } from './helpers';

/**
 * Оформление линий. Проверяется на развёртке: в SVG цвет и толщина видны прямо
 * в разметке, а в WebGL-сцене их из браузерного теста не разобрать — за неё
 * отвечают модульные тесты правила видимости.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page);
});

test('глобальное предупреждение остаётся поверх открытого окна', async ({ page }) => {
  // Проверяем настоящее quota-warning из repository-контракта. URL с повреждённой
  // ссылкой теперь закономерно открывает отдельный fail-closed link flow, а не этот banner.
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, 'estimate', {
      configurable: true,
      value: async () => ({ usage: 81, quota: 100 }),
    });
  });
  await page.reload();
  await waitForScene(page);

  const warning = page.locator('.storage-warning');
  await expect(warning).toBeVisible();
  await page.getByRole('button', { name: 'Справка' }).click();
  await expect(page.getByRole('dialog', { name: 'Как работать с площадкой' })).toBeVisible();

  const warningIsOnTop = await warning.evaluate((node) => {
    const bounds = node.getBoundingClientRect();
    const topmost = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    return topmost === node || node.contains(topmost);
  });
  expect(warningIsOnTop).toBe(true);
});

/**
 * Где кончается нарисованная линия — два её конца, как их записал SVG.
 *
 * Пара упорядочена по самим координатам, а не по тому, какой конец записан первым:
 * стрелка ставится у конца `b`, и линия, ставшая вектором, вполне может прийти на чертёж
 * концами в другом порядке. Вопрос здесь не об этом, а о том, дотянулась ли линия до
 * вершины.
 */
async function lineEnds(line: Locator): Promise<string[]> {
  const at = await Promise.all(['x1', 'y1', 'x2', 'y2'].map((name) => line.getAttribute(name)));
  return [`${at[0]},${at[1]}`, `${at[2]},${at[3]}`].sort();
}

/** Кнопка возврата подписана местом, куда ведёт, поэтому берётся позицией в шапке. */
function backFromInspector(page: Page) {
  return page.locator('.column--left .context-panel__head .btn').first();
}

/** Проводит диагональ грани и открывает её единый инспектор из каталога объектов. */
async function drawAndOpenStyle(page: Page): Promise<void> {
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, SPOT.faceFree);
  await clickScene(page, SPOT.faceFreeOther);
  await expect(page.getByTestId('segment-inspector')).toHaveCount(0);

  await openObjectCatalog(page);
  // Последняя строка в группе «Линии» — только что проведённый отрезок.
  await page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row').last().click();
  await expect(page.getByTestId('segment-inspector')).toHaveCount(1);
}

test('единый инспектор управляет геометрией, вектором и удалением', async ({ page }) => {
  await drawAndOpenStyle(page);
  const inspector = page.getByTestId('segment-inspector');
  // Имя объекта живёт в шапке маршрута колонки: у инспектора своей шапки больше нет.
  // Существительное в имени следует объекту, а не тому, в каком порядке его создали:
  // сейчас это обычное построение, и названо оно отрезком.
  const name = page.locator('.context-panel__head strong');
  await expect(name).toHaveText(/^Отрезок /);

  // Все элементы управления пригодны для мыши, касания и интерактивной доски.
  for (const button of await inspector.getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(40);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  }

  // Продолжение — действие, а не оформление: одно нажатие с видимым результатом,
  // и подпись говорит, что сделает следующее. Так же оно доступно и под правой кнопкой.
  await inspector.getByRole('button', { name: 'Продолжить прямую' }).click();
  await expect(inspector.getByRole('button', { name: 'Убрать продолжение' })).toHaveAttribute('aria-pressed', 'true');
  // Продолженная за концы линия — прямая, и в шапке она названа прямой.
  await expect(name).toHaveText(/^Прямая /);

  // Происхождение линии не является редактируемым оформлением.
  await expect(inspector.getByRole('button', { name: 'Ребро', exact: true })).toHaveCount(0);
  await expect(inspector.getByRole('button', { name: 'Построение', exact: true })).toHaveCount(0);

  const arrow = inspector.getByRole('button', { name: /^Вектор .+ → .+$/ });
  const reverse = inspector.getByRole('button', { name: /^Обратить вектор:/ });
  await arrow.click();
  await expect(inspector.getByRole('button', { name: 'Продолжить прямую' })).toHaveAttribute('aria-pressed', 'false');
  // Стрелка снимает продолжение и меняет само слово: это уже вектор.
  await expect(name).toHaveText(/^Вектор /);

  /*
   * Обращение переставляет концы там, где живёт направление, — у стрелки, — и вместе с
   * ними имя. Неориентированные слова «отрезок» и «прямая» имя держат: линия через A и C
   * называется AC, с какого конца её ни начни. Слово «вектор» ориентированное, и вектор
   * из C в A — это CA: назвать его канонически значило бы утверждать о нём неправду.
   * Буквы берутся со страницы, а не пишутся здесь, чтобы проверялось согласие
   * переключателя, обращения и шапки, а не то, как в этот раз назвали куб.
   */
  const [from, to] = ((await arrow.textContent()) ?? '')
    .replace('Вектор ', '').split('→').map((end) => end.trim());
  expect(from).not.toBe('');
  await expect(name).toHaveText(`Вектор ${from}${to}`);
  await reverse.click();
  await expect(arrow).toHaveText(`Вектор ${to} → ${from}`);
  await expect(reverse).toHaveText(`Обратить вектор: ${from} → ${to}`);
  // Обращённая стрелка — другой вектор, и назван он по-другому.
  await expect(name).toHaveText(`Вектор ${to}${from}`);

  // Продолженная прямая снова снимает вектор: у прямой нет конечной стрелки.
  await inspector.getByRole('button', { name: 'Продолжить прямую' }).click();
  await expect(name).toHaveText(/^Прямая /);

  await backFromInspector(page).click();
  // Приметы линии видны в строке каталога, а созданные для неё точки — своей группой.
  await expect(page.getByTestId('segment-row').filter({ hasText: 'прямая' })).toHaveCount(1);
  await expect(pointDefs(page)).toHaveCount(2);

  await page.getByTestId('segment-row').filter({ hasText: 'прямая' }).click();
  // Удаляют то, что выбрано, и подпись называет это тем же словом, что и строка списка.
  await inspector.getByRole('button', { name: 'Удалить прямую' }).click();
  // Выделение исчезает вместе с объектом и возвращает колонку туда, откуда пришли.
  await expect(inspector).toHaveCount(0);
  await expect(page.locator('[data-catalog-group="drawn"]')).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(0);
});

test('«убрать построенные» удаляет отрезки вместе с созданными для них точками', async ({ page }) => {
  await drawAndOpenStyle(page);
  await backFromInspector(page).click();
  await expect(pointDefs(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'убрать построенные' }).click();
  await expect(page.locator('[data-catalog-group="drawn"]')).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(0);
});

/**
 * A line's width as the viewer sees it: in the drawing's own steps, not in the attribute.
 *
 * The widths of both flat drawings are CSS rules, and a presentation attribute loses to any
 * of them — checking the attribute would confirm the markup rather than the picture, which
 * is exactly how a bold line once stopped being bold without failing a single test.
 */
async function drawnWidth(line: import('@playwright/test').Locator): Promise<number> {
  return line.evaluate((element) => {
    const svg = (element as SVGElement).ownerSVGElement ?? element;
    const scale = Number.parseFloat(getComputedStyle(svg).getPropertyValue('--flat-line')) || 1;
    return Number.parseFloat(getComputedStyle(element).strokeWidth) / scale;
  });
}

test('цвет и жирность отрезка доходят до развёртки', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет красный/ }).click();
  await page.getByRole('button', { name: 'Сделать отрезок жирным' }).click();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  // Clear the selection: a selected line is drawn in the drawing's own colour and width,
  // while the question here is its ordinary look — the one the class sees.
  await page.keyboard.press('Escape');
  const line = page.locator('.net-drawn').first();
  await expect(line).toHaveAttribute('stroke', '#e11d48');
  expect(await drawnWidth(line)).toBeCloseTo(4.5, 5);

  // And on the second flat drawing — by the same rule and at the same width.
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await page.getByLabel('Относительно чего строить чертёж').selectOption({ label: 'A' });
  const drawn = page.locator('.proj-drawn').first();
  await expect(drawn).toHaveAttribute('stroke', '#e11d48');
  expect(await drawnWidth(drawn)).toBeCloseTo(4.5, 5);
});

test('вектор рисует стрелку на конце', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('flat-arrow')).toHaveCount(0);

  await page.locator('.center-tabs').getByRole('button', { name: 'Фигура', exact: true }).click();
  await page.getByRole('button', { name: /^Вектор .+ → .+$/ }).click();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('flat-arrow').first()).toBeVisible();
});

/**
 * Стрелка на ребре не укорачивает ребро.
 *
 * У проведённого вектора линия не доходит до конца, освобождая место острию. У ребра
 * конец — это вершина, где сходятся другие рёбра, и та же уступка оставила бы в каркасе
 * дыру: ребро рисуется целиком, а остриё ставится прямо в вершину. Проверяется на
 * выносном чертеже — там концы линии записаны в разметке, а не в пикселях.
 */
test('вектор по ребру рисуется во всю длину и не разрывает каркас', async ({ page }) => {
  await openObjectCatalog(page);
  const edges = page.locator('[data-catalog-group="edges"]');
  await edges.locator('.catalog-group__toggle').click();
  await edges.locator('.object-row').filter({ hasText: 'AA₁' }).first().click();
  await expect(page.locator('.context-panel__head strong')).toHaveText('Ребро AA₁');

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  // Взгляд из вершины: вдоль диагонали куба ни одно ребро не видно с ребра,
  // и выбранное AA₁ имеет на чертеже собственную длину.
  await page.getByLabel('Относительно чего строить чертёж').selectOption({ label: 'A' });

  const drawn = page.locator('[data-testid="projection-edge"][data-selected="true"]');
  await expect(drawn).toHaveCount(1);
  await expect(drawn.getByTestId('flat-arrow')).toHaveCount(0);
  const before = await lineEnds(drawn.locator('line'));

  await page.getByRole('button', { name: /^Вектор .+ → .+$/ }).click();
  // Стрелка появилась, а концы линии не сдвинулись ни на единицу чертежа.
  await expect(drawn.getByTestId('flat-arrow')).toHaveCount(1);
  expect(await lineEnds(drawn.locator('line'))).toEqual(before);
  // Ребро названо тем, чем стало, и обратить вектор можно тем же действием, что у линии.
  await expect(page.locator('.context-panel__head strong')).toHaveText(/^Вектор /);
  await expect(page.getByRole('button', { name: /^Обратить вектор:/ })).toBeVisible();
});

test('оформление одинаково на развёртке и на выносном чертеже', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет зелёный/ }).click();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.locator('.net-drawn').first()).toHaveAttribute('stroke', '#22c55e');

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  // Смотрим из вершины: при взгляде на основание боковая грань видна с ребра,
  // и лежащий на ней отрезок вырождается в точку — показывать было бы нечего.
  await page.getByLabel('Относительно чего строить чертёж').selectOption({ label: 'A' });
  await expect(page.locator('.proj-drawn').first()).toHaveAttribute('stroke', '#22c55e');
});

test('оформление переживает ссылку на задачу', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет синий/ }).click();
  await page.getByRole('button', { name: 'Сделать отрезок жирным' }).click();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const url = await copyShareLink(page);
  expect(url).toContain('#s=');

  await page.goto(url);
  const linkDialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(linkDialog).toBeVisible();
  await linkDialog.getByRole('button', { name: 'Открыть', exact: true }).click();
  await expect(linkDialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await waitForScene(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const line = page.locator('.net-drawn').first();
  await expect(line).toHaveAttribute('stroke', '#2563eb');
  expect(await drawnWidth(line)).toBeCloseTo(4.5, 5);
});

test('«пунктир» включён сразу и по-прежнему выключается', async ({ page }) => {
  const toggle = await displaySwitch(page, 'пунктир');
  await expect(toggle).toHaveCount(1);
  await expect(toggle.locator('input')).toBeChecked();

  await toggle.click();
  await expect(toggle.locator('input')).not.toBeChecked();
  // Сцена пережила переключение: пересчёт видимости идёт в том же кадре.
  await expect(page.locator('.viewport canvas')).toBeVisible();

  await toggle.click();
  await expect(toggle.locator('input')).toBeChecked();
});

test('appearance presets switch a coherent set of drawing flags', async ({ page }) => {
  await page.locator('.center-status').getByRole('button', { name: 'Оформление' }).click();
  const menu = page.locator('.display-settings');

  const defaultView = menu.getByRole('button', { name: 'По умолчанию' });
  await expect(defaultView).toHaveAttribute('aria-pressed', 'true');

  await menu.getByRole('button', { name: 'Чистый чертёж' }).click();
  await expect(menu.getByText('Оси', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await expect(menu.getByText('Сетка', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await expect(menu.getByText('Названия вершин', { exact: true }).locator('..').locator('input')).toBeChecked();

  await defaultView.click();
  await expect(menu.getByText('Координаты', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await expect(menu.getByText('Оси', { exact: true }).locator('..').locator('input')).toBeChecked();
  await expect(menu.getByText('Сетка', { exact: true }).locator('..').locator('input')).toBeChecked();

  await menu.getByRole('button', { name: 'Координатный' }).click();
  await expect(menu.getByText('Координаты', { exact: true }).locator('..').locator('input')).toBeChecked();
  await expect(menu.getByText('Оси', { exact: true }).locator('..').locator('input')).toBeChecked();
  await expect(menu.getByText('Сетка', { exact: true }).locator('..').locator('input')).toBeChecked();

  await menu.getByRole('button', { name: 'Каркас', exact: true }).click();
  await expect(menu.getByText('Заливка поверхностей', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await expect(menu.getByRole('button', { name: 'Каркас', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('начало координат не дублирует имя вершины', async ({ page }) => {
  const origin = page.locator('[data-axis-label="O"]');
  const pointA = page.locator('[data-point-label]').filter({ hasText: /^A$/ }).first();
  await expect(pointA).toBeVisible();
  await expect(origin).toBeHidden();
});

test('secondary text remains readable at classroom distance', async ({ page }) => {
  // Заполним условие, чтобы на экране оказались и счётчик шага, и статус решения.
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(page);
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await expect(page.locator('.center-status')).toContainText('«Решить» в правой колонке');
  await expect(page.locator('.center-status .status__mode')).toHaveCount(0);
  await page.getByRole('button', { name: 'Решить' }).click();

  const measured = await page
    .locator('.save-status, .slot__count, .steps-controls__counter, .steps-controls__done, .hint, .status')
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => (node as HTMLElement).offsetParent !== null)
        .map((node) => {
          const style = getComputedStyle(node);
          return { color: style.color, size: Number.parseFloat(style.fontSize), text: node.textContent ?? '' };
        }),
    );

  expect(measured.length).toBeGreaterThan(0);
  for (const item of measured) {
    // #5b6b80 — вторичный токен: 5,4:1 на панели, WCAG AA для обычного текста.
    expect(item.color, item.text).toBe('rgb(91, 107, 128)');
    expect(item.size, item.text).toBeGreaterThanOrEqual(12.5);
  }
});

test('выключенная кнопка отличается цветом, а не одной прозрачностью', async ({ page }) => {
  const undo = page.getByRole('button', { name: 'Отменить', exact: true });
  await expect(undo).toBeDisabled();

  const style = await undo.evaluate((node) => {
    const computed = getComputedStyle(node);
    return { color: computed.color, opacity: computed.opacity };
  });
  expect(style.opacity).toBe('1');
  expect(style.color).toBe('rgb(134, 149, 168)');
});

/**
 * Закраска грани.
 *
 * Проверяется на плоских чертежах по той же причине, что и оформление линий: в SVG цвет
 * стоит прямо в разметке. Выключатель «Заливка поверхностей» проверяется здесь же —
 * у грани он закраску снимает, и это противоположно правилу для сечения, поэтому
 * разницу нужно видеть глазами теста, а не только в комментарии.
 */
test('закраска грани доходит до развёртки и до выносного чертежа', async ({ page }) => {
  /** Открыть каталог и выбрать первую грань: группа «Грани» свёрнута по умолчанию. */
  const selectFirstFace = async (): Promise<void> => {
    await openObjectCatalog(page);
    const faces = page.locator('[data-catalog-group="faces"]');
    const toggle = faces.locator('.catalog-group__toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await faces.locator('.object-row').first().click();
  };
  await selectFirstFace();

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'face');
  await inspector.getByRole('button', { name: /^Цвет красный/ }).click();

  await page.locator('.center-tabs').getByRole('button', { name: 'Развёртка', exact: true }).click();
  const netPainted = page.locator('[data-testid="net-face"][data-painted="true"]');
  await expect(netPainted).toHaveCount(1);
  await expect(netPainted).toHaveAttribute('fill', '#e11d48');

  await page.locator('.center-tabs').getByRole('button', { name: 'Проекция', exact: true }).click();
  const projPainted = page.locator('[data-testid="projection-face"][data-painted="true"]');
  await expect(projPainted).toHaveCount(1);
  await expect(projPainted).toHaveAttribute('fill', '#e11d48');

  // Снятая заливка убирает грань с чертежа, а с ней и её цвет: красить нечего.
  await (await displaySwitch(page, 'Заливка поверхностей')).click();
  await closeDisplayMenu(page);
  await expect(page.getByTestId('projection-face')).toHaveCount(0);

  // «Обычный» возвращает грани общую заливку, а не второй цвет.
  await (await displaySwitch(page, 'Заливка поверхностей')).click();
  await closeDisplayMenu(page);
  await page.locator('.center-tabs').getByRole('button', { name: 'Фигура', exact: true }).click();
  await selectFirstFace();
  await inspector.getByRole('button', { name: /^Цвет обычный/ }).click();
  await page.locator('.center-tabs').getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.locator('[data-testid="projection-face"][data-painted="true"]')).toHaveCount(0);
});
