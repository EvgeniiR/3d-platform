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
 * The module deliberately depends on neither three.js nor React — only numbers.
 */

import type { PointDef } from './types';
import {
  decimalString,
  faceParameters,
  insideFace,
  niceRatio,
  quarterString,
  ratioParts,
  type Vec,
} from './onFace';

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
}

/** The grid step for free coordinates: halves read as school-style, quarters are already finer than needed. */
export const COORD_STEP = 1 / 2;

function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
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
    case 'ratio':
    case 'on-line':
      return refs.length === 2 ? { kind: 'line', from: refs[0], to: refs[1] } : null;
    // A surface point raycasts its solid; `bodyTargetToPointDef` uses body geometry
    // instead of point references to construct the replacement definition.
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return { kind: 'space', origin: at };
    case 'cross-circle':
    case 'midpoint':
    case 'polyhedron-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'cross-lines':
    case 'cross-plane':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'reflect-plane':
      return null;
  }
}

export function isDraggable(def: PointDef): boolean {
  switch (def.kind) {
    case 'coords':
    case 'on-circle':
    case 'on-face':
    case 'ratio':
    case 'on-line':
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return true;
    case 'cross-circle':
    case 'midpoint':
    case 'polyhedron-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'cross-lines':
    case 'cross-plane':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'reflect-plane':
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

  if (def.kind === 'coords') {
    const write = (value: number) => (snap ? quarterString(snapTo(value, COORD_STEP)) : decimalString(value));
    return { kind: 'coords', x: write(target[0]), y: write(target[1]), z: write(target[2]) };
  }

  if (def.kind === 'on-face') {
    if (refs.length !== def.refs.length || refs.length < 3) return null;
    const params = faceParameters(refs, target);
    if (!params) return null;

    const polygon = refs
      .map((corner) => faceParameters(refs, corner))
      .filter((p): p is { u: number; v: number } => p !== null);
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
    case 'on-circle':
    case 'cross-circle':
    case 'midpoint':
    case 'polyhedron-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'on-body':
    case 'cross-lines':
    case 'cross-plane':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'reflect-plane':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return null;
  }
}
