import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { canvas, nextFrames, sceneSwitch, waitForScene } from './helpers';

/**
 * Раскладка. Проверяется то, чего не видит модуль: что рабочий чертёж не сжимается
 * до непригодной ширины, что страница не превращается в длинный документ и что
 * переход через порог не меняет процесс скачком.
 */

async function open(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await waitForScene(page);
  await nextFrames(page);
}

/** Ширина плоского чертежа рядом с фигурой. */
async function flatWidth(page: Page): Promise<number> {
  const box = await page.getByTestId('net').boundingBox();
  return box?.width ?? 0;
}

/** Насколько страница шире окна: 0 — горизонтальной прокрутки нет. */
async function horizontalOverflow(page: Page): Promise<number> {
  return await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/**
 * Текст заметно шире расчётного — но одинаково на любой машине.
 *
 * Ширину подписей задаёт системный шрифт, а он у каждой машины свой: те же слова
 * на runner'е меряются шире, чем на рабочем ноутбуке, и раскладка, сходившаяся
 * впритык, ломалась там, где её никто не видел. Разрядка добавляет ту же ширину,
 * но предсказуемо, поэтому запас проверяется здесь, а не выясняется в чужом CI.
 */
const WIDE_TEXT = 'body, button, input, select, textarea { letter-spacing: 1px; }';

/** Пары групп верхней панели, наехавшие друг на друга. */
async function topbarOverlaps(page: Page): Promise<string[]> {
  return await page.evaluate(() => {
    const boxes = ['.topbar__brand', '.topbar__scene', '.topbar__history', '.topbar__save', '.topbar__library']
      .map((selector) => ({ selector, box: document.querySelector(selector)?.getBoundingClientRect() }))
      .filter((group): group is { selector: string; box: DOMRect } => group.box !== undefined);

    const hits: string[] = [];
    for (let first = 0; first < boxes.length; first += 1) {
      for (let second = first + 1; second < boxes.length; second += 1) {
        const a = boxes[first].box;
        const b = boxes[second].box;
        if (a.right > b.left + 0.5 && b.right > a.left + 0.5 && a.bottom > b.top + 0.5 && b.bottom > a.top + 0.5) {
          hits.push(`${boxes[first].selector} × ${boxes[second].selector}`);
        }
      }
    }
    return hits;
  });
}

test('на 1280 сцена видна первой, а оба чертежа получают рабочую ширину', async ({ page }) => {
  await open(page, 1280, 800);
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await expect(page.locator('.column--right')).not.toBeInViewport();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net')).toBeVisible();

  const scene = await canvas(page).boundingBox();
  expect(scene?.width ?? 0).toBeGreaterThanOrEqual(380);
  expect(await flatWidth(page)).toBeGreaterThanOrEqual(380);

  expect(await horizontalOverflow(page)).toBe(0);

  // То же самое с текстом заметно шире расчётного.
  await page.addStyleTag({ content: WIDE_TEXT });
  await nextFrames(page);
  expect(await horizontalOverflow(page), 'страница с широким шрифтом').toBe(0);
});

/*
 * Страница шире окна не становится, поэтому ряду, которому не хватило места, деться
 * некуда: не сжавшись, он наезжает на соседа и прячет кнопку под кнопкой. Нажатие
 * тогда достаётся не тому, и никакой ошибки при этом не видно — проверяется именно то,
 * что группы верхней панели не пересекаются.
 */
test('верхняя панель не прячет кнопку под кнопкой', async ({ page }) => {
  // 1680 — рабочее место за ПК, 1440 — ноутбук: здесь название площадки ещё на экране,
  // и ряд самый тесный. Ниже 1400 название убрано, а с 1180 ряд переносится.
  for (const width of [1680, 1440]) {
    await open(page, width, 1000);
    expect(await topbarOverlaps(page), `${width}px`).toEqual([]);

    await page.addStyleTag({ content: WIDE_TEXT });
    await nextFrames(page);
    expect(await topbarOverlaps(page), `${width}px, широкий шрифт`).toEqual([]);
  }
});

test('порог 1400 не меняет процесс скачком', async ({ page }) => {
  for (const width of [1401, 1400]) {
    await open(page, width, 800);
    // Сцена на месте и целиком помещается в первый экран — на обеих сторонах порога.
    const box = await canvas(page).boundingBox();
    expect(box, `${width}px`).not.toBeNull();
    expect(box!.y + box!.height, `${width}px`).toBeLessThanOrEqual(800);
    // Условие доступно, а не уехало на вторую тысячу пикселей.
    await expect(page.getByRole('button', { name: 'Решить' })).toBeVisible();
  }
});

test('на компактном рабочем месте открыта только одна боковая панель', async ({ page }) => {
  await open(page, 1280, 800);
  const tabs = page.locator('.workspace__tabs');

  await tabs.getByRole('button', { name: 'Фигура' }).click();
  await expect(page.locator('.column--left')).toBeInViewport();
  await expect(page.locator('.column--right')).not.toBeInViewport();

  await tabs.getByRole('button', { name: 'Задача и решение' }).click();
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await expect(page.locator('.column--right')).toBeInViewport();
});

test('режим показа отдаёт рабочую область сцене и оставляет явный выход', async ({ page }) => {
  await open(page, 1680, 1000);
  await page.getByRole('button', { name: 'Режим показа' }).click();

  await expect(page.locator('.topbar')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  const scene = await canvas(page).boundingBox();
  expect(scene?.width ?? 0).toBeGreaterThan(1400);

  await page.getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(page.locator('.column--right')).toBeInViewport();
  await page.getByRole('button', { name: 'Завершить показ' }).click();
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(page.locator('.column--left')).toBeVisible();
  await expect(page.locator('.column--right')).toBeVisible();
});

test('на планшете сцена видна сразу, а задача открывается одним нажатием', async ({ page }) => {
  await open(page, 900, 1100);

  const scene = await canvas(page).boundingBox();
  expect(scene).not.toBeNull();
  // Сцена начинается в верхней трети экрана: под грубым указателем панель
  // инструментов выше, и жёсткое число здесь ничего не значило бы.
  expect(scene!.y).toBeLessThan(1100 * 0.4);

  // Панель задачи по умолчанию свёрнута за край и открывается вкладкой.
  const tab = page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение' });
  const box = await tab.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);

  await tab.click();
  await expect(page.getByRole('button', { name: 'Решить' })).toBeVisible();
});

test('на широком экране три колонки и левая ровно 348 px', async ({ page }) => {
  await open(page, 1680, 1000);
  const left = await page.locator('.column--left').boundingBox();
  expect(left?.width).toBe(348);
  await expect(page.locator('.column--right')).toBeVisible();
  await expect(canvas(page)).toBeVisible();

  // Переключатель относится к чертежу, поэтому начинается над холстом,
  // а не над отдельной рейкой инструментов.
  const viewTabs = await page.locator('.center-tabs__views').boundingBox();
  const scene = await canvas(page).boundingBox();
  expect(Math.abs((viewTabs?.x ?? 0) - (scene?.x ?? 0))).toBeLessThanOrEqual(2);

  // Полоса показа укладывается в одну строку: вкладки и виды камеры стоят рядом,
  // а не друг под другом — иначе вторая строка отняла бы у чертежа высоту.
  // Мерой служит сама вкладка: под грубым указателем зона касания больше.
  const strip = await page.locator('.center-tabs').boundingBox();
  const active = await page.locator('.center-tabs__views .segmented__item.is-active').boundingBox();
  expect(strip!.height).toBeLessThan(active!.height * 1.6);

  // Выбранная вкладка достаёт до низа полосы: она продолжается в чертёж.
  expect(Math.abs(active!.y + active!.height - (strip!.y + strip!.height))).toBeLessThanOrEqual(1);

  // Подписи над ракурсами нет, но группа осталась названной для скринридера.
  await expect(page.getByRole('group', { name: 'Вид камеры' })).toHaveCount(1);

  // Режим показа убирает обвязку целиком, поэтому стоит в верхней панели рядом
  // с остальными действиями над окном, а не в полосе над холстом.
  await expect(page.locator('.topbar__library').getByRole('button', { name: 'Режим показа' })).toBeVisible();
  await expect(page.locator('.center-tabs').getByRole('button', { name: 'Режим показа' })).toHaveCount(0);

  // История относится ко всему открытому документу и стоит рядом с его названием.
  await expect(page.locator('.topbar__document .topbar__history')).toHaveCount(1);
  await expect(page.locator('.topbar__actions .topbar__history')).toHaveCount(0);
});

test('выбранная вкладка сливается с тем чертежом, который под ней', async ({ page }) => {
  await open(page, 1680, 1000);
  const colour = (selector: string) =>
    page.locator(selector).evaluate((node) => getComputedStyle(node).backgroundColor);
  const tab = '.center-tabs__views .segmented__item.is-active';

  // Под полосой объёмная сцена — вкладка её цвета, а не белая.
  expect(await colour(tab)).toBe(await colour('.viewport'));

  // Фигура убрана, под полосой белый плоский чертёж — вкладка белая.
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await sceneSwitch(page, 'фигура рядом').click();
  await expect(canvas(page)).toBeHidden();
  expect(await colour(tab)).toBe(await colour('.net-panel'));
});

test('смена режима не сдвигает чертёж', async ({ page }) => {
  await open(page, 1400, 900);
  const before = await canvas(page).boundingBox();

  for (const mode of ['Ставить точки', 'Двигать точки', 'Выбор объектов']) {
    await page.getByRole('button', { name: mode }).click();
    await nextFrames(page);
    const after = await canvas(page).boundingBox();
    expect(after?.y, mode).toBeCloseTo(before?.y ?? 0, 0);
  }
});

test('прокрутка колонки переживает сворачивание', async ({ page }) => {
  await open(page, 900, 1100);
  const tab = page.locator('.workspace__tabs').getByRole('button', { name: 'Фигура' });
  await tab.click();

  const scroll = page.locator('.column--left .column__scroll');
  await scroll.evaluate((node) => node.scrollTo(0, 200));
  const before = await scroll.evaluate((node) => node.scrollTop);
  expect(before).toBeGreaterThan(0);

  await tab.click();
  await tab.click();
  expect(await scroll.evaluate((node) => node.scrollTop)).toBe(before);
});

test('на планшете два чертежа встают друг под друга, а не делят ширину пополам', async ({ page }) => {
  await open(page, 900, 1100);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  const scene = await canvas(page).boundingBox();
  const net = await page.getByTestId('net').boundingBox();
  expect(scene).not.toBeNull();
  expect(net).not.toBeNull();
  // Обе панели получают полную ширину центра, а не по половине от неё.
  expect(scene!.width).toBeGreaterThanOrEqual(380);
  expect(net!.width).toBeGreaterThanOrEqual(380);
});

test('совсем узкому центру достаётся один чертёж, а настройка «фигура рядом» сохраняется', async ({ page }) => {
  // Телефон: центру не хватает ширины даже на стопку из двух чертежей.
  await open(page, 360, 1000);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  // Ширины не хватает даже на стопку: остаётся тот чертёж, который выбран лентой.
  await expect(page.getByTestId('net')).toBeVisible();
  await expect(page.locator('.center-views__note')).toBeVisible();
  await expect(canvas(page)).toBeHidden();

  // Сама настройка при этом не тронута — на широком экране фигура возвращается.
  await page.setViewportSize({ width: 1680, height: 1000 });
  await expect(canvas(page)).toBeVisible();
  await expect(page.getByTestId('net')).toBeVisible();
});
