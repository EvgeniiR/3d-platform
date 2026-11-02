import {
  chooseDrawingTool,
  drawingTools,
  openConstructionForm,
  clickScene,
  openFigureRoute,
  openObjectCatalog,
  SPOT,
  waitForScene,
} from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * A sweeping check of the targets.
 *
 * Before, only the segment inspector passed it, while the elements below 40 px were exactly
 * the ones used constantly: the top-bar buttons, the toggles,
 * column collapsing, point deletion. Checking one section at a time means
 * guaranteeing exactly that section.
 */

interface Target {
  label: string;
  width: number;
  height: number;
  left: number;
  top: number;
  secondaryReadingLink: boolean;
}

/**
 * The effective rectangle of a target: the union of the element itself and its transparent
 * `::after` extension. It is what catches the pointer, not how large
 * the element is drawn.
 */
async function targets(page: Page): Promise<Target[]> {
  return page.evaluate(() => {
    const selector = [
      'button:not(:disabled)',
      'input:not(:disabled)',
      'select:not(:disabled)',
      // The toggle's checkbox itself is hidden by the styling: the press is caught by its label.
      'label.switch',
      'a[href]',
    ].join(', ');
    const found: Target[] = [];

    for (const element of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      const box = element.getBoundingClientRect();
      // The hidden toggle checkboxes catch the press through their <label>.
      if (box.width === 0 || box.height === 0) continue;
      if (element.matches('.switch input')) continue;
      if (element.closest('[aria-hidden="true"]')) continue;

      // An element that moved off the edge of a scrollable column geometrically stays on
      // the page, but cannot be pressed. Ask the browser who is really there.
      const atCenter = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!atCenter || (!element.contains(atCenter) && !atCenter.contains(element))) continue;

      const after = getComputedStyle(element, '::after');
      const overlayWidth = after.content === 'none' ? 0 : Number.parseFloat(after.width) || 0;
      const overlayHeight = after.content === 'none' ? 0 : Number.parseFloat(after.height) || 0;
      const width = Math.max(box.width, overlayWidth);
      const height = Math.max(box.height, overlayHeight);
      const centerX = box.left + box.width / 2;
      const centerY = box.top + box.height / 2;

      found.push({
        label: (element.getAttribute('aria-label') || element.textContent || element.className).trim().slice(0, 60),
        width,
        height,
        secondaryReadingLink: element.matches('.task-panel .statement-editor__surface--reading .statement-token__value'),
        left: centerX - width / 2,
        top: centerY - height / 2,
      });
    }
    return found;
  });
}

/** How much two zones overlap — as a fraction of the smaller one. */
function overlapRatio(a: Target, b: Target): number {
  const width = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const height = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  if (width <= 0 || height <= 0) return 0;
  return (width * height) / Math.min(a.width * a.height, b.width * b.height);
}

async function minimumTarget(page: Page): Promise<number> {
  return page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--target')));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const states: [string, (page: Page) => Promise<void>, minimumCount?: number][] = [
  ['начальный экран', async () => {}],
  [
    'visible drawing tools',
    async (page) => {
      await drawingTools(page);
    },
  ],
  [
    'режим постановки точек',
    async (page) => {
      await chooseDrawingTool(page, 'Поставить точку');
    },
  ],
  [
    'открытый инспектор отрезка',
    async (page) => {
      await openObjectCatalog(page);
      await chooseDrawingTool(page, 'Строить отрезки');
      await clickScene(page, SPOT.faceFree);
      await clickScene(page, SPOT.faceFreeOther);
      await page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row').last().click();
      await expect(page.getByTestId('segment-inspector')).toHaveCount(1);
    },
  ],
  [
    // The section inspector carries a slider, which a browser draws with no ::after to
    // enlarge — its height is its target — and three buttons around it. The plane is
    // moved once, so “Reset” is enabled and counted too.
    'открытый инспектор сечения с параллельным переносом',
    async (page) => {
      await openFigureRoute(page, 'add');
      await openConstructionForm(page, 'section');
      await page.getByLabel('1-я точка секущей плоскости').selectOption('B');
      await page.getByLabel('2-я точка секущей плоскости').selectOption('D');
      await page.getByLabel('3-я точка секущей плоскости').selectOption('A1');
      await page.getByRole('button', { name: 'Построить сечение' }).click();
      await openObjectCatalog(page);
      await page.getByTestId('section-row').click();
      const row = page.getByTestId('section-shift');
      await row.getByRole('button', { name: 'Параллельный перенос', exact: true }).click();
      await row.getByRole('button', { name: 'Перенести плоскость на шаг вперёд' }).click();
      await expect(row.getByRole('button', { name: 'Вернуть плоскость на место' })).toBeEnabled();
    },
  ],
  [
    'окно шеринга',
    async (page) => {
      await page.getByRole('button', { name: 'Поделиться' }).click();
      await expect(page.getByRole('dialog', { name: 'Поделиться задачей' })).toBeVisible();
    },
    4,
  ],
  [
    'ошибка входящей ссылки',
    async (page) => {
      await page.goto('/#s=bm90LWpzb24');
      await expect(page.getByRole('dialog', { name: 'Открытие задачи из ссылки' })).toBeVisible();
    },
    0,
  ],
];

for (const [name, prepare, minimumCount = 10] of states) {
  test(`targets are no smaller than the touch zone: ${name}`, async ({ page }) => {
    await prepare(page);
    const target = await minimumTarget(page);
    const found = await targets(page);
    expect(found.length).toBeGreaterThan(minimumCount);

    // Inline mathematical reading links supplement the full-size canonical Question rows;
    // they have no enlarged invisible hit area and still participate in overlap checks.
    const small = found.filter((item) => !item.secondaryReadingLink && (item.width < target - 0.5 || item.height < target - 0.5));
    expect(small.map((item) => `${item.label}: ${Math.round(item.width)}×${Math.round(item.height)}`)).toEqual([]);
  });
}

for (const [name, prepare] of states) {
  test(`touch zones do not take presses from each other: ${name}`, async ({ page }) => {
    await prepare(page);
    const found = await targets(page);
    const collisions: string[] = [];

    for (let i = 0; i < found.length; i += 1) {
      for (let j = i + 1; j < found.length; j += 1) {
        if (overlapRatio(found[i], found[j]) > 0.5) collisions.push(`${found[i].label} ↔ ${found[j].label}`);
      }
    }

    expect(collisions).toEqual([]);
  });
}
