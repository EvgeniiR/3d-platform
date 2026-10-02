/**
 * The width of the “Problem and solution” panel, a layout preference of the device.
 *
 * Like the theme it is the property of a screen, not of a lesson: it lives in `localStorage`
 * and never enters the document, the history, a share link or a saved scene. The panel has
 * two shapes with different budgets, so each remembers its own width:
 *
 * - `wide` — a column beside the drawing (above 1400 px, outside presentation). Widening it
 *   takes room from the drawing, so the ceiling keeps the drawing a usable width.
 * - `drawer` — an overlay (up to 1400 px and in presentation). It covers the drawing instead
 *   of shrinking it, so a teacher who widened the column on a desktop does not get a drawer
 *   that hides the figure on the same machine in presentation.
 *
 * Nothing stored means the default, which is the panel's width before the handle existed.
 */

export type PanelMode = 'wide' | 'drawer';

/** The widths of the panel with no remembered choice (`--col-right`, `--drawer-width`). */
export const PANEL_DEFAULT: Record<PanelMode, number> = { wide: 430, drawer: 460 };

/**
 * The floor. The task panel's content (chips at the 40 px target, the step row with its
 * buttons, formulas) lays out without breaking down to the width a phone's drawer already
 * has; 360 is below both defaults, so the panel can be narrowed a little, never to a sliver.
 */
export const PANEL_MIN = 360;

/** The ceiling of both modes: a longer line of formulas stops being easier to read. */
export const PANEL_CEILING = 720;

/**
 * Under this window width the drawer takes 92 % of the window (`--drawer-width`) and there
 * is nothing to trade, so the handle is not offered (the same breakpoint as the drawer
 * insets in `styles.css`).
 */
export const PANEL_HANDLE_MIN_WINDOW = 760;

/**
 * What the wide layout must keep for the drawing: the left column (348) and the paddings
 * and gaps between the three columns (48) are fixed, and the drawing keeps at least 480
 * of the rest. At 1401 px that is 525 for the panel; from 1596 px the ceiling above rules.
 */
const WIDE_FIXED = 348 + 48;
const WIDE_SCENE_MIN = 480;

/** A drawer leaves at least 40 % of the window to the drawing. */
const DRAWER_SCENE_SHARE = 0.4;

export function panelLimits(mode: PanelMode, windowWidth: number): { min: number; max: number } {
  const room = mode === 'wide'
    ? windowWidth - WIDE_FIXED - WIDE_SCENE_MIN
    : Math.floor(windowWidth * (1 - DRAWER_SCENE_SHARE));
  // The default is always reachable, whatever the window: a range that excluded the width
  // the panel starts with would let the first keypress jump past it.
  const max = Math.max(PANEL_DEFAULT[mode], Math.min(PANEL_CEILING, room));
  return { min: PANEL_MIN, max };
}

export function clampPanelWidth(width: number, mode: PanelMode, windowWidth: number): number {
  const { min, max } = panelLimits(mode, windowWidth);
  return Math.round(Math.min(max, Math.max(min, width)));
}

/** The width to draw: the remembered one, held inside the limits of this window. */
export function effectivePanelWidth(stored: number | null, mode: PanelMode, windowWidth: number): number {
  return clampPanelWidth(stored ?? PANEL_DEFAULT[mode], mode, windowWidth);
}

/** One arrow press; Shift makes it a big one. */
export const PANEL_STEP = 24;
export const PANEL_STEP_BIG = 96;

export type StoredPanelWidths = Record<PanelMode, number | null>;

const KEY: Record<PanelMode, string> = { wide: 'panelWidth.wide', drawer: 'panelWidth.drawer' };

function readOne(mode: PanelMode): number | null {
  try {
    const value = Number(localStorage.getItem(KEY[mode]));
    return Number.isFinite(value) && value >= PANEL_MIN && value <= PANEL_CEILING ? Math.round(value) : null;
  } catch {
    /* Storage denied: the panel simply starts at its default. */
    return null;
  }
}

export function readStoredPanelWidths(): StoredPanelWidths {
  return { wide: readOne('wide'), drawer: readOne('drawer') };
}

/** `null` forgets the choice: the panel returns to its default. */
export function storePanelWidth(mode: PanelMode, width: number | null): void {
  try {
    if (width === null) localStorage.removeItem(KEY[mode]);
    else localStorage.setItem(KEY[mode], String(Math.round(width)));
  } catch {
    /* The width still applies in this tab without being remembered. */
  }
}
