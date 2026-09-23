/** Top left corner of a menu, in window coordinates. */
export interface MenuPlacement {
  left: number;
  top: number;
}

/** Distance a menu keeps from every edge of the window. */
export const MENU_MARGIN = 8;

/**
 * Where a menu opened at a point stands, the way a system menu does.
 *
 * The point is what the menu is about — the press on an edge, the projection of the
 * selected vertex — so the menu opens beside it and never over it while there is room: to
 * the right of and below the point first; upwards, with its bottom edge at the point, when
 * it does not fit below; to the left, with its right edge at the point, when it does not
 * fit to the right. Each axis is decided on its own. Only when neither side of an axis has
 * room does the menu slide along it until it fits, and a menu larger than the window keeps
 * its top left corner in view. Sliding first, as a plain clamp into the window does, put a
 * menu opened near the bottom of the drawing right over the edge its title names.
 */
export function placeMenu(
  anchor: { x: number; y: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = MENU_MARGIN,
): MenuPlacement {
  return {
    left: placeAlong(anchor.x, size.width, viewport.width, margin),
    top: placeAlong(anchor.y, size.height, viewport.height, margin),
  };
}

/** One axis: the menu's start edge, given where it is anchored and how much room there is. */
function placeAlong(anchor: number, extent: number, room: number, margin: number): number {
  const first = margin;
  const last = room - margin - extent;
  if (last < first) return first;
  if (anchor <= last) return Math.max(first, anchor);
  // An anchor inside the margin itself still leaves the menu's far edge at the margin.
  const end = Math.min(anchor, room - margin);
  if (end - extent >= first) return end - extent;
  return last;
}
