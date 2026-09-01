import type { ViewBox } from './flatFrame';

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
