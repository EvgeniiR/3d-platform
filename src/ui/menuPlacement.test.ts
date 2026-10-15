import { describe, expect, it } from 'vitest';
import { MENU_MARGIN, placeMenu } from './menuPlacement';

/**
 * The menu over a grid of anchors, menu sizes and windows, not over the one right-click
 * near the bottom of the canvas that exposed the old clamp.
 */

const WINDOWS = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 1280, height: 800 },
  { width: 390, height: 700 },
];

/** Sizes from a two-entry menu to one that only just fits between the margins. */
function sizes(viewport: { width: number; height: number }): { width: number; height: number }[] {
  const widest = viewport.width - 2 * MENU_MARGIN;
  const tallest = viewport.height - 2 * MENU_MARGIN;
  const widths = [120, 264, widest / 2, widest - 1, widest].filter((width) => width <= widest);
  const heights = [96, 250, 494, tallest / 2, tallest - 1, tallest].filter((height) => height <= tallest);
  return widths.flatMap((width) => heights.map((height) => ({ width, height })));
}

/** Anchors over the whole window, edges and a fractional step included. */
function anchors(viewport: { width: number; height: number }): { x: number; y: number }[] {
  const steps = 23;
  const along = (extent: number) =>
    Array.from({ length: steps + 1 }, (_, index) => (extent * index) / steps).concat([
      0.5,
      MENU_MARGIN,
      extent - MENU_MARGIN,
      extent - 0.5,
    ]);
  return along(viewport.width).flatMap((x) => along(viewport.height).map((y) => ({ x, y })));
}

function strictlyInside(point: number, start: number, extent: number): boolean {
  return point > start && point < start + extent;
}

describe('context menu placement', () => {
  it('stays inside the window, off its anchor wherever a side has room, and opens right and down by preference', () => {
    const violations: string[] = [];
    let checked = 0;
    for (const viewport of WINDOWS) {
      for (const size of sizes(viewport)) {
        for (const anchor of anchors(viewport)) {
          const { left, top } = placeMenu(anchor, size, viewport);
          const where = `${viewport.width}×${viewport.height}, menu ${size.width}×${size.height} at (${anchor.x}, ${anchor.y})`;
          const fail = (what: string) => violations.push(`${what}: ${where} → (${left}, ${top})`);

          if (left < MENU_MARGIN || top < MENU_MARGIN) fail('crosses the top or left margin');
          if (left + size.width > viewport.width - MENU_MARGIN + 1e-9) fail('crosses the right margin');
          if (top + size.height > viewport.height - MENU_MARGIN + 1e-9) fail('crosses the bottom margin');

          const fitsRight = anchor.x + size.width <= viewport.width - MENU_MARGIN;
          const fitsLeft = anchor.x - size.width >= MENU_MARGIN;
          const fitsBelow = anchor.y + size.height <= viewport.height - MENU_MARGIN;
          const fitsAbove = anchor.y - size.height >= MENU_MARGIN;
          if ((fitsRight || fitsLeft) && strictlyInside(anchor.x, left, size.width)) fail('covers the anchor horizontally');
          if ((fitsBelow || fitsAbove) && strictlyInside(anchor.y, top, size.height)) fail('covers the anchor vertically');
          if (fitsRight && left !== Math.max(MENU_MARGIN, anchor.x)) fail('does not open to the right');
          if (!fitsRight && fitsLeft && left + size.width !== Math.min(anchor.x, viewport.width - MENU_MARGIN))
            fail('does not end at the anchor on the left');
          if (fitsBelow && top !== Math.max(MENU_MARGIN, anchor.y)) fail('does not open downwards');
          if (!fitsBelow && fitsAbove && top + size.height !== Math.min(anchor.y, viewport.height - MENU_MARGIN))
            fail('does not end at the anchor above');
          checked += 1;
        }
      }
    }
    expect(violations.slice(0, 10)).toEqual([]);
    expect(checked).toBeGreaterThan(10_000);
  });

  it('opens upwards over the bottom of a 1920×1080 drawing instead of over the edge it names', () => {
    // The reported case: a right press on edge AB near the bottom, a menu of 264×494.
    const { left, top } = placeMenu({ x: 864, y: 828 }, { width: 264, height: 494 }, { width: 1920, height: 1080 });
    expect(left).toBe(864);
    expect(top + 494).toBe(828);
  });

  it('slides along an axis only when neither side has room, and keeps a menu larger than the window in view', () => {
    const viewport = { width: 390, height: 700 };
    // 600 px tall fits neither above nor below a point in the middle: it slides to fit.
    expect(placeMenu({ x: 20, y: 350 }, { width: 264, height: 600 }, viewport).top).toBe(700 - MENU_MARGIN - 600);
    // Taller than the window: the top edge stays on the screen.
    expect(placeMenu({ x: 20, y: 350 }, { width: 264, height: 900 }, viewport).top).toBe(MENU_MARGIN);
    // A press in the margin itself still keeps the menu off the edge.
    expect(placeMenu({ x: 2, y: 3 }, { width: 264, height: 200 }, viewport)).toEqual({ left: MENU_MARGIN, top: MENU_MARGIN });
  });
});
