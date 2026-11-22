/**
 * Dragging a point with the mouse: from the place it was dragged to — into a new definition.
 *
 * A point lives not by coordinates but by a definition (PointDef), and is computed with
 * exact arithmetic. The mouse gives a float, so "put it where it was dragged" is not
 * allowed: one drag of a vertex would turn √3 into 1.7321 and devalue the exact answer.
 * So a drag records only grid nodes — exactly like the snap on a click on a face.
 *
 * The second rule: a drag does not change the kind of the definition. A click on a face may
 * become the "midpoint of AB" (snapToNode in onFace.ts), but the point being dragged must
 * remain what it was — otherwise it would change its nature right under the cursor.
 *
 * The module turns exact plane normals into screen numbers and needs neither Three.js nor React.
 */

import { readPlaneRef, type PointPlaneRef } from './planeRef';
import { COORDINATE_AXES, type CoordinateAxis } from './coordinateFrame';
import type { PointDef } from './types';
import { vApprox } from '../math/vec3';
import { cleanNumber } from '../geometry/gridScale';
import { cross, dot, sub } from '../geometry/vec';
import { decimalString, faceParameters, insideFace, niceRatio, quarterString, ratioParts, type Vec } from './onFace';

const AXIS_UNIT: Record<CoordinateAxis, Vec> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** The surface along which the point travels. The scene builds a ray from it, the model a definition. */
export type DragConstraint =
  /** Free: the horizontal through the point, and with Shift the vertical. */
  | { kind: 'space'; origin: Vec }
  /** The plane of a face. */
  | { kind: 'plane'; origin: Vec; normal: Vec }
  /** The line on which the point lies. */
  | { kind: 'line'; from: Vec; to: Vec };

export interface DragOptions {
  /** The positions of the definition's supporting points — the vertices of the face for on-face, the ends of the segment for ratio. */
  refs: readonly Vec[];
  /** Snapping to the grid. The same switch as for a click on a face. */
  snap: boolean;
  /** Whole units instead of halves: a scene without a figure, where the coordinates of a lesson are whole numbers (`LESSON_STEP`). */
  whole?: boolean;
  /** The step of free coordinates in this scene (`sceneSnapSteps`); it replaces `whole` and the halves when given. */
  step?: number;
}

/** The grid step for free coordinates: halves read as school-style, quarters are already finer than needed. */
export const COORD_STEP = 1 / 2;

/** The grid step of free coordinates in a scene without a figure: the grid is drawn in whole cells, and a lesson's points are whole numbers. */
export const LESSON_STEP = 1;

/** The step snapping uses for free coordinates and for a point on an axis. */
export const coordStep = (whole: boolean | undefined): number => (whole ? LESSON_STEP : COORD_STEP);

/**
 * A coordinate snapped to `step`, as the exact text of a definition: multiples of a quarter read as
 * fractions (`5/2`), any other stop of the ladder as the decimal it is (`0.05`).
 */
export function snappedCoordinate(value: number, step: number): string {
  const snapped = cleanNumber(snapTo(value, step));
  return Math.abs(snapped * 4 - Math.round(snapped * 4)) < 1e-9 ? quarterString(snapped) : decimalString(snapped);
}

/**
 * The nearest multiple of the step — so that −0 does not get into the record.
 *
 * Exported for the flat “Sketch” page too: a sketch point drags on the same grid step
 * as a scene point (`COORD_STEP`), so the two pages feel like one document even though a
 * sketch coordinate is a plain number, not a `Rad` (see `SketchPoint` in `model/types.ts`).
 */
export function snapTo(value: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  return Object.is(snapped, -0) ? 0 : snapped;
}

/**
 * Whether such a point can be moved and along which surface.
 * null — the position is determined by other points (a midpoint, a centre), there is nothing to move.
 */
export function dragConstraintFor(def: PointDef, at: Vec, refs: readonly Vec[]): DragConstraint | null {
  switch (def.kind) {
    case 'coords':
      return { kind: 'space', origin: at };
    case 'on-circle':
    case 'on-face': {
      if (refs.length < 3) return null;
      const normal = cross(sub(refs[1], refs[0]), sub(refs[refs.length - 1], refs[0]));
      if (dot(normal, normal) < 1e-18) return null;
      return { kind: 'plane', origin: refs[0], normal };
    }
    case 'on-plane': {
      const normal = planeNormalOf(def, refs);
      if (normal === null || dot(normal, normal) < 1e-18) return null;
      // A coordinate plane has no points of its own: the plane passes through the point being moved.
      return { kind: 'plane', origin: refs[0] ?? at, normal };
    }
    case 'ratio':
      return refs.length === 2 ? { kind: 'line', from: refs[0], to: refs[1] } : null;
    case 'on-line':
      if (def.axis !== undefined) return { kind: 'line', from: [0, 0, 0], to: AXIS_UNIT[def.axis] };
      return refs.length === 2 ? { kind: 'line', from: refs[0], to: refs[1] } : null;
    // A surface point raycasts its solid; `bodyTargetToPointDef` uses body geometry
    // instead of point references to construct the replacement definition.
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return { kind: 'space', origin: at };
    case 'origin':
    case 'translate':
    case 'ray-length':
    case 'sss-point':
    case 'tetrahedron-box':
    case 'cross-circle':
    case 'cross-sphere':
    case 'midpoint':
    case 'polyhedron-center':
    case 'polyhedron-sphere-center':
    case 'cone-sphere-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'cross-lines':
    case 'cross-plane':
    case 'cross-axis-plane':
    case 'cross-planes':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'homothety':
    case 'normal-offset':
    case 'reflect-plane':
    case 'triangle-point':
    case 'bisector-foot':
    case 'common-perpendicular':
    case 'dihedral-arm':
    case 'surface-route-crossing':
      return null;
  }
}

/** The normal of a plane read off the positions of its refs: a screen number for the drag (D-003). */
function planeNormalOf(plane: PointPlaneRef, refs: readonly Vec[]): Vec | null {
  const leg = (from: number, to: number): Vec => sub(refs[to], refs[from]);
  switch (plane.form) {
    case 'equation': {
      const def = readPlaneRef(plane);
      return typeof def !== 'string' && def.form === 'equation' ? vApprox(def.normal) : null;
    }
    case undefined:
      return refs.length >= 3 ? cross(leg(0, 1), leg(0, 2)) : null;
    case 'parallel-line':
      return refs.length === 4 ? cross(leg(0, 1), leg(2, 3)) : null;
    case 'parallel-lines':
      return refs.length === 5 ? cross(leg(1, 2), leg(3, 4)) : null;
    case 'parallel-plane':
      return refs.length >= 4 ? cross(leg(1, 2), leg(1, 3)) : null;
    case 'perpendicular-line':
      return refs.length === 3 ? leg(1, 2) : null;
    case 'tangent-generator':
      return refs.length === 4 ? cross(cross(leg(1, 2), leg(1, 3)), leg(1, 2)) : null;
    // A plane of the coordinate frame has the normal along its axis, whatever points it is written with.
    case 'coordinate-yz':
    case 'axis-perpendicular-x':
      return [1, 0, 0];
    case 'coordinate-zx':
    case 'axis-perpendicular-y':
      return [0, 1, 0];
    case 'coordinate-xy':
    case 'axis-perpendicular-z':
      return [0, 0, 1];
  }
}

export function isDraggable(def: PointDef): boolean {
  switch (def.kind) {
    case 'coords':
    case 'on-circle':
    case 'on-face':
    case 'on-plane':
    case 'ratio':
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return true;
    // A point on an axis moves along it: the position maps back to its coordinate.
    case 'on-line':
      return true;
    case 'origin':
    case 'translate':
    case 'ray-length':
    case 'sss-point':
    case 'tetrahedron-box':
    case 'cross-circle':
    case 'cross-sphere':
    case 'midpoint':
    case 'polyhedron-center':
    case 'polyhedron-sphere-center':
    case 'cone-sphere-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'cross-lines':
    case 'cross-plane':
    case 'cross-axis-plane':
    case 'cross-planes':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'homothety':
    case 'normal-offset':
    case 'reflect-plane':
    case 'triangle-point':
    case 'bisector-foot':
    case 'common-perpendicular':
    case 'dihedral-arm':
    case 'surface-route-crossing':
      return false;
  }
}

/**
 * The point was dragged to target — what its definition becomes.
 * null means "leave as it was": the point was pulled outside the face, the face is
 * degenerate, or the new place coincided with the old one.
 */
export function dragToDef(def: PointDef, target: Vec, options: DragOptions): PointDef | null {
  const { refs, snap } = options;
  const step = options.step ?? coordStep(options.whole);

  if (def.kind === 'coords') {
    const write = (value: number) => (snap ? snappedCoordinate(value, step) : decimalString(value));
    return { kind: 'coords', x: write(target[0]), y: write(target[1]), z: write(target[2]) };
  }

  if (def.kind === 'on-face') {
    if (refs.length !== def.refs.length || refs.length < 3) return null;
    const params = faceParameters(refs, target);
    if (!params) return null;

    const polygon = refs.map((corner) => faceParameters(refs, corner)).filter((p): p is { u: number; v: number } => p !== null);
    if (polygon.length !== refs.length) return null;
    // The point is not let past the edge of a face: it would cease to be a point of that face.
    if (!insideFace(polygon, params.u, params.v)) return null;

    // The grid of quarters partly goes outside triangular and hexagonal faces — there,
    // as with a click, it is more honest to leave the point in place than to throw it past the edge.
    const snappedU = snapTo(params.u, 1 / 4);
    const snappedV = snapTo(params.v, 1 / 4);
    const useSnapped = snap && insideFace(polygon, snappedU, snappedV);
    return {
      ...def,
      u: useSnapped ? quarterString(snappedU) : decimalString(params.u),
      v: useSnapped ? quarterString(snappedV) : decimalString(params.v),
    };
  }

  if (def.kind === 'on-plane') {
    // The two written coordinates follow the press on the grid of a free point; the third follows the plane.
    const [first, second] = COORDINATE_AXES.filter((axis) => axis !== def.solve).map((axis) => target[COORDINATE_AXES.indexOf(axis)]);
    const write = (value: number) => (snap ? snappedCoordinate(value, step) : decimalString(value));
    return { ...def, first: write(first), second: write(second) };
  }

  if (def.kind === 'on-line' && def.axis !== undefined) {
    // The coordinate is the projection of the target on the axis, on the grid of a free point's (halves, or whole units in a lesson).
    const coordinate = target[COORDINATE_AXES.indexOf(def.axis)];
    return { ...def, t: snap ? snappedCoordinate(coordinate, step) : decimalString(coordinate) };
  }

  if (def.kind === 'on-line') {
    if (refs.length !== 2) return null;
    const leg = sub(refs[1], refs[0]);
    const lengthSq = dot(leg, leg);
    if (lengthSq < 1e-18) return null;
    // We do not restrict it to the segment — that is the point of a point on a line — but we
    // do not let it fly off a hundred lengths either: a random jerk of the mouse would otherwise inflate the whole scene.
    const raw = Math.min(5, Math.max(-4, dot(sub(target, refs[0]), leg) / lengthSq));
    return { ...def, t: snap ? quarterString(snapTo(raw, 1 / 4)) : decimalString(raw) };
  }

  if (def.kind === 'ratio') {
    if (refs.length !== 2) return null;
    const leg = sub(refs[1], refs[0]);
    const lengthSq = dot(leg, leg);
    if (lengthSq < 1e-18) return null;
    const raw = dot(sub(target, refs[0]), leg) / lengthSq;
    const t = Math.min(1, Math.max(0, raw));
    if (snap) {
      const { m, n } = ratioParts(niceRatio(t));
      return { ...def, m, n };
    }
    return { ...def, m: decimalString(t), n: decimalString(1 - t) };
  }

  switch (def.kind) {
    case 'origin':
    case 'translate':
    case 'ray-length':
    case 'sss-point':
    case 'tetrahedron-box':
    case 'on-circle':
    case 'cross-circle':
    case 'cross-sphere':
    case 'midpoint':
    case 'polyhedron-center':
    case 'polyhedron-sphere-center':
    case 'cone-sphere-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'on-body':
    case 'cross-lines':
    case 'cross-plane':
    case 'cross-axis-plane':
    case 'cross-planes':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'homothety':
    case 'normal-offset':
    case 'reflect-plane':
    case 'triangle-point':
    case 'bisector-foot':
    case 'common-perpendicular':
    case 'dihedral-arm':
    case 'surface-route-crossing':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return null;
  }
}
