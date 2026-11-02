import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  drawerSettled,
  dragScene,
  exitWalkthrough,
  nextFrames,
  openTaskFields,
  openWorkPanel,
  fillTaskField,
  openWalkthrough,
  pointLabelAnchors,
  steadyReading,
  touchDrag,
  useCoarsePointer,
  waitForScene,
} from './helpers';

/**
 * The adjacent work-panel handle: drag, keys, reset, limits, device memory, camera, touch
 * and press area; phone overlays deliberately offer no splitter. The limits
 * are read from the handle's own ARIA values, and checked against the numbers of
 * `app/panelWidth.ts` by the unit test there.
 */

test.use({ hasTouch: true });

const panel = (page: Page): Locator => page.locator('.work-panel');
const handle = (page: Page): Locator => page.getByRole('separator', { name: 'Ширина панели «Задача»' });

async function open(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await waitForScene(page);
  await nextFrames(page);
  if (width >= 900) await openWorkPanel(page, 'problem');
}

/** Open the retained Problem body through visible navigation. */
async function openDrawer(page: Page): Promise<void> {
  await openWorkPanel(page, 'problem');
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
  await page.mouse.move(x - dx / 2, y, { steps: 4 });
  await page.mouse.move(x - dx, y, { steps: 4 });
  if (release) {
    await page.mouse.up();
    await nextFrames(page, 3);
  }
}

test.describe('adjacent layout', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 1920, 1080);
  });

  test('dragging widens and narrows the retained panel inside its usable drawing limits', async ({ page }) => {
    const { min, max } = await limits(page);
    const initial = await now(page);
    expect(await panelWidth(page)).toBeCloseTo(initial, 0);
    await drag(page, 24);
    expect(await now(page)).toBe(Math.min(max, initial + 24));
    expect(await panelWidth(page)).toBeCloseTo(await now(page), 0);
    await drag(page, -48);
    expect(await now(page)).toBe(Math.max(min, initial - 24));
    await drag(page, 2000);
    expect(await panelWidth(page)).toBeCloseTo(max, 0);
    await drag(page, -2000);
    expect(await panelWidth(page)).toBeCloseTo(min, 0);
    await drag(page, 2000);
    expect((await page.locator('.viewport').first().boundingBox())!.width).toBeGreaterThanOrEqual(480);
  });

  test('the handle is a focusable vertical separator and reports the rendered width', async ({ page }) => {
    await expect(handle(page)).toHaveAttribute('aria-orientation', 'vertical');
    await expect(handle(page)).toHaveAttribute('tabindex', '0');
    const { min, max } = await limits(page);
    const initial = await now(page);
    expect(initial).toBe(await page.evaluate(() => (matchMedia('(pointer: coarse)').matches ? 600 : 560)));
    expect(min).toBe(360);
    expect(max).toBe(1152);
    expect(await panelWidth(page)).toBeCloseTo(initial, 0);
  });

  test('directional keys step the width, Home and End obey bounds, Enter resets', async ({ page }) => {
    const { min, max } = await limits(page);
    const initial = await now(page);
    await handle(page).focus();
    await page.keyboard.press('ArrowLeft');
    expect(await now(page)).toBe(Math.min(max, initial + 24));
    await page.keyboard.press('ArrowRight');
    expect(await now(page)).toBe(initial);
    await page.keyboard.press('Shift+ArrowLeft');
    expect(await now(page)).toBe(Math.min(max, initial + 96));
    await page.keyboard.press('Home');
    expect(await now(page)).toBe(min);
    await page.keyboard.press('ArrowRight');
    expect(await now(page)).toBe(min);
    await page.keyboard.press('End');
    expect(await now(page)).toBe(max);
    await page.keyboard.press('ArrowLeft');
    expect(await now(page)).toBe(max);
    await page.keyboard.press('Enter');
    expect(await now(page)).toBe(initial);
    await expect(handle(page)).toBeFocused();
  });

  test('double click resets the width and a single click changes nothing', async ({ page }) => {
    const initial = await now(page);
    await drag(page, 200);
    const changed = await now(page);
    expect(changed).toBeGreaterThan(initial);
    await handle(page).click();
    expect(await now(page)).toBe(changed);
    await handle(page).dblclick();
    await expect.poll(() => panelWidth(page)).toBeCloseTo(initial, 0);
    expect(await now(page)).toBe(initial);
  });

  test('the chosen authoring width survives reload and belongs to the device rather than the document', async ({ page }) => {
    await drag(page, 2000);
    const chosen = await now(page);
    await page.reload();
    await waitForScene(page);
    await openWorkPanel(page, 'problem');
    expect(await panelWidth(page)).toBeCloseTo(chosen, 0);
    expect(await now(page)).toBe(chosen);
    await page.setViewportSize({ width: 899, height: 900 });
    await openDrawer(page);
    expect(await panelWidth(page)).toBeCloseTo(899, 0);
    await expect(handle(page)).toHaveCount(0);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(() => now(page)).toBe(chosen);
    const stored = await page.evaluate(() => ({
      width: localStorage.getItem('panelWidth.wide'),
      documents: Object.entries(localStorage)
        .filter(([key]) => !key.startsWith('panelWidth.'))
        .map(([, value]) => value)
        .join('\n'),
    }));
    expect(stored.width).toBe(String(chosen));
    expect(stored.documents).not.toContain('panelWidth');
    expect(stored.documents).not.toContain('--task-width');
  });

  test('narrowing clamps the effective width without losing the remembered choice', async ({ page }) => {
    await drag(page, 2000);
    const wide = await now(page);
    await page.setViewportSize({ width: 900, height: 900 });
    await expect.poll(() => now(page)).toBeLessThan(wide);
    const { max } = await limits(page);
    expect(await panelWidth(page)).toBeCloseTo(max, 0);
    expect((await page.locator('.column--center').boundingBox())!.width).toBeGreaterThanOrEqual(480);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(() => now(page)).toBe(wide);
  });

  test('the press area is at least the 40 or 48 px primary target', async ({ page }) => {
    const minimum = await page.evaluate(() => (matchMedia('(pointer: coarse)').matches ? 48 : 40));
    const box = (await handle(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(minimum);
    expect(box.height).toBeGreaterThanOrEqual(minimum);
  });

  test('the splitter steals no panel control and stays available across panel tabs', async ({ page }) => {
    const stolen = await page.locator('#work-problem').evaluate((body) => {
      const frame = body.getBoundingClientRect();
      const probes: [number, number][] = [];
      for (const control of body.querySelectorAll('button, select, input, [role="tab"]')) {
        const box = control.getBoundingClientRect();
        if (box.width === 0 || box.height === 0 || box.top < frame.top || box.bottom > frame.bottom) continue;
        for (const x of [box.left + 2, box.left + box.width / 2, box.right - 2])
          for (const y of [box.top + 2, box.top + box.height / 2, box.bottom - 2]) probes.push([x, y]);
      }
      return {
        tested: probes.length,
        stolen: probes.filter(([x, y]) => document.elementFromPoint(x, y)?.closest('.panel-resize')).length,
      };
    });
    expect(stolen.tested).toBeGreaterThan(0);
    expect(stolen.stolen).toBe(0);
    const panelBounds = (await panel(page).boundingBox())!;
    const hitArea = (await handle(page).boundingBox())!;
    const drawing = (await page.locator('.column--center').boundingBox())!;
    const boundary = panelBounds.x;
    expect(drawing.x + drawing.width).toBeCloseTo(boundary, 0);
    const gutter = await panel(page).evaluate((element) => {
      const style = getComputedStyle(element);
      return { border: parseFloat(style.borderLeftWidth), padding: parseFloat(style.paddingLeft) };
    });
    // The full 40/48 px receiving area is reserved inside the panel's border box.
    expect(hitArea.x).toBeCloseTo(boundary + gutter.border, 0);
    expect(hitArea.x + hitArea.width).toBeCloseTo(boundary + gutter.border + gutter.padding, 0);
    expect(hitArea.width).toBeCloseTo(gutter.padding, 0);
    expect(hitArea.x).toBeGreaterThanOrEqual(boundary);
    expect(hitArea.x + hitArea.width).toBeLessThanOrEqual(panelBounds.x + panelBounds.width);
    expect(hitArea.y).toBeGreaterThanOrEqual(panelBounds.y);
    expect(hitArea.y + hitArea.height).toBeLessThanOrEqual(panelBounds.y + panelBounds.height);
    const grip = (await handle(page).locator('.panel-resize__grip').boundingBox())!;
    expect(
      await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.panel-resize')), {
        x: grip.x + grip.width / 2,
        y: grip.y + grip.height / 2,
      }),
    ).toBe(true);
    const canvasBounds = (await page.locator('.viewport canvas').boundingBox())!;
    expect(
      await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.viewport')), {
        x: canvasBounds.x + canvasBounds.width - 2,
        y: canvasBounds.y + canvasBounds.height / 2,
      }),
    ).toBe(true);
    // Sweep the actual SVG edge opposite the splitter's full vertical receiving band.
    // A contour at that edge must belong to its drawing, never to a hidden resize target.
    for (const [tab, id] of [
      ['Развёртка', 'net'],
      ['Проекция', 'projection'],
    ] as const) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      const svg = page.getByTestId(id);
      await expect(svg).toBeVisible();
      const ownership = await svg.evaluate((element) => {
        const frame = element.getBoundingClientRect();
        const strip = document.querySelector('.panel-resize')!.getBoundingClientRect();
        const top = Math.max(frame.top + 2, strip.top + 2);
        const bottom = Math.min(frame.bottom - 2, strip.bottom - 2);
        const points = [0, 0.25, 0.5, 0.75, 1].map((share) => ({ x: frame.right - 2, y: top + share * (bottom - top) }));
        return {
          top,
          bottom,
          points: points.map((point) => {
            const hit = document.elementFromPoint(point.x, point.y);
            return { ...point, own: element.contains(hit), resize: Boolean(hit?.closest('.panel-resize')) };
          }),
        };
      });
      expect(ownership.bottom, 'the SVG and splitter have a real vertical overlap to probe').toBeGreaterThan(ownership.top);
      expect(
        ownership.points.every((point) => point.own),
        `${tab}: every edge press belongs to the SVG`,
      ).toBe(true);
      expect(
        ownership.points.some((point) => point.resize),
        `${tab}: no drawing press belongs to the splitter`,
      ).toBe(false);
    }
    for (const tab of ['construction', 'problem'] as const) {
      await openWorkPanel(page, tab);
      await expect(handle(page)).toBeVisible();
      await expect(page.locator(`#work-${tab}`)).not.toHaveAttribute('inert', '');
    }
  });
});

test.describe('stacked and adjacent transitions', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 899, 900);
  });

  test('stacked panels offer no resize strip; entering adjacent authoring restores bounded resizing', async ({ page }) => {
    await expect(handle(page)).toHaveCount(0);
    await openDrawer(page);
    await expect(handle(page)).toHaveCount(0);
    expect(await panelWidth(page)).toBeCloseTo(899, 0);
    await page.setViewportSize({ width: 1100, height: 900 });
    await expect(handle(page)).toBeVisible();
    const initial = await now(page);
    const { max } = await limits(page);
    expect(max).toBe(620);
    await drag(page, 120);
    expect(await now(page)).toBe(Math.min(initial + 120, max));
    await drag(page, max - (await now(page)) + 120);
    expect(await now(page)).toBe(max);
    expect((await page.locator('.column--center').boundingBox())!.width).toBeGreaterThanOrEqual(480);
    await handle(page).focus();
    await page.keyboard.press('Home');
    expect(await now(page)).toBe(360);
  });

  test('explicit adjacent resizing reframes the figure after release into the available canvas', async ({ page }) => {
    await openDrawer(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    const before = await steadyReading(page, () => pointLabelAnchors(page));
    expect(before.length).toBeGreaterThan(0);
    const canvas = (await page.locator('.viewport canvas').boundingBox())!;
    await drag(page, 200);
    await expect.poll(async () => shift(await pointLabelAnchors(page), before)).toBeGreaterThan(1);
    expect((await page.locator('.viewport canvas').boundingBox())!.width).toBeLessThan(canvas.width);
    const bounds = (await page.locator('.viewport canvas').boundingBox())!;
    for (const anchor of await steadyReading(page, () => pointLabelAnchors(page))) {
      expect(anchor.x, anchor.id).toBeGreaterThan(0);
      expect(anchor.x, anchor.id).toBeLessThan(bounds.width);
      expect(anchor.y, anchor.id).toBeGreaterThan(0);
      expect(anchor.y, anchor.id).toBeLessThan(bounds.height);
    }
  });

  test('a teacher camera returns to the same projection after a width round trip', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await openDrawer(page);
    await dragScene(page, [0.5, 0.3], [0.63, 0.37]);
    const anchors = () => pointLabelAnchors(page);
    const before = await steadyReading(page, anchors);
    const initial = await now(page);
    await drag(page, 200);
    await handle(page).focus();
    await page.keyboard.press('Home');
    const min = await now(page);
    await drag(page, initial - min);
    expect(await now(page)).toBe(initial);
    const returned = await steadyReading(page, anchors);
    expect(returned.map((point) => point.id)).toEqual(before.map((point) => point.id));
    expect(shift(returned, before)).toBeLessThan(0.5);
  });

  test('a finger resizes the adjacent panel and a double tap resets it', async ({ page }) => {
    await useCoarsePointer(page);
    await page.setViewportSize({ width: 1366, height: 900 });
    await openDrawer(page);
    const initial = await now(page);
    const box = (await handle(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(48);
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await touchDrag(page, from, -24, 0);
    expect(await now(page)).toBe(initial + 24);
    const changed = (await handle(page).boundingBox())!;
    const at = { x: changed.x + changed.width / 2, y: changed.y + changed.height / 2 };
    await touchDrag(page, at, 0, 0, 1);
    await touchDrag(page, at, 0, 0, 1);
    await expect.poll(() => panelWidth(page)).toBeCloseTo(initial, 0);
  });

  test('Solution resizes through the same handle and Problem restores its separate authoring width', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await openDrawer(page);
    await drag(page, 24);
    const chosen = await now(page);
    await openTaskFields(page);
    await fillTaskField(page, 'Первая прямая', ['A', 'B']);
    await fillTaskField(page, 'Вторая прямая', ['A', 'C']);
    await openWalkthrough(page);
    await expect(handle(page)).toBeVisible();
    await expect(page.locator('#work-problem')).toBeHidden();
    expect(await panelWidth(page)).toBeGreaterThanOrEqual(520);
    await drag(page, 180);
    expect(await panelWidth(page)).toBeGreaterThan(1366 / 2);
    await exitWalkthrough(page);
    await drawerSettled(panel(page));
    await expect(handle(page)).toBeVisible();
    expect(await panelWidth(page)).toBeCloseTo(chosen, 0);
  });
});

test('on a phone the stacked panel fills the width and has no splitter or hidden focus targets', async ({ page }) => {
  await open(page, 390, 900);
  await openDrawer(page);
  await expect(handle(page)).toHaveCount(0);
  expect(await panelWidth(page)).toBeCloseTo(390, 0);
  await expect(page.locator('#work-construction')).toHaveAttribute('inert', '');
  await expect(page.locator('#work-problem')).not.toHaveAttribute('inert', '');
});
