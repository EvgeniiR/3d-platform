/**
 * Continuity of point dragging.
 *
 * A mouse ray running along the drag surface turns one pixel of jitter into tens of world units,
 * and the point leaps away in a discontinuous jump: in the audit one more pointer move of about
 * 11 px shifted a coordinate from 3678 to 5931. An absolute limit on the coordinate does not
 * work here — a teacher has the right to take a point arbitrarily far, just not in one frame. So
 * what is limited is not the coordinate but the step: the world displacement per frame is related
 * to the screen displacement in the same frame.
 *
 * The module is free of three.js: the quantities arrive as numbers so the rule can be checked
 * without WebGL.
 */

export interface ContinuityLimits {
  /** World units per screen pixel at the grab point. */
  worldPerPixel: number;
  /** The scene radius at the moment of the grab. */
  sceneRadius: number;
}

/** A floor in pixels: pointermove also arrives with zero displacement, yet the ray still moves slightly. */
const DRAG_PIXEL_FLOOR = 1;

/**
 * An allowance for an oblique plane. The scale is measured once, at the grab point, and grows as
 * the pointer moves toward the horizon: the angle of incidence of the ray can drop from a right
 * angle to the accepted grazing limit (cosine 0.12), which is already more than an eightfold
 * growth. Twelve covers it together with the growth of the distance and is still three orders of
 * magnitude below the jump for the sake of which the rule is introduced.
 */
export const DRAG_SCALE_SLACK = 12;

/** No frame moves the point by more than this fraction of the scene radius. */
export const DRAG_RADIUS_CAP = 0.75;

/** How much world may be covered in a frame at this screen displacement. */
export function continuityBudget(screenDelta: number, limits: ContinuityLimits): number {
  return Math.min(limits.worldPerPixel * (screenDelta + DRAG_PIXEL_FLOOR) * DRAG_SCALE_SLACK, limits.sceneRadius * DRAG_RADIUS_CAP);
}

export function acceptsDelta(worldDelta: number, screenDelta: number, limits: ContinuityLimits): boolean {
  if (!Number.isFinite(worldDelta) || !Number.isFinite(screenDelta)) return false;
  return worldDelta <= continuityBudget(screenDelta, limits);
}

export interface RefitInput {
  /** The frame was requested explicitly: a new scene, a loaded document, a view button. */
  requested: boolean;
  /** The current scene radius and the radius the camera was last fitted to. */
  sceneRadius: number;
  fittedRadius: number;
  /** Whether a point is being dragged right now. */
  dragging: boolean;
  /**
   * Whether the camera follows a noticeable change of the scene's size by itself. A scene without
   * a figure holds constructions on the coordinate frame: they never move the view, only a
   * requested fit does.
   */
  followsSize?: boolean;
}

/** How much the scene must grow or shrink for the frame to be worth refitting. */
const REFIT_GROWTH = 1.35;
const REFIT_SHRINK = 0.7;

export type RefitDecision = 'now' | 'later' | 'no';

/**
 * Whether to move the camera.
 *
 * While a point is being dragged — never: the drag is computed in the same frame in which it
 * began, and a camera that adjusts to the grown figure itself accelerates the very movement that
 * made the figure grow. A deferred frame is not lost — it happens on release.
 */
export function refitDecision({ requested, sceneRadius, fittedRadius, dragging, followsSize = true }: RefitInput): RefitDecision {
  const ratio = fittedRadius > 0 ? sceneRadius / fittedRadius : Infinity;
  // A camera never fitted has nothing to keep still: it is fitted once, whatever the scene holds.
  const resized = !(fittedRadius > 0) || (followsSize && (ratio > REFIT_GROWTH || ratio < REFIT_SHRINK));
  if (!(requested || resized)) return 'no';
  return dragging ? 'later' : 'now';
}

export interface GrabGeometry {
  /** Distance from the camera to the grab point. */
  distance: number;
  /** Cosine of the angle between the ray and the normal of the drag surface. */
  cosIncidence: number;
  /** The camera's vertical field of view, in radians. */
  fov: number;
  /** The canvas height in CSS pixels. */
  height: number;
}

/**
 * How much world falls on one screen pixel at the grab point.
 *
 * A one-pixel pointer shift turns the ray by `2·tg(fov/2)/height` radians; at distance
 * `distance` that gives the same arc in the world. An oblique ray stretches it along the drag
 * surface — hence the division by the cosine of the angle of incidence. A grazing ray does not
 * reach this point: such a gesture is rejected earlier, so the denominator is bounded below.
 */
export function worldPerPixelAt({ distance, cosIncidence, fov, height }: GrabGeometry): number {
  if (height <= 0) return Infinity;
  const perPixel = (2 * Math.tan(fov / 2)) / height;
  return (distance * perPixel) / Math.max(Math.abs(cosIncidence), 1e-3);
}

/**
 * World units per screen pixel in parallel projection. Unlike `worldPerPixelAt` it does
 * not depend on the distance: the parallel camera draws every depth at one scale, so the
 * frame's half-height in the world over the canvas's height is the answer, stretched by
 * the same oblique-ray factor.
 */
export function worldPerPixelParallel({
  halfHeight,
  cosIncidence,
  height,
}: {
  halfHeight: number;
  cosIncidence: number;
  height: number;
}): number {
  if (height <= 0) return Infinity;
  return (2 * halfHeight) / height / Math.max(Math.abs(cosIncidence), 1e-3);
}
