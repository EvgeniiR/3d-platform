import { describe, expect, it } from 'vitest';
import type { ViewBox } from './flatFrame';
import { SKETCH_UNIT } from './sketchGeometry';
import { gridStepFor, MIN_GRID_STEP } from './sketchGrid';
import {
  allowedSketchZoomFactor,
  panSketchFrame,
  SKETCH_OPENING_FRAME,
  SKETCH_ZOOM_ROOM,
  scaleSketchFrameAt,
  screenPointInSketch,
  sketchFitFrame,
  sketchScaleRange,
  sketchUnitsPerPixel,
  sketchZoomHasRoom,
  type SketchDrawingBounds,
} from './sketchNavigation';

const FRAME = { x: -9, y: -9, w: 18, h: 18 };
const WIDE_STAGE = { width: 1000, height: 500 };

describe('sketch navigation with SVG letterboxing', () => {
  it('uses one uniform scale for an 18×18 viewBox in a 1000×500 stage', () => {
    expect(sketchUnitsPerPixel(FRAME, WIDE_STAGE)).toBeCloseTo(18 / 500, 12);
    const topLeft = screenPointInSketch(FRAME, WIDE_STAGE, { x: 250, y: 0 });
    const bottomRight = screenPointInSketch(FRAME, WIDE_STAGE, { x: 750, y: 500 });
    const letterbox = screenPointInSketch(FRAME, WIDE_STAGE, { x: 0, y: 250 });
    expect(topLeft?.[0]).toBeCloseTo(-9, 12);
    expect(topLeft?.[1]).toBeCloseTo(-9, 12);
    expect(bottomRight?.[0]).toBeCloseTo(9, 12);
    expect(bottomRight?.[1]).toBeCloseTo(9, 12);
    expect(letterbox?.[0]).toBeCloseTo(-18, 12);
    expect(letterbox?.[1]).toBeCloseTo(0, 12);
  });

  it('pans both axes by the same user-units-per-pixel scale', () => {
    const panned = panSketchFrame(FRAME, { x: 100, y: -50 }, WIDE_STAGE);
    expect(panned).toEqual({ x: -12.6, y: -7.2, w: 18, h: 18 });
  });

  it('keeps a pinch anchor under a moving midpoint while scaling', () => {
    const anchor = screenPointInSketch(FRAME, WIDE_STAGE, { x: 250, y: 250 });
    if (!anchor) throw new Error('Expected a valid pinch anchor');
    expect(anchor[0]).toBeCloseTo(-9, 12);
    expect(anchor[1]).toBeCloseTo(0, 12);

    const scaled = scaleSketchFrameAt(FRAME, 0.5, anchor, { x: 350, y: 250 }, WIDE_STAGE);
    expect(scaled.x).toBeCloseTo(-10.8, 12);
    expect(scaled.y).toBeCloseTo(-4.5, 12);
    expect(scaled.w).toBe(9);
    expect(scaled.h).toBe(9);
    expect(screenPointInSketch(scaled, WIDE_STAGE, { x: 350, y: 250 })?.[0]).toBeCloseTo(anchor[0], 12);
    expect(screenPointInSketch(scaled, WIDE_STAGE, { x: 350, y: 250 })?.[1]).toBeCloseTo(anchor[1], 12);
  });
});

/**
 * The zoom range: how far the sheet may be pulled either way, and why those are the ends.
 *
 * Swept rather than sampled, because the defect lives in a parameter. A sheet that stops
 * one notch too late looks fine at the canvas size and drawing size that happened to be
 * open when the number was picked, and strands the teacher on the next one — the drawing
 * shrinks to specks with the grid looking identical all the way out, so nothing on screen
 * says how far they have gone.
 */
const CANVASES = [
  { width: 996, height: 891 }, // a teacher at a PC with both columns open
  { width: 516, height: 710 }, // the same page in a smaller window
  { width: 1400, height: 420 }, // wide and short
  { width: 380, height: 900 }, // a narrow board panel
];

const DRAWINGS: { of: string; bounds: SketchDrawingBounds }[] = [
  { of: 'nothing but one point', bounds: { minX: 3, minY: 3, maxX: 3, maxY: 3 } },
  { of: 'a small triangle', bounds: { minX: -2, minY: -1, maxX: 2, maxY: 3 } },
  { of: 'a figure filling the opening sheet', bounds: { minX: -8, minY: -8, maxX: 8, maxY: 8 } },
  { of: 'a wide two-plane drawing', bounds: { minX: -40, minY: -6, maxX: 40, maxY: 6 } },
  { of: 'a tall one', bounds: { minX: -5, minY: -60, maxX: 5, maxY: 60 } },
  { of: 'one built far from the origin', bounds: { minX: 120, minY: 80, maxX: 150, maxY: 96 } },
];

/** What `SketchPanel` asks for: the fit of what is drawn, or the opening sheet when nothing is. */
function rangeFor(bounds: SketchDrawingBounds | null, stage: { width: number; height: number }) {
  return sketchScaleRange(bounds ? sketchFitFrame(bounds, stage) : SKETCH_OPENING_FRAME, stage);
}

/** Zooming the way the panel does: the frame is scaled by whatever factor the range allows. */
function zoomedRepeatedly(
  frame: ViewBox,
  factor: number,
  times: number,
  stage: { width: number; height: number },
  range: ReturnType<typeof sketchScaleRange>,
): ViewBox {
  let current = frame;
  for (let step = 0; step < times; step += 1) {
    const allowed = allowedSketchZoomFactor(current, factor, stage, range);
    current = { ...current, w: current.w * allowed, h: current.h * allowed };
  }
  return current;
}

describe('how far the sketch may be zoomed', () => {
  it('always contains what «вписать» shows, for any drawing on any canvas', () => {
    for (const stage of CANVASES) {
      for (const { of, bounds } of DRAWINGS) {
        const fit = sketchFitFrame(bounds, stage);
        const range = rangeFor(bounds, stage);
        const scale = sketchUnitsPerPixel(fit, stage);
        expect(`${of}: ${scale <= range.max * (1 + 1e-12)}`).toBe(`${of}: true`);
        expect(`${of}: ${scale >= range.min * (1 - 1e-12)}`).toBe(`${of}: true`);
      }
    }
  });

  it('always lets the teacher back to the sheet the page opened on', () => {
    for (const stage of CANVASES) {
      for (const { of, bounds } of DRAWINGS) {
        const range = rangeFor(bounds, stage);
        const opening = sketchUnitsPerPixel(SKETCH_OPENING_FRAME, stage);
        expect(`${of}: ${opening <= range.max && opening >= range.min}`).toBe(`${of}: true`);
      }
    }
  });

  it('stops the wheel and the buttons at the same place, however long either is held', () => {
    for (const stage of CANVASES) {
      for (const { of, bounds } of DRAWINGS) {
        const range = rangeFor(bounds, stage);
        const fit = sketchFitFrame(bounds, stage);
        // Sixty wheel notches and twenty button presses are both far past the stop.
        const byWheel = zoomedRepeatedly(fit, 1.1, 60, stage, range);
        const byButton = zoomedRepeatedly(fit, 1.25, 20, stage, range);
        const wheelScale = sketchUnitsPerPixel(byWheel, stage);
        const buttonScale = sketchUnitsPerPixel(byButton, stage);
        expect(wheelScale).toBeCloseTo(range.max, 9);
        expect(buttonScale).toBeCloseTo(range.max, 9);
        // And once there, neither of them moves the sheet any further: the buttons say so
        // by going grey, and `sketchZoomHasRoom` is the very answer they read.
        expect(`${of}: ${sketchZoomHasRoom(byWheel, 1.1, stage, range)}`).toBe(`${of}: false`);
        expect(`${of}: ${sketchZoomHasRoom(byButton, 1.25, stage, range)}`).toBe(`${of}: false`);
      }
    }
  });

  it('never lets the drawing shrink past 1.6× of what «вписать» shows', () => {
    for (const stage of CANVASES) {
      for (const { of, bounds } of DRAWINGS) {
        const fit = sketchFitFrame(bounds, stage);
        const range = rangeFor(bounds, stage);
        const far = zoomedRepeatedly(fit, 1.1, 60, stage, range);
        const shrunkBy = sketchUnitsPerPixel(far, stage) / sketchUnitsPerPixel(fit, stage);
        // A drawing smaller than the opening sheet is measured against that sheet instead,
        // so it may fall further behind its own fit — never behind the sheet's.
        const against = Math.max(
          sketchUnitsPerPixel(fit, stage),
          sketchUnitsPerPixel(SKETCH_OPENING_FRAME, stage),
        ) / sketchUnitsPerPixel(fit, stage);
        expect(`${of}: ${shrunkBy <= against * SKETCH_ZOOM_ROOM + 1e-12}`).toBe(`${of}: true`);
      }
    }
  });

  it('stops zooming in where the grid runs out of rungs', () => {
    for (const stage of CANVASES) {
      for (const { of, bounds } of DRAWINGS) {
        const range = rangeFor(bounds, stage);
        const close = zoomedRepeatedly(sketchFitFrame(bounds, stage), 1 / 1.1, 60, stage, range);
        const scale = sketchUnitsPerPixel(close, stage);
        expect(scale).toBeCloseTo(range.min, 12);
        // The stop is the ladder's own last rung: one step finer and the cells would just
        // grow while the step stayed put, which is the grid no longer following the zoom.
        expect(`${of}: ${gridStepFor(scale)}`).toBe(`${of}: ${MIN_GRID_STEP}`);
      }
    }
  });

  it('keeps a frame that fell outside the range where it is, and lets it come back', () => {
    const stage = CANVASES[0];
    // A large drawing zoomed out to its stop, then deleted down to a small one: the frame
    // the teacher is looking at is now coarser than the new stop allows.
    const range = rangeFor({ minX: -1, minY: -1, maxX: 1, maxY: 1 }, stage);
    const wide = zoomedRepeatedly(
      sketchFitFrame({ minX: -40, minY: -40, maxX: 40, maxY: 40 }, stage),
      1.1,
      60,
      stage,
      rangeFor({ minX: -40, minY: -40, maxX: 40, maxY: 40 }, stage),
    );
    expect(sketchUnitsPerPixel(wide, stage)).toBeGreaterThan(range.max);
    expect(allowedSketchZoomFactor(wide, 1.1, stage, range)).toBe(1);
    expect(allowedSketchZoomFactor(wide, 1 / 1.1, stage, range)).toBeCloseTo(1 / 1.1, 12);
  });

  it('leaves a point and its name legible at the stop on a teacher’s own canvas', () => {
    // The number `SKETCH_ZOOM_ROOM` was chosen for, read back as what a teacher sees: the
    // page opens at about 42 px to the unit on a full-screen desktop, and the stop is a
    // little over half of that rather than a fifth of it.
    const stage = CANVASES[0];
    const range = rangeFor(null, stage);
    const pixelsPerUnit = 1 / range.max;
    expect(pixelsPerUnit).toBeGreaterThan(30);
    expect(SKETCH_UNIT * pixelsPerUnit).toBeGreaterThan(18); // the letter of a point's name
    expect(2 * 0.22 * SKETCH_UNIT * pixelsPerUnit).toBeGreaterThan(8); // the dot itself
  });
});
