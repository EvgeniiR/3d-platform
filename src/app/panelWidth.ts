/** Work-panel widths are device preferences, separate for authoring/reading and adjacent/overlay layouts. */
export type PanelMode = 'wide' | 'drawer' | 'solutionWide' | 'solutionDrawer';

export const PANEL_MIN = 360;
const DRAWING_MIN = 480;
// Match the adjacent shell's breakpoint and its one internal --target resizing strip.
const ADJACENT_PANEL_MIN_VIEWPORT = 900;
const WIDE_READING_VIEWPORT = 1600;
const READING_TEXT_BUDGET = 600;
// Scroll padding 32 px + focused-step inset 16 px + thin scrollbar/borders fit inside 64 px.
const READING_FRAME_BUDGET = 64;
export const PANEL_STEP = 24;
export const PANEL_STEP_BIG = 96;
export type StoredPanelWidths = Record<PanelMode, number | null>;
const KEY: Record<PanelMode, string> = {
  wide: 'panelWidth.wide',
  drawer: 'panelWidth.drawer',
  solutionWide: 'panelWidth.solution.wide',
  solutionDrawer: 'panelWidth.solution.drawer',
};

function reading(mode: PanelMode): boolean {
  return mode === 'solutionWide' || mode === 'solutionDrawer';
}
function overlay(mode: PanelMode): boolean {
  return mode === 'drawer' || mode === 'solutionDrawer';
}

/** The maximum follows the usable CSS viewport; an adjacent drawing retains a 480 px allowance. */
export function panelLimits(mode: PanelMode, windowWidth: number): { min: number; max: number } {
  const viewport = Math.max(1, Math.floor(windowWidth));
  if (overlay(mode) && viewport < 600) return { min: viewport, max: viewport };
  const room = overlay(mode) ? viewport - 48 : Math.min(Math.floor(viewport * 0.6), viewport - DRAWING_MIN);
  const max = Math.max(1, room);
  return { min: Math.min(reading(mode) ? 520 : PANEL_MIN, max), max };
}

export function clampPanelWidth(width: number, mode: PanelMode, windowWidth: number): number {
  const { min, max } = panelLimits(mode, windowWidth);
  return Math.round(Math.min(max, Math.max(min, width)));
}

/** Defaults are generous for preparation; explicit user choices always take precedence. */
export function defaultPanelWidth(mode: PanelMode, windowWidth: number, coarse = false): number {
  const authoring = (windowWidth < 1200 ? 440 : windowWidth < 1600 ? 500 : 560) + (coarse ? 40 : 0);
  const nominalReading = coarse ? 640 : Math.min(640, Math.max(520, windowWidth * 0.42));
  const resizableReading = mode === 'solutionWide' && windowWidth >= ADJACENT_PANEL_MIN_VIEWPORT;
  // Compensate the strip on laptops too; wide screens additionally reserve the measured
  // text budget. Stacked and legacy drawer layouts have no separator and charge no strip.
  const readingContent =
    resizableReading && windowWidth >= WIDE_READING_VIEWPORT
      ? Math.max(nominalReading, READING_TEXT_BUDGET + READING_FRAME_BUDGET)
      : nominalReading;
  const resizeStrip = resizableReading ? (coarse ? 48 : 40) : 0;
  // An automatic reading panel reserves 46 percent of the notebook for the drawing. Explicit
  // teacher widths still use the existing absolute drawing limit in clampPanelWidth.
  const readingWidth = resizableReading ? Math.min(readingContent + resizeStrip, windowWidth * 0.54) : readingContent;
  const width = reading(mode) ? readingWidth : Math.min(600, authoring);
  return clampPanelWidth(width, mode, windowWidth);
}

export function effectivePanelWidth(stored: number | null, mode: PanelMode, windowWidth: number, coarse = false): number {
  return stored === null ? defaultPanelWidth(mode, windowWidth, coarse) : clampPanelWidth(stored, mode, windowWidth);
}

function readOne(mode: PanelMode): number | null {
  try {
    const value = Number(localStorage.getItem(KEY[mode]));
    // Old explicit widths remain valid, and a wide-screen choice must survive a narrower viewport.
    return Number.isFinite(value) && value >= PANEL_MIN && Number.isSafeInteger(Math.round(value)) ? Math.round(value) : null;
  } catch {
    return null;
  }
}
export function readStoredPanelWidths(): StoredPanelWidths {
  return {
    wide: readOne('wide'),
    drawer: readOne('drawer'),
    solutionWide: readOne('solutionWide'),
    solutionDrawer: readOne('solutionDrawer'),
  };
}
export function storePanelWidth(mode: PanelMode, width: number | null): void {
  try {
    if (width === null) localStorage.removeItem(KEY[mode]);
    else localStorage.setItem(KEY[mode], String(Math.round(width)));
  } catch {
    /* The current session still uses the chosen width when storage is unavailable. */
  }
}
