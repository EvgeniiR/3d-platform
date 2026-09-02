import type { ViewBox } from './flatFrame';
import { MIN_GRID_STEP, TARGET_CELL_PX } from './sketchGrid';

export interface SketchStageSize {
  width: number;
  height: number;
}

export interface SketchScreenPoint {
  x: number;
  y: number;
}

/**
 * Uniform user-coordinate scale used by an SVG with `preserveAspectRatio="xMidYMid meet"`.
 *
 * The larger of the two axis ratios is intentional: the smaller screen scale wins for
 * `meet`, so one screen pixel covers the larger number of user units. Using width for x
 * and height for y independently distorts navigation whenever the stage and viewBox have
 * different aspect ratios.
 */
export function sketchUnitsPerPixel(frame: ViewBox, stage: SketchStageSize): number {
  if (stage.width <= 0 || stage.height <= 0 || frame.w <= 0 || frame.h <= 0) return 0;
  return Math.max(frame.w / stage.width, frame.h / stage.height);
}

/**
 * Convert a point relative to the SVG element into its user coordinates, including the
 * centred letterbox introduced by `xMidYMid meet`. Points in the letterbox deliberately
 * extrapolate beyond the nominal viewBox, matching `getScreenCTM().inverse()`.
 */
export function screenPointInSketch(
  frame: ViewBox,
  stage: SketchStageSize,
  point: SketchScreenPoint,
): readonly [number, number] | null {
  const units = sketchUnitsPerPixel(frame, stage);
  if (units <= 0) return null;
  const drawnWidth = frame.w / units;
  const drawnHeight = frame.h / units;
  const offsetX = (stage.width - drawnWidth) / 2;
  const offsetY = (stage.height - drawnHeight) / 2;
  return [
    frame.x + (point.x - offsetX) * units,
    frame.y + (point.y - offsetY) * units,
  ];
}

/** Pan a frame by a screen-space drag without stretching either axis in a letterbox. */
export function panSketchFrame(
  frame: ViewBox,
  delta: SketchScreenPoint,
  stage: SketchStageSize,
): ViewBox {
  const units = sketchUnitsPerPixel(frame, stage);
  if (units <= 0) return frame;
  return {
    ...frame,
    x: frame.x - delta.x * units,
    y: frame.y - delta.y * units,
  };
}

/**
 * Scale `frame` while keeping one user-coordinate anchor under the current screen point.
 * The screen point may move between pinch frames, so this handles pan and zoom together.
 */
export function scaleSketchFrameAt(
  frame: ViewBox,
  factor: number,
  anchor: readonly [number, number],
  screenPoint: SketchScreenPoint,
  stage: SketchStageSize,
): ViewBox {
  if (!(factor > 0) || stage.width <= 0 || stage.height <= 0) return frame;
  const sized: ViewBox = { x: 0, y: 0, w: frame.w * factor, h: frame.h * factor };
  const units = sketchUnitsPerPixel(sized, stage);
  if (units <= 0) return frame;
  const offsetX = (stage.width - sized.w / units) / 2;
  const offsetY = (stage.height - sized.h / units) / 2;
  return {
    x: anchor[0] - (screenPoint.x - offsetX) * units,
    y: anchor[1] - (screenPoint.y - offsetY) * units,
    w: sized.w,
    h: sized.h,
  };
}

/**
 * How much further out than «вписать» the sheet may be pulled before the zoom stops.
 *
 * The page has no other stop of its own. Line strokes are `non-scaling-stroke` and hold
 * their screen width at any zoom, but everything that carries meaning is drawn in the
 * sketch's own coordinates and shrinks with the frame: a point is `0.22 · SKETCH_UNIT`
 * across, its name is `SKETCH_UNIT` tall, and the halo behind both is thinner still. On a
 * full-screen desktop canvas the page opens at about 42 px to the unit, where those are an
 * 11 px dot and a 25 px letter; five times further out they are 2 px and 5 px, the
 * selection ring — a flat 2 px — swallows the point it is meant to mark, and the pick
 * radius (10 px mouse, 20 px touch) covers a stretch of drawing wide enough to catch the
 * wrong thing. The grid ladder is no help either: it keeps doubling its step until about
 * 23× out and stops drawing itself only past 350×, so a teacher pulls the wheel through
 * two orders of magnitude with nothing on screen changing character — an endless identical
 * grid looks the same at every scale.
 *
 * So the stop is taken from the drawing rather than from a round number: past «вписать»
 * stretched by this much there is nothing left to look at that the teacher has not already
 * been shown, and everything they drew has turned into specks. The room is measured
 * against the frame «вписать» itself would choose, not against the drawing's own span, so
 * the fit is inside the range by construction for any drawing and any canvas — the
 * padding «вписать» adds is already counted in the number this multiplies.
 */
export const SKETCH_ZOOM_ROOM = 1.6;

/**
 * The frame an empty «Набросок» opens at — room enough for a dozen points without panning.
 *
 * It lives here rather than in the panel because it is half of the zoom range: the sheet a
 * teacher starts on is the one they must always be able to get back to, however little is
 * drawn on it, so `sketchScaleRange` floors the zoom-out stop at this frame.
 */
export const SKETCH_OPENING_FRAME: ViewBox = { x: -9, y: -9, w: 18, h: 18 };

/** The rectangle a drawing occupies, in the sketch's own coordinates (y points up). */
export interface SketchDrawingBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * The frame «вписать» shows for a drawing with these bounds — the drawing, a margin
 * around it, and the canvas centred on it.
 *
 * The margin is a quarter of the drawing's longer side plus one unit, so a drawing of any
 * size is shown with the same proportion of air around it and a single point still gets a
 * frame rather than a magnified speck. Both axes take the same margin: the frame covers
 * the whole canvas and the scale is uniform, so the shorter side simply gets the slack.
 *
 * The y coordinate comes out negated because the SVG frame is the sketch's own axes
 * flipped, exactly as `SketchPanel` draws them.
 */
export function sketchFitFrame(bounds: SketchDrawingBounds, stage: SketchStageSize): ViewBox {
  const w = Math.max(bounds.maxX - bounds.minX, 2);
  const h = Math.max(bounds.maxY - bounds.minY, 2);
  const pad = Math.max(w, h) * 0.25 + 1;
  const centreX = (bounds.minX + bounds.maxX) / 2;
  const centreY = (bounds.minY + bounds.maxY) / 2;
  if (stage.width <= 0 || stage.height <= 0) {
    return { x: centreX - w / 2 - pad, y: -centreY - h / 2 - pad, w: w + 2 * pad, h: h + 2 * pad };
  }
  const units = Math.max((w + 2 * pad) / stage.width, (h + 2 * pad) / stage.height);
  const frameW = stage.width * units;
  const frameH = stage.height * units;
  return { x: centreX - frameW / 2, y: -centreY - frameH / 2, w: frameW, h: frameH };
}

/** The scales a sketch may be shown at, in sketch units per screen pixel. */
export interface SketchScaleRange {
  /** The finest scale — the zoom-in stop. */
  min: number;
  /** The coarsest scale — the zoom-out stop. */
  max: number;
}

/**
 * The scales this drawing may be shown at on this canvas.
 *
 * `fit` is the frame «вписать» would choose right now. The coarser of that and
 * `SKETCH_OPENING_FRAME` sets the zoom-out stop (times `SKETCH_ZOOM_ROOM`): a small
 * drawing must not lock the teacher inside a frame tighter than the sheet they started
 * on, and a large one must stay reachable whole. Because the stop is measured from the
 * fit and the room is greater than one, «вписать» always lands inside the range.
 *
 * The zoom-in stop is where the grid stops following: `gridStepFor` aims each rung at
 * `TARGET_CELL_PX`, and below `MIN_GRID_STEP / TARGET_CELL_PX` the ladder has run out of
 * rungs and the cells simply grow. Nothing on the page is drawn finer than that step, so
 * there is nothing further in to see either. A drawing small enough that «вписать» itself
 * goes past that rung takes the range with it, for the same reason as at the other end:
 * whatever the fit shows must be a place the teacher is allowed to stand.
 */
export function sketchScaleRange(fit: ViewBox, stage: SketchStageSize): SketchScaleRange {
  const fitted = sketchUnitsPerPixel(fit, stage);
  const max = Math.max(fitted, sketchUnitsPerPixel(SKETCH_OPENING_FRAME, stage)) * SKETCH_ZOOM_ROOM;
  return { min: Math.min(MIN_GRID_STEP / TARGET_CELL_PX, fitted, max), max };
}

/**
 * The part of a requested zoom that stays inside the range — 1 when the stop is reached.
 *
 * Clamping the factor rather than the resulting frame keeps every way of zooming honest
 * at once: the wheel, the +/− buttons and a pinch all scale their frame by a factor and
 * differ only in what they hold still while doing it, so each of them keeps its own
 * anchor and none of them can slip past the stop.
 *
 * A frame already outside the range — the drawing shrank under it, or a deletion pulled
 * the fit in — is not yanked back. It may always move toward the range and never further
 * from it, so the view a teacher is looking at stays where they left it.
 */
export function allowedSketchZoomFactor(
  frame: ViewBox,
  factor: number,
  stage: SketchStageSize,
  range: SketchScaleRange,
): number {
  const scale = sketchUnitsPerPixel(frame, stage);
  if (!(scale > 0) || !(factor > 0) || !(range.max > 0)) return factor;
  const wanted = Math.min(
    Math.max(scale * factor, Math.min(range.min, scale)),
    Math.max(range.max, scale),
  );
  return wanted / scale;
}

/**
 * Rounding room for «the stop is reached».
 *
 * A clamped zoom lands on the stop through a frame whose width was multiplied by the
 * previous answer and then measured again, so it arrives within the last bits of the
 * limit rather than exactly on it. Compared strictly, the button that can no longer move
 * the sheet would still look live.
 */
const AT_THE_STOP = 1e-6;

/** Whether zooming by `factor` still moves the sheet — what the +/− buttons are enabled by. */
export function sketchZoomHasRoom(
  frame: ViewBox,
  factor: number,
  stage: SketchStageSize,
  range: SketchScaleRange,
): boolean {
  return Math.abs(allowedSketchZoomFactor(frame, factor, stage, range) - 1) > AT_THE_STOP;
}
