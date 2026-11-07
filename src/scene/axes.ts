/**
 * How far each coordinate half-axis extends.
 *
 * The axis length is not decoration but part of the drawing: it is how a reader finds the origin
 * and the directions in which x, y, z grow. So it has two requirements at once, and they pull in
 * opposite directions. An axis must reach **beyond** the figure, otherwise its arrowhead end hides
 * inside the body and the label lands on the edges. And it must stay **inside the frame** of
 * «fit to view», otherwise the arrow with its letter runs off the edge of the canvas — which is
 * what happened while the length was constant: for a cube the x and z labels stood beyond the
 * boundary, and for a sphere of radius 3 the axes ran from −1 to +5, ending inside the body.
 *
 * The module deliberately does not depend on three.js — only numbers — so the rule is checked by
 * sweeping over figures rather than by looking at a scene.
 */

import { MIN_RADIUS } from '../geometry/extent';
import { cleanNumber, ladderStep } from '../geometry/gridScale';
import type { Vec } from '../geometry/vec';
import type { MeasureScale } from '../math/dimension';
import { COORDINATE_AXES, type CoordinateAxis } from '../model/coordinateFrame';

export interface AxisFrame {
  /** The figure's box together with the bodies and the origin: minimum and maximum per axis. */
  min: [number, number, number];
  max: [number, number, number];
  /** The centre of the «fit to view» frame and its radius — the very sphere the camera aims at. */
  centre: [number, number, number];
  radius: number;
  /** The scene's screen unit: the offsets for the arrowhead and the letter are measured from it. */
  unit: number;
  /** The step of the marks on the axes (`gridStep`); one unit when absent. */
  step?: number;
}

/**
 * The axis length is rounded to a quarter of a mark's step (a quarter of a unit while the marks stand at
 * every unit): otherwise the axes would be rebuilt every frame of a drag.
 */
export function quantizeAxis(value: number, outward = false, step = 1): number {
  const quantum = step / 4;
  return cleanNumber(Math.max((outward ? Math.ceil(value / quantum - 1e-9) : Math.round(value / quantum)) * quantum, quantum));
}

/**
 * How far the axis may extend in this direction so that the arrowhead with its letter stay in
 * the frame.
 *
 * The «fit to view» frame is a sphere of radius `radius · 1.25` around the middle of the scene.
 * We intersect it with the axis ray and leave room for the letter itself.
 */
function axisReach(frame: AxisFrame, dir: readonly [number, number, number], labelGap: number): number {
  const limit = Math.max(frame.radius, MIN_RADIUS) * 1.25 - labelGap;
  const along = frame.centre[0] * dir[0] + frame.centre[1] * dir[1] + frame.centre[2] * dir[2];
  const centreLengthSq = frame.centre[0] ** 2 + frame.centre[1] ** 2 + frame.centre[2] ** 2;
  const perpendicular = Math.max(centreLengthSq - along * along, 0);
  const half = Math.sqrt(Math.max(limit * limit - perpendicular, 0));
  // The radius already reserves the label offset. The intersection is positive
  // because the figure box includes the origin; a minimum fraction of the scene
  // radius could push the letter outside the frame in a shifted figure.
  return Math.max(along + half, 0);
}

/** Both halves of one axis: forward along the direction and backward against it. */
export function axisSpan(frame: AxisFrame, axis: 0 | 1 | 2): { forward: number; backward: number } {
  const dir: [number, number, number] = [0, 0, 0];
  dir[axis] = 1;
  const back: [number, number, number] = [0, 0, 0];
  back[axis] = -1;
  // The arrowhead stands clear of the vertex the axis passes through. An axis that ends at the
  // figure's own corner puts its arrowhead on that vertex, and the edge it runs along then reads
  // as a vector of the figure (an edge AB of a cube standing on the origin A, with the x axis
  // along it). A gap of a third of the unit leaves the head clearly beyond the corner.
  const gap = frame.unit * 0.32;
  const labelGap = frame.unit * 0.1;

  const outward = Math.max(frame.max[axis], 0) + gap;
  // The negative half is no shorter than a quarter of the positive one: otherwise, for a figure
  // lying entirely in the first octant, the axes look like two sticks from a corner rather than
  // like a coordinate system.
  const inward = Math.max(-Math.min(frame.min[axis], 0) + gap, outward * 0.22);
  return {
    // Rounding inward can consume the small space available beyond an axial vertex.
    // One outward quarter-unit is the existing fit tolerance for axis decoration.
    forward: quantizeAxis(Math.min(outward, axisReach(frame, dir, labelGap)), true, frame.step),
    backward: quantizeAxis(Math.min(inward, axisReach(frame, back, labelGap)), false, frame.step),
  };
}

/** Keep the whole arrow cone beyond the figure, including a vertex's visible marker. */
export function axisHeadHeight(frame: AxisFrame, axis: 0 | 1 | 2, forward: number, drawScale: number): number {
  const wanted = frame.unit * 0.07 * drawScale;
  const vertexRadius = frame.unit * 0.017 * drawScale;
  const readingGap = frame.unit * 0.02;
  const available = forward - Math.max(frame.max[axis], 0) - vertexRadius - readingGap;
  // At the largest classroom scale a full-size head and its letter may not both fit.
  // Shorten the decorative head rather than extend the frame or cover a vertex.
  return Math.min(wanted, Math.max(available, 0));
}

/** The drawn extent of one axis: how far it runs in the positive and in the negative direction. */
export interface AxisExtent {
  axis: CoordinateAxis;
  forward: number;
  backward: number;
}

/** The three axes as they are drawn for this frame. */
export function axisExtents(frame: AxisFrame): AxisExtent[] {
  return COORDINATE_AXES.map((axis, index) => ({ axis, ...axisSpan(frame, index as 0 | 1 | 2) }));
}

/** An axis as a line a press can hit. */
export interface AxisPickSpan {
  id: CoordinateAxis;
  a: Vec;
  b: Vec;
}

/**
 * The axes a press can hit: the whole drawn line while the axes are shown, nothing while they
 * are not (D-073) — a hidden axis is not an invisible active area.
 */
export function axisPickSpans(extents: readonly AxisExtent[], shown: boolean): AxisPickSpan[] {
  if (!shown) return [];
  return extents.map(({ axis, forward, backward }) => {
    const index = COORDINATE_AXES.indexOf(axis);
    const a: [number, number, number] = [0, 0, 0];
    const b: [number, number, number] = [0, 0, 0];
    a[index] = -backward;
    b[index] = forward;
    return { id: axis, a, b };
  });
}

/* ─────────────────────── the unit vectors i, j, k (D-102) ─────────────────────── */

/** The names of the frame's unit vectors, along Ox, Oy, Oz. */
export const UNIT_VECTOR_NAMES = ['i', 'j', 'k'] as const;
export type UnitVectorName = (typeof UNIT_VECTOR_NAMES)[number];

/**
 * A unit of the drawing is one length unit of the document only when the scale is a number of
 * units. Under the symbolic scale `a` one axis tick is `a`, not 1, and an arrow called i would
 * claim a length it does not have.
 */
export const unitVectorsAvailable = (scale: MeasureScale): boolean => scale.kind !== 'symbol';

/** A unit shorter than this on the screen draws no unit vector: a vector is never drawn longer than its unit (D-069). */
export const UNIT_VECTOR_LEAST_PX = 24;
/** Back in at this length: the arrows do not flicker while the camera hovers at the edge. */
export const UNIT_VECTOR_BACK_PX = 28;

/** Whether the unit vectors may be drawn when a unit takes `pixels` on the screen, given whether they were. */
export const unitVectorsLongEnough = (was: boolean, pixels: number): boolean =>
  pixels >= (was ? UNIT_VECTOR_LEAST_PX : UNIT_VECTOR_BACK_PX);

/** Whether the unit vectors are drawn: they are part of the axes and appear only with them. */
export const unitVectorsDrawn = (flags: { axes: boolean; unitVectors: boolean }): boolean => flags.axes && flags.unitVectors;

/**
 * The flags the scene is drawn with: the switch of the unit vectors counts only where the scale
 * gives them a length, so a document that has it on keeps it when the scale becomes `a` and
 * the arrows are simply not drawn.
 */
export function drawnFlags<T extends { unitVectors: boolean; axisNumbers: boolean }>(flags: T, scale: MeasureScale): T {
  if (unitVectorsAvailable(scale) || !(flags.unitVectors || flags.axisNumbers)) return flags;
  // The numbers on the ticks are counted in units too: under the symbolic scale a tick is `a`, not 1.
  return { ...flags, unitVectors: false, axisNumbers: false };
}

/** Whether the ticks carry numbers: they belong to the axes and appear only with them. */
export const axisNumbersDrawn = (flags: { axes: boolean; axisNumbers: boolean }): boolean => flags.axes && flags.axisNumbers;

/**
 * Which marks of an axis are written: the multiples of a stop of the ladder (`ladderStep`), the least at which
 * two neighbouring numbers do not touch on screen.
 *
 * `unitOnScreen` is the vector from the tick k to the tick k + 1 as the camera sees it, the smallest
 * of the axis (the far end of a perspective axis is the crowded one); `label` is the largest number's
 * box and `gap` the reading gap, all in pixels. Two boxes `n` units apart are clear when they are
 * clear along the page's horizontal or along its vertical. An axis the camera looks along has no
 * room at all: no number is written (`Infinity`).
 */
export function tickLabelStep(unitOnScreen: readonly [number, number], label: { width: number; height: number }, gap: number): number {
  const [dx, dy] = [Math.abs(unitOnScreen[0]), Math.abs(unitOnScreen[1])];
  if (Math.hypot(dx, dy) < 1e-3) return Infinity;
  const across = Math.min(dx > 1e-9 ? (label.width + gap) / dx : Infinity, dy > 1e-9 ? (label.height + gap) / dy : Infinity);
  return ladderStep(across);
}

/** A unit vector as an arrow from the origin. */
export interface UnitVectorArrow {
  axis: CoordinateAxis;
  name: UnitVectorName;
  from: Vec;
  to: Vec;
}

/** The three arrows i = (1; 0; 0), j = (0; 1; 0), k = (0; 0; 1) from O. */
export function unitVectorArrows(): UnitVectorArrow[] {
  return COORDINATE_AXES.map((axis, index) => {
    const to: [number, number, number] = [0, 0, 0];
    to[index] = 1;
    return { axis, name: UNIT_VECTOR_NAMES[index], from: [0, 0, 0], to };
  });
}

/**
 * Where the letter of a unit vector stands: beyond the arrow's tip along the vector, as the axis
 * letters stand beyond the axes' ends, and `side` to one side, off the axis line (Oz for i and j,
 * Ox for k). Near the origin the tips are one unit apart, so the offsets are a fraction of the
 * arrow head and never of the figure, or a letter would read beside the neighbouring arrow.
 */
export function unitVectorLabelAnchor(arrow: UnitVectorArrow, gap: number, side: number): Vec {
  const across: Vec = arrow.axis === 'z' ? [1, 0, 0] : [0, 0, 1];
  const at = (index: 0 | 1 | 2): number =>
    arrow.to[index] + (arrow.to[index] === 0 ? 0 : gap * Math.sign(arrow.to[index])) + across[index] * side;
  return [at(0), at(1), at(2)];
}

/**
 * The frame the axes are measured against while the unit vectors are drawn: the tips of i, j, k
 * count as points of the figure, so an axis of a small figure still runs beyond its unit arrow.
 */
export function frameWithUnitVectors(frame: AxisFrame, drawn: boolean): AxisFrame {
  if (!drawn) return frame;
  return {
    ...frame,
    min: frame.min.map((value) => Math.min(value, 0)) as [number, number, number],
    max: frame.max.map((value) => Math.max(value, 1)) as [number, number, number],
  };
}
