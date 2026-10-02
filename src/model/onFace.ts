/**
 * Translating a click on a face into an exact point definition.
 *
 * The mouse ray gives approximate coordinates, while the scene stores only exact values,
 * so a hit is not recorded as is: it is turned either into an already familiar point
 * (a vertex, the midpoint of an edge, the centre of a face) or into a point on the face with
 * parameters u and v that are multiples of a quarter.
 *
 * The module deliberately depends on neither three.js nor React — only numbers.
 */

import type { PointDef } from './types';

export type Vec = readonly [number, number, number];

/** What comes from the scene: a face (its vertices in order around) and the point where the ray hit. */
export interface FaceHit {
  ids: string[];
  /** The coordinates of the face's vertices — in the same order and number as `ids`. */
  corners: Vec[];
  /** Where the ray hit. */
  at: Vec;
}

/** The result: either an already existing vertex of the face, or a description of a new point. */
export type FaceSpot = { kind: 'existing'; id: string } | { kind: 'new'; def: PointDef };

/**
 * The same plus the place where the point will land. The coordinates are approximate — they
 * are needed only for the highlight under the cursor; the definition goes into the scene, and it stays exact.
 */
export interface FacePlacement {
  spot: FaceSpot;
  at: Vec;
}

export interface FaceSnapOptions {
  /** Whether to snap to the face's nodes and the grid of quarters. */
  snap: boolean;
}

/** How close to a node one has to click, in fractions of the face's mean edge. */
const NODE_TOLERANCE = 0.12;

/**
 * How close to an edge one has to click to get a point on the edge rather than on the face.
 * Smaller than the node one: along an edge the band stretches over its whole length, and one
 * that was too wide would eat a noticeable piece of the face.
 */
const EDGE_TOLERANCE = 0.1;

/** The fractions of a segment to which a point dividing it in a ratio is attracted. */
const NICE_RATIOS = [0, 1 / 5, 1 / 4, 1 / 3, 2 / 5, 1 / 2, 3 / 5, 2 / 3, 3 / 4, 4 / 5, 1];

/** The number of decimal places when snapping is off. */
const FREE_DIGITS = 4;

function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function dist(a: Vec, b: Vec): number {
  return Math.sqrt(dot(sub(a, b), sub(a, b)));
}

function mid(a: Vec, b: Vec): Vec {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

function centroid(points: readonly Vec[]): Vec {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = points.length;
  return [x / n, y / n, z / n];
}

function faceCenterDefinition(corners: readonly Vec[]): Extract<PointDef, { kind: 'face-center' }>['definition'] | null {
  if (corners.length === 3) return 'triangle-medians';
  const centre = centroid(corners);
  const scale = Math.max(1, averageEdge(corners));
  const close = (a: Vec, b: Vec) => dist(a, b) <= scale * 1e-8;
  if (corners.length === 4 && close(mid(corners[0], corners[2]), mid(corners[1], corners[3]))) {
    return 'parallelogram-diagonals';
  }
  if (corners.length >= 5) {
    const side = dist(corners[0], corners[1]);
    const radius = dist(corners[0], centre);
    const regular = corners.every((corner, index) =>
      Math.abs(dist(corner, corners[(index + 1) % corners.length]) - side) <= scale * 1e-8 &&
      Math.abs(dist(corner, centre) - radius) <= scale * 1e-8,
    );
    if (regular) return 'regular-polygon-symmetry';
  }
  return null;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y > 0) [x, y] = [y, x % y];
  return x || 1;
}

/** The nearest nice fraction of a segment: 1/4, 1/3, 2/5 and the like. */
export function niceRatio(t: number): number {
  let best = NICE_RATIOS[0];
  for (const candidate of NICE_RATIOS) {
    if (Math.abs(candidate - t) < Math.abs(best - t)) best = candidate;
  }
  return best;
}

/**
 * The ratio m : n from the fraction t, counted from the first end: 1/4 → 1 : 3.
 * Sixty parts are divisible by 3, by 4 and by 5 — all the nice fractions land on them exactly.
 */
export function ratioParts(t: number): { m: string; n: string } {
  const parts = Math.round(t * 60);
  if (parts % 60 === 0) return t < 0.5 ? { m: '0', n: '1' } : { m: '1', n: '0' };
  const rest = 60 - parts;
  const divisor = gcd(parts, rest);
  return { m: String(parts / divisor), n: String(rest / divisor) };
}

/** The fraction along a segment and the distance to it — they decide whether the click hit the edge. */
function alongEdge(from: Vec, to: Vec, at: Vec): { t: number; distance: number } | null {
  const leg = sub(to, from);
  const lengthSq = dot(leg, leg);
  if (lengthSq < 1e-18) return null;
  const t = Math.min(1, Math.max(0, dot(sub(at, from), leg) / lengthSq));
  const nearest: Vec = [from[0] + t * leg[0], from[1] + t * leg[1], from[2] + t * leg[2]];
  return { t, distance: dist(at, nearest) };
}

/** A multiple of a quarter as a fraction: 0, 1/2, -3/4, 5/4. */
export function quarterString(value: number): string {
  const quarters = Math.round(value * 4);
  if (quarters === 0) return '0';
  const divisor = gcd(quarters, 4);
  const numerator = quarters / divisor;
  const denominator = 4 / divisor;
  return denominator === 1 ? String(numerator) : `${numerator}/${denominator}`;
}

/** An approximate value with a limited number of digits — for the mode without snapping. */
export function decimalString(value: number): string {
  const factor = 10 ** FREE_DIGITS;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Decomposing a point of a face over the basis of two edges leaving the first vertex.
 * The exact computation in resolveScene takes the same basis, otherwise the click and the result would diverge.
 * For a quadrilateral face the grid of quarters comes out as an ordinary cell, not a skewed one.
 */
export function faceParameters(corners: readonly Vec[], at: Vec): { u: number; v: number } | null {
  if (corners.length < 3) return null;
  const legA = sub(corners[1], corners[0]);
  const legB = sub(corners[corners.length - 1], corners[0]);
  const target = sub(at, corners[0]);

  const aa = dot(legA, legA);
  const ab = dot(legA, legB);
  const bb = dot(legB, legB);
  const det = aa * bb - ab * ab;
  if (!(Math.abs(det) > 1e-12 * Math.max(1, aa * bb))) return null;

  const ta = dot(target, legA);
  const tb = dot(target, legB);
  return { u: (ta * bb - tb * ab) / det, v: (aa * tb - ta * ab) / det };
}

/** Whether a point lies inside a convex face (the boundary counts as inside). */
export function insideFace(polygon: readonly { u: number; v: number }[], u: number, v: number): boolean {
  if (polygon.length < 3) return false;
  let scale = 0;
  for (const p of polygon) scale = Math.max(scale, Math.abs(p.u), Math.abs(p.v));
  const eps = 1e-9 * Math.max(1, scale) ** 2;

  let positive = 0;
  let negative = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const cross = (b.u - a.u) * (v - a.v) - (b.v - a.v) * (u - a.u);
    if (cross > eps) positive += 1;
    else if (cross < -eps) negative += 1;
  }
  // A convex polygon: the point is inside if all the turns go the same way.
  return positive === 0 || negative === 0;
}

/**
 * Where to put a point on a face when it is placed by a button rather than by a click.
 *
 * The fractions are counted along the two edges leaving one corner, so the pair (1/2; 1/2)
 * is a "midpoint" only for a parallelogram: for a triangle it lies on the opposite side,
 * and for an arbitrary quadrilateral it means nothing.
 *
 * (1/4; 1/4) is tried first — a node of the same grid of quarters that a click on the face
 * snaps to, and certainly not the centre. The centre of a face is a separate construction
 * with its own definition (D-013), and the «точка на грани» (point on a face) button must
 * not put a point in the same place, passing one off as the other. The remaining fractions
 * are for a face into which the first pair did not fall.
 */
export function faceSpotParameters(corners: readonly Vec[]): { u: string; v: string } | null {
  const parameters = corners.map((corner) => faceParameters(corners, corner));
  if (parameters.some((at) => at === null)) return null;
  const polygon = parameters as { u: number; v: number }[];
  for (const [text, value] of [['1/4', 0.25], ['1/3', 1 / 3], ['1/2', 0.5]] as const) {
    if (insideFace(polygon, value, value)) return { u: text, v: text };
  }
  return null;
}

/** The mean edge length of a face — the scale from which the snapping tolerance is computed. */
function averageEdge(corners: readonly Vec[]): number {
  let total = 0;
  for (let i = 0; i < corners.length; i += 1) total += dist(corners[i], corners[(i + 1) % corners.length]);
  return total / corners.length;
}

/**
 * The nearest characteristic node of a face: a vertex, the midpoint of an edge, or the centre.
 * It returns a ready point definition, not coordinates — so that in the solution the
 * familiar "midpoint of AB" or "centre of ABCD" appears instead of fractions in a basis.
 */
function snapToNode(hit: FaceHit, tolerance: number): FacePlacement | null {
  const { ids, corners, at } = hit;
  const candidates: { distance: number; placement: FacePlacement }[] = [];
  const consider = (node: Vec, spot: FaceSpot) =>
    candidates.push({ distance: dist(at, node), placement: { spot, at: node } });

  for (let i = 0; i < corners.length; i += 1) {
    const j = (i + 1) % corners.length;
    consider(corners[i], { kind: 'existing', id: ids[i] });
    consider(mid(corners[i], corners[j]), { kind: 'new', def: { kind: 'midpoint', a: ids[i], b: ids[j] } });
  }
  const centerDefinition = faceCenterDefinition(corners);
  if (centerDefinition) {
    consider(centroid(corners), {
      kind: 'new',
      def: { kind: 'face-center', refs: [...ids], definition: centerDefinition },
    });
  }

  const best = candidates
    .filter((candidate) => candidate.distance <= tolerance)
    .sort((a, b) => a.distance - b.distance)[0];
  return best ? best.placement : null;
}

/**
 * A click near an edge of a face → a point on the edge.
 *
 * In problem statements points almost always lie on edges: "M divides edge AB in the ratio
 * 1 : 3". Previously such a point was recorded through a face — "on face ABB1A1, u = 1/4,
 * v = 0" — and which of the two faces it went through was decided by chance. A point on an
 * edge depends only on its two ends, so it is described unambiguously and survives the
 * face ceasing to be planar.
 */
function snapToEdge(hit: FaceHit, tolerance: number): FacePlacement | null {
  const { ids, corners, at } = hit;

  let best: { index: number; t: number; distance: number } | null = null;
  for (let i = 0; i < corners.length; i += 1) {
    const along = alongEdge(corners[i], corners[(i + 1) % corners.length], at);
    if (!along || along.distance > tolerance) continue;
    if (!best || along.distance < best.distance) best = { index: i, t: along.t, distance: along.distance };
  }
  if (!best) return null;

  const i = best.index;
  const j = (i + 1) % corners.length;
  const t = niceRatio(best.t);
  const from = corners[i];
  const to = corners[j];
  const place: Vec = [0, 1, 2].map((axis) => from[axis] + t * (to[axis] - from[axis])) as unknown as Vec;

  // The ends and the midpoint of an edge are called by their own names: "A" and "midpoint
  // of AB" are clearer than "0 : 1" and "1 : 1". Usually snapping to nodes catches them, but
  // rounding of the fraction can bring us here too.
  if (t === 0) return { spot: { kind: 'existing', id: ids[i] }, at: from };
  if (t === 1) return { spot: { kind: 'existing', id: ids[j] }, at: to };
  if (t === 0.5) return { spot: { kind: 'new', def: { kind: 'midpoint', a: ids[i], b: ids[j] } }, at: place };

  const { m, n } = ratioParts(t);
  return { spot: { kind: 'new', def: { kind: 'ratio', a: ids[i], b: ids[j], m, n } }, at: place };
}

/**
 * The main function: a click on a face → a point.
 * null means the face is unfit (fewer than three vertices, or degenerate).
 */
export function faceClickToSpot(hit: FaceHit, options: FaceSnapOptions): FaceSpot | null {
  return faceClickToPlacement(hit, options)?.spot ?? null;
}

/**
 * The same, but with the place where the point will land: one function answers both for the
 * highlight under the cursor and for what happens on a click — otherwise they would diverge.
 */
export function faceClickToPlacement(hit: FaceHit, options: FaceSnapOptions): FacePlacement | null {
  const { ids, corners, at } = hit;
  if (ids.length < 3 || corners.length !== ids.length) return null;

  const params = faceParameters(corners, at);
  if (!params) return null;

  // The snaps go as a cascade, not as a general contest of "who is closer": the distance to
  // a segment is never greater than the distance to its end, so in a general count an edge would always beat a vertex.
  if (options.snap) {
    const scale = averageEdge(corners);
    const node = snapToNode(hit, NODE_TOLERANCE * scale);
    if (node) return node;
    const edge = snapToEdge(hit, EDGE_TOLERANCE * scale);
    if (edge) return edge;
  }

  let { u, v } = params;
  let snapped = false;
  if (options.snap) {
    const snappedU = Math.round(u * 4) / 4;
    const snappedV = Math.round(v * 4) / 4;
    // The grid of quarters partly goes outside triangular and hexagonal faces —
    // then it is more honest to leave the point where it was clicked.
    const polygon = corners
      .map((corner) => faceParameters(corners, corner))
      .filter((p): p is { u: number; v: number } => p !== null);
    if (polygon.length === corners.length && insideFace(polygon, snappedU, snappedV)) {
      u = snappedU;
      v = snappedV;
      snapped = true;
    }
  }

  const origin = corners[0];
  const legA = sub(corners[1], origin);
  const legB = sub(corners[corners.length - 1], origin);
  return {
    spot: {
      kind: 'new',
      def: {
        kind: 'on-face',
        refs: [...ids],
        u: snapped ? quarterString(u) : decimalString(u),
        v: snapped ? quarterString(v) : decimalString(v),
      },
    },
    at: [0, 1, 2].map((axis) => origin[axis] + u * legA[axis] + v * legB[axis]) as unknown as Vec,
  };
}
