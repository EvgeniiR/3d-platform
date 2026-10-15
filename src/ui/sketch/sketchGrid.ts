import { decimalLabel } from '../../i18n/numbers';
/**
 * The “Sketch” page's coordinate grid: which step it is drawn at, and where its lines
 * fall in the frame currently on screen.
 *
 * It exists because the grid used to be a lie. The page painted a CSS background of
 * squares sized in *percentages of the element* — a decorative texture that neither
 * panned nor zoomed with the drawing — while “Snap to grid” rounded the placed point
 * to `COORD_STEP` of the sketch's own coordinates. The two had nothing to do with each
 * other, so a point promised to be “on the grid” landed visibly between the squares the
 * teacher could see, and the toggle meant nothing they could check. The grid is now real
 * geometry drawn in the same coordinates as everything else on the page, and this module
 * is the single place that decides its step — the very number `resolveDrawSnap` rounds to
 * (`SketchSnapOptions.gridStep`), so "on the grid" means "on a line you can point at".
 *
 * Pure arithmetic, no React and no DOM, for the same reason `sketchSnap.ts` and
 * `sketchCloud.ts` are: the defects worth guarding against here are in the numbers — a
 * step that collapses into a grey mush when the drawing is zoomed out, a ladder that
 * strands earlier points between the lines — and a `.tsx` module cannot be reached by the
 * node-environment unit suite at all.
 */

import { COORD_STEP } from '../../model/drag';

/**
 * The on-screen cell size the ladder aims for, in CSS pixels.
 *
 * Not a free choice: it is pinned by the frame this page opens at. That frame puts roughly
 * 46 screen pixels to the unit, and there the ladder has to come out at exactly `COORD_STEP`
 * — the step a scene point's own drag uses — so the two pages of one document agree on their
 * grid where a teacher meets them, and so this feature changes no placement anyone was
 * already used to. Half of 46 is the target that puts that frame in the *middle* of `COORD_STEP`'s
 * own rung rather than near one of its edges: the rung then holds from about 33 to 65 px to
 * the unit, so an ordinary difference in canvas size cannot tip the page onto a neighbour.
 *
 * The cell then runs about 16–33 px across the ladder — squared exercise-book paper, which is
 * what it should read as: background texture the drawing sits on, not a second drawing
 * competing with it. Note that half a cell is a little more than the mouse pick radius, so
 * the grid can pull a placed point slightly further than a later click would reach; that is
 * exactly what `pointUnderPointer` in `ui/sketchSnap.ts` covers by letting a point claim its
 * own cell.
 */
export const TARGET_CELL_PX = 23;

/**
 * How far the step is allowed to travel from `COORD_STEP` in either direction — three
 * halvings down (0.0625) and five doublings up (16). Beyond those the grid has stopped
 * being a drawing aid: a step of a thousandth is finer than a schematic ever means
 * anything at, and one of a hundred units is a frame with two lines in it.
 */
export const MIN_GRID_STEP = COORD_STEP / 8;
export const MAX_GRID_STEP = COORD_STEP * 32;

/** Every fourth line is drawn heavier, so the eye can count cells without following each one. */
export const MAJOR_EVERY = 4;

/**
 * More lines than this in one direction and the grid is drawn as nothing at all: past that
 * density it is a flat grey wash that hides the drawing instead of helping place it, and
 * it costs a DOM node each. Reachable only by a frame far wider than the clamped step can
 * keep up with — the ladder holds the count near `frame ÷ TARGET_CELL_PX` everywhere else.
 */
const MAX_LINES = 400;

/**
 * The grid step for the current zoom, in sketch units: the power-of-two multiple of
 * `COORD_STEP` whose on-screen cell comes closest to `TARGET_CELL_PX`.
 *
 * **Why the step moves at all.** A fixed step has to be wrong at one end or the other: at
 * `COORD_STEP` the cell is a comfortable ~25 px in the frame the page opens at, an
 * unreadable 6 px once the teacher zooms out to fit a wide drawing, and a vast 100 px
 * square when they zoom in to place something carefully. A grid whose lines have merged
 * into a wash cannot be aimed at, so a promise to snap to it is empty exactly when a
 * teacher needs it most.
 *
 * **Why powers of two.** Each rung is either half or double its neighbour, so every line of
 * a coarser grid is also a line of a finer one: a point placed at 2 while zoomed out still
 * sits exactly on a grid line after zooming in to a step of 0.25. A ladder through, say,
 * 0.5 → 1 → 2.5 would strand earlier points between the lines of a later step and quietly
 * break the one promise this feature makes. The rungs are all multiples-or-divisors of
 * `COORD_STEP`, which is what keeps the page's default zoom snapping to exactly the step a
 * scene-point drag uses, so the two pages still feel like one document.
 */
export function gridStepFor(unitsPerPixel: number): number {
  if (!(unitsPerPixel > 0) || !Number.isFinite(unitsPerPixel)) return COORD_STEP;
  const wanted = unitsPerPixel * TARGET_CELL_PX;
  const rung = Math.round(Math.log2(wanted / COORD_STEP));
  const step = COORD_STEP * 2 ** rung;
  return Math.min(Math.max(step, MIN_GRID_STEP), MAX_GRID_STEP);
}

export interface GridLine {
  /** The coordinate the line sits at, in the same axis units the frame is given in. */
  at: number;
  /** Every `MAJOR_EVERY`-th line, counted from the origin, so the heavier lines never shift as the frame pans. */
  major: boolean;
}

export interface GridFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GridStage {
  width: number;
  height: number;
}

/**
 * Uniform sketch units represented by one CSS pixel under `xMidYMid meet`.
 *
 * The limiting SVG axis owns the scale. Reading only the width is correct while the
 * frame and the element share an aspect ratio, but becomes wrong as soon as a side-by-side
 * drawing expands into the full stage and the old frame is letterboxed.
 */
export function gridUnitsPerPixel(frame: GridFrame, stage: GridStage): number {
  if (!(stage.width > 0) || !(stage.height > 0)) return 0;
  return Math.max(frame.w / stage.width, frame.h / stage.height);
}

/**
 * The coordinate rectangle actually visible through an `xMidYMid meet` SVG viewport.
 *
 * `viewBox` describes the fitted rectangle, not the letterboxed strips around it. SVG
 * content may still draw into those strips, so the paper grid must cover this expanded
 * frame after a layout change instead of relying on an arbitrary percentage overscan.
 */
export function visibleGridFrame(frame: GridFrame, stage: GridStage): GridFrame {
  const unitsPerPixel = gridUnitsPerPixel(frame, stage);
  if (!(unitsPerPixel > 0)) return frame;
  const w = stage.width * unitsPerPixel;
  const h = stage.height * unitsPerPixel;
  return {
    x: frame.x + (frame.w - w) / 2,
    y: frame.y + (frame.h - h) / 2,
    w,
    h,
  };
}

/** The grid lines of one axis crossing `[from, from + size]`, in ascending order. */
function linesAcross(from: number, size: number, step: number): GridLine[] {
  if (!(step > 0) || !(size > 0)) return [];
  if (size / step > MAX_LINES) return [];
  const first = Math.ceil((from - 1e-9) / step);
  const last = Math.floor((from + size + 1e-9) / step);
  const lines: GridLine[] = [];
  for (let index = first; index <= last; index += 1) {
    lines.push({ at: index * step, major: index % MAJOR_EVERY === 0 });
  }
  return lines;
}

/**
 * The vertical and horizontal grid lines inside one frame, at `step`.
 *
 * The frame is whatever coordinates the caller draws in — `SketchPanel` passes its SVG
 * viewBox, whose y axis is the sketch's own flipped. The grid is symmetric about both
 * axes and its major lines are counted from the origin, which is fixed by that flip too,
 * so the same lines come out either way round and this function does not need to know
 * which convention it was handed.
 */
export function gridLines(frame: GridFrame, step: number): { verticals: GridLine[]; horizontals: GridLine[] } {
  return {
    verticals: linesAcross(frame.x, frame.w, step),
    horizontals: linesAcross(frame.y, frame.h, step),
  };
}

/** The grid step in the interface language, without trailing zeros. */
export function gridStepLabel(step: number): string {
  return decimalLabel(String(Number(step.toFixed(4))));
}
