/**
 * Pointer arbitration: the one place that decides "is this a click or a drag".
 *
 * The thresholds used to live separately in three places — the 3D scene and two flat drawings —
 * and disagreed: on the net a finger tremor of 8 px already counted as a pan, while on the figure
 * it did not yet. The rule must be single, otherwise the same gesture means different things at
 * the board depending on which drawing the teacher is looking at.
 *
 * The module is deliberately free of React and three.js: both the panels and the scene import it.
 */

export type PointerKind = 'mouse' | 'coarse';

/**
 * Thresholds separating a click from a drag, in CSS pixels.
 *
 * A finger on an interactive whiteboard wanders by 8-12 px even on a careful touch, so the click
 * threshold must be strictly greater than the upper bound of that spread. The drag threshold is
 * smaller than the click threshold: a movement that has started is picked up before the touch
 * stops counting as a click.
 */
export const GESTURE_SLOP: Record<PointerKind, { click: number; drag: number }> = {
  mouse: { click: 5, drag: 4 },
  coarse: { click: 14, drag: 10 },
};

/** Screen radius for picking an object, in CSS pixels. */
const PICK_RADIUS: Record<PointerKind, number> = { mouse: 10, coarse: 20 };

/**
 * How long a finger stays in place for a touch to become a long press.
 *
 * A long press opens the same menu as a right click: an interactive whiteboard has no right
 * button. The gesture deliberately has no displacement threshold of its own — the drag threshold
 * of the same pointer serves (`gestureSlop(pointerType, 'drag')`): a finger that has moved
 * farther is already rotating the scene, and two different numbers would leave a gap in which
 * the gesture has stopped being a press and has not yet become a rotation.
 */
export const LONG_PRESS_MS = 500;

/** A pen behaves like a finger: it is more precise, but has no rest on the glass. */
export function pointerKind(pointerType: string): PointerKind {
  return pointerType === 'mouse' ? 'mouse' : 'coarse';
}

export function gestureSlop(pointerType: string, threshold: 'click' | 'drag'): number {
  return GESTURE_SLOP[pointerKind(pointerType)][threshold];
}

export function pickRadiusPx(pointerType: string): number {
  return PICK_RADIUS[pointerKind(pointerType)];
}

/** Exactly what the gesture needs from an event: both PointerEvent and React.PointerEvent fit. */
export interface PointerSample {
  clientX: number;
  clientY: number;
  pointerId: number;
  pointerType: string;
}

export type GesturePhase = 'candidate' | 'moving' | 'done';

export interface GestureSession<T> {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly startX: number;
  readonly startY: number;
  readonly startTime: number;
  /** What the gesture holds for its lifetime: the panel's viewBox, the frozen scene projection. */
  readonly payload: T;
  phase: GesturePhase;
}

export function beginGesture<T>(event: PointerSample, payload: T, now = Date.now()): GestureSession<T> {
  return {
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    startX: event.clientX,
    startY: event.clientY,
    startTime: now,
    payload,
    phase: 'candidate',
  };
}

export type GestureMove =
  | { kind: 'below-slop' }
  | { kind: 'started'; dx: number; dy: number }
  | { kind: 'moving'; dx: number; dy: number };

/**
 * Pointer offset from the start of the gesture, with the threshold radius subtracted.
 *
 * Without the subtraction the drawing would jump by exactly the threshold at the moment of
 * triggering: the finger has moved 12 px "unnoticed" and the pan would start straight away at
 * 12 px. Here the offset is zero at the moment of the transition and then grows one to one with
 * the finger. Returning the finger to the press point returns the drawing too, rather than
 * pushing it the other way.
 */
export function advanceGesture<T>(
  session: GestureSession<T>,
  event: PointerSample,
  threshold: 'click' | 'drag',
): GestureMove {
  const rawX = event.clientX - session.startX;
  const rawY = event.clientY - session.startY;
  const length = Math.hypot(rawX, rawY);
  const slop = gestureSlop(session.pointerType, threshold);

  if (session.phase === 'candidate' && length < slop) return { kind: 'below-slop' };

  const started = session.phase === 'candidate';
  session.phase = 'moving';

  // length > 0 is guaranteed: either we passed the threshold above, or the gesture was already
  // moving, and a zero offset gives a zero shift without a division.
  const scale = length > 0 ? Math.max(0, (length - slop) / length) : 0;
  const dx = rawX * scale;
  const dy = rawY * scale;
  return started ? { kind: 'started', dx, dy } : { kind: 'moving', dx, dy };
}

/** The gesture ended as a click: the pointer never went beyond the threshold. */
export function isTap<T>(session: GestureSession<T>, event: PointerSample): boolean {
  if (session.phase === 'moving') return false;
  const length = Math.hypot(event.clientX - session.startX, event.clientY - session.startY);
  return length < gestureSlop(session.pointerType, 'click');
}

/**
 * The capture is taken on a stable element rather than on whatever is under the finger:
 * otherwise the gesture is lost as soon as the finger moves from a child shape to a neighbour.
 */
export function capturePointer(element: Element, event: PointerSample): void {
  try {
    element.setPointerCapture?.(event.pointerId);
  } catch {
    // A synthetic or already finished pointer does not take part in the browser's active-pointer
    // table. The gesture itself can still be handled without capture.
  }
}

export function releasePointer(element: Element, session: GestureSession<unknown>): void {
  if (element.hasPointerCapture?.(session.pointerId)) element.releasePointerCapture(session.pointerId);
}
