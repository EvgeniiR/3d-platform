import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  drawerSettled,
  dragScene,
  exitWalkthrough,
  nextFrames,
  openTaskFields,
  openWalkthrough,
  pointLabelAnchors,
  steadyReading,
  touchDrag,
  useCoarsePointer,
  waitForScene,
} from './helpers';

/**
 * The width handle of the “Problem” panel: drag, keys, reset, limits, memory per
 * device, the camera, touch, the press area, and its absence in the walkthrough. The limits
 * are read from the handle's own ARIA values, and checked against the numbers of
 * `app/panelWidth.ts` by the unit test there.
 */

test.use({ hasTouch: true });

const panel = (page: Page): Locator => page.locator('.column--right');
const handle = (page: Page): Locator => page.getByRole('separator', { name: 'Ширина панели «Задача»' });

async function open(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await waitForScene(page);
  await nextFrames(page);
}

/** The compact layout keeps the panel closed: its tab opens the drawer. */
async function openDrawer(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Задача', exact: true }).click();
  await drawerSettled(panel(page));
}

async function panelWidth(page: Page): Promise<number> {
  return (await panel(page).boundingBox())!.width;
}

async function now(page: Page): Promise<number> {
  return Number(await handle(page).getAttribute('aria-valuenow'));
}

async function limits(page: Page): Promise<{ min: number; max: number }> {
  return {
    min: Number(await handle(page).getAttribute('aria-valuemin')),
    max: Number(await handle(page).getAttribute('aria-valuemax')),
  };
}

type Anchors = { id: string; x: number; y: number }[];

/** The largest move of any vertex between two readings, in pixels. */
function shift(a: Anchors, b: Anchors): number {
  return Math.max(...a.map((point, index) => Math.hypot(point.x - b[index].x, point.y - b[index].y)));
}

/** Press the handle's centre and move it by `dx`; `release` false leaves the button down. */
async function drag(page: Page, dx: number, release = true): Promise<void> {
  const box = (await handle(page).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y, { steps: 4 });
  await page.mouse.move(x + dx, y, { steps: 4 });
  if (release) {
    await page.mouse.up();
    await nextFrames(page, 3);
  }
}

test.describe('wide layout', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 1920, 1080);
  });

  test('dragging widens and narrows the panel inside the limits', async ({ page }) => {
    const { min, max } = await limits(page);
    expect(await panelWidth(page)).toBeCloseTo(430, 0);

    await drag(page, -120);
    expect(await panelWidth(page)).toBeCloseTo(550, 0);
    expect(await now(page)).toBe(550);

    await drag(page, 60);
    expect(await panelWidth(page)).toBeCloseTo(490, 0);

    await drag(page, -2000);
    expect(await panelWidth(page)).toBeCloseTo(max, 0);
    await drag(page, 2000);
    expect(await panelWidth(page)).toBeCloseTo(min, 0);
    // The drawing keeps a usable width at the widest the panel gets.
    await drag(page, -2000);
    expect((await page.locator('.viewport').first().boundingBox())!.width).toBeGreaterThanOrEqual(480);
  });

  test('the handle is a focusable vertical separator with the values of the width', async ({ page }) => {
    await expect(handle(page)).toHaveAttribute('aria-orientation', 'vertical');
    await expect(handle(page)).toHaveAttribute('tabindex', '0');
    const { min, max } = await limits(page);
    expect(min).toBeLessThan(430);
    expect(max).toBeGreaterThan(430);
    expect(await now(page)).toBe(430);
  });

  test('arrow keys step the width, Home and End jump to the limits, Enter resets', async ({ page }) => {
    const { min, max } = await limits(page);
    await handle(page).focus();
    await page.keyboard.press('ArrowLeft');
    expect(await now(page)).toBe(454);
    expect(await panelWidth(page)).toBeCloseTo(454, 0);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(await now(page)).toBe(406);
    await page.keyboard.press('Shift+ArrowLeft');
    expect(await now(page)).toBe(502);
    await page.keyboard.press('Home');
    expect(await now(page)).toBe(min);
    await page.keyboard.press('ArrowRight');
    expect(await now(page)).toBe(min);
    await page.keyboard.press('End');
    expect(await now(page)).toBe(max);
    await page.keyboard.press('ArrowLeft');
    expect(await now(page)).toBe(max);
    await page.keyboard.press('Enter');
    expect(await now(page)).toBe(430);
    await expect(handle(page)).toBeFocused();
  });

  test('a double click resets the width and a single click changes nothing', async ({ page }) => {
    await drag(page, -150);
    expect(await panelWidth(page)).toBeCloseTo(580, 0);
    await handle(page).click();
    expect(await panelWidth(page)).toBeCloseTo(580, 0);
    await handle(page).dblclick();
    await expect.poll(() => panelWidth(page)).toBeCloseTo(430, 0);
    expect(await now(page)).toBe(430);
  });

  test('the width is remembered across a reload, and the wide and drawer layouts keep their own', async ({ page }) => {
    await drag(page, -200);
    expect(await panelWidth(page)).toBeCloseTo(630, 0);
    await page.reload();
    await waitForScene(page);
    expect(await panelWidth(page)).toBeCloseTo(630, 0);
    expect(await now(page)).toBe(630);

    // The same device in a narrow window: the drawer starts at its own default.
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.reload();
    await waitForScene(page);
    await openDrawer(page);
    expect(await panelWidth(page)).toBeCloseTo(460, 0);

    // The width never travels with the document.
    const draft = await page.evaluate(() =>
      Object.entries(localStorage)
        .filter(([key]) => !key.startsWith('panelWidth.'))
        .map(([, value]) => value)
        .join('\n'),
    );
    expect(draft).not.toContain('630');
  });

  test('a window that shrinks pulls the panel inside the new limit and grows it back', async ({ page }) => {
    await drag(page, -2000);
    const wide = await panelWidth(page);
    await page.setViewportSize({ width: 1500, height: 900 });
    await expect.poll(() => now(page)).toBeLessThan(wide);
    const { max } = await limits(page);
    expect(await panelWidth(page)).toBeCloseTo(max, 0);
    expect(1500 - 348 - 48 - max).toBeGreaterThanOrEqual(480);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(() => now(page)).toBe(wide);
  });

  test('the press area is at least 40 px wide and tall', async ({ page }) => {
    const box = (await handle(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
  });

  test('the strip takes no press from the panel and nothing is left of it when the panel is hidden', async ({ page }) => {
    // Every control of the panel, its scrollbar edge and its inner edge: the topmost
    // element at a press there is never the strip.
    const stolen = await page.evaluate(() => {
      const column = document.querySelector('.column--right')!.getBoundingClientRect();
      const probes: [number, number][] = [];
      for (const control of document.querySelectorAll(
        '.column--right button, .column--right select, .column--right input, .column--right [role="tab"]',
      )) {
        const box = control.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        probes.push([box.left + box.width / 2, box.top + box.height / 2], [box.left + 2, box.top + box.height / 2]);
      }
      for (let y = column.top + 4; y < column.bottom; y += 20) {
        probes.push([column.left + 12, y], [column.right - 6, y]);
      }
      return probes.filter(([x, y]) => document.elementFromPoint(x, y)?.closest('.panel-resize')).length;
    });
    expect(stolen).toBe(0);

    await page.getByRole('button', { name: 'Скрыть колонку «Задача»' }).click();
    await expect(handle(page)).toHaveCount(0);
  });
});

test.describe('drawer layout', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 1366, 768);
  });

  test('a closed drawer has no handle; an open one widens by drag and by keys', async ({ page }) => {
    await expect(handle(page)).toHaveCount(0);
    await openDrawer(page);
    expect(await panelWidth(page)).toBeCloseTo(460, 0);
    await drag(page, -140);
    expect(await panelWidth(page)).toBeCloseTo(600, 0);
    await handle(page).focus();
    await page.keyboard.press('End');
    const { max } = await limits(page);
    expect(await panelWidth(page)).toBeCloseTo(max, 0);
    // Whatever the width, the drawing keeps 40 % of the window.
    expect(1366 - max).toBeGreaterThanOrEqual(1366 * 0.4 - 1);
    await page.keyboard.press('Home');
    const { min } = await limits(page);
    expect(await panelWidth(page)).toBeCloseTo(min, 0);
    await expect(handle(page)).toBeVisible();
  });

  test('an automatic camera refits into the strip the drawer leaves, only after the hand is let go', async ({ page }) => {
    await openDrawer(page);
    const before = await steadyReading(page, () => pointLabelAnchors(page));
    await drag(page, -200, false);
    await nextFrames(page, 4);
    // Nothing jumps while the handle is held.
    expect(shift(await pointLabelAnchors(page), before)).toBeLessThan(0.5);
    await page.mouse.up();
    await expect
      .poll(
        async () => {
          return shift(await pointLabelAnchors(page), before);
        },
        { message: 'the figure moves into the narrower strip' },
      )
      .toBeGreaterThan(20);
  });

  test('a camera the teacher moved is never touched by the handle', async ({ page }) => {
    await openDrawer(page);
    await dragScene(page, [0.5, 0.3], [0.63, 0.37]);
    // The orbit eases out over several frames: compare the settled drawings.
    const anchors = () => pointLabelAnchors(page);
    const before = await steadyReading(page, anchors);
    await drag(page, -200);
    // The orbit's easing may still settle a hundredth of a pixel.
    expect(shift(await steadyReading(page, anchors), before)).toBeLessThan(0.5);
  });

  test('a finger drags the handle and a double tap resets it', async ({ page }) => {
    await useCoarsePointer(page);
    await openDrawer(page);
    const box = (await handle(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(48);
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await touchDrag(page, from, -120, 0);
    expect(await panelWidth(page)).toBeCloseTo(580, 0);
    await touchDrag(page, { x: from.x - 120, y: from.y }, 0, 0, 1);
    await touchDrag(page, { x: from.x - 120, y: from.y }, 0, 0, 1);
    await expect.poll(() => panelWidth(page)).toBeCloseTo(460, 0);
  });

  test("the walkthrough has no handle: the card takes the panel's place and the handle comes back with the problem", async ({ page }) => {
    await openDrawer(page);
    await drag(page, -100);
    expect(await panelWidth(page)).toBeCloseTo(560, 0);
    await expect(handle(page)).toHaveCount(1);

    await openTaskFields(page);
    const first = page.getByLabel('Добавить точку: Первая прямая');
    await first.selectOption({ label: 'A' });
    await first.selectOption({ label: 'B' });
    const second = page.getByLabel('Добавить точку: Вторая прямая');
    await second.selectOption({ label: 'A' });
    await second.selectOption({ label: 'C' });
    await openWalkthrough(page);
    await expect(handle(page)).toHaveCount(0);
    await expect(panel(page)).not.toBeInViewport();

    await exitWalkthrough(page);
    await drawerSettled(panel(page));
    await expect(handle(page)).toHaveCount(1);
    expect(await panelWidth(page)).toBeCloseTo(560, 0);
  });
});

test('on a phone-sized window the drawer fills the window and offers no handle', async ({ page }) => {
  await open(page, 600, 900);
  await openDrawer(page);
  await expect(handle(page)).toBeHidden();
});
