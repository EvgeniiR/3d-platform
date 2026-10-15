/**
 * The intersection points a click is drawn to.
 *
 * They are computed ahead of time and in full: the computation is exact and costs a lot,
 * while a click and a highlight need an instant answer. It is redone only when the scene
 * changes, and only in the modes where the figure is clicked on — a drag needs no
 * candidates at all.
 *
 * Both kinds of line take part. A drawn segment is the teacher's own construction; a
 * topology edge comes from the hull's faces and is never in `Scene.segments` (D-030), yet
 * the place where a drawn line crosses an edge is exactly the one a trace construction
 * starts from. So the result is keyed by the canonical line key rather than by a segment
 * id, which an edge does not have.
 *
 * Crossings at a vertex are discarded: two lines with a common end always "meet" there,
 * but that is just the vertex, and snapping to the ends deals with it.
 *
 * A line that is not on the drawing takes no part. A hidden construction stops being a
 * click target altogether (D-055, D-073), and a candidate is a click target: without this,
 * a click on a visible line would snap to its crossing with an invisible one and the ghost
 * label would name a line the class cannot see. Which lines are drawn right now is not
 * decided here — `hiddenObjects` answers it once, including the rule that an object the
 * statement or a task field names stays on the drawing whatever its flag says.
 */

import { crossLines, crossPlane } from '../geometry/cross';
import { planeFromPoints, type Plane } from '../geometry/section';
import { type V3, vApprox, vDot, vEq, vSub } from '../math/vec3';
import { radToNumber } from '../math/rad';
import { faceBoundaryEdges, type FigureFace } from './figure';
import type { SegmentCrossing } from './onSegment';
import { canonicalEdgeKey } from './sceneObjects';
import type { PointDef, ResolvedScene, Scene } from './types';

/** How far a point still counts as "on the line of this segment": as far as a drag allows. */
const SPAN = { min: -3, max: 4 };

/**
 * The shortlist's tolerances. They are deliberately generous: the numeric pass may only
 * throw out pairs the exact solve would throw out anyway, and the exact computation keeps
 * the final word on everything that survives.
 *
 * `NEAR_PARALLEL` compares sin²θ between the two directions. Below it the numeric shares
 * are meaningless, so the pair is let through — and `crossLines` rejects a parallel pair
 * before it divides anything, so nothing is lost. Above it the numeric solution follows
 * the exact one to within a fraction of `SHARE_SLACK` and `GAP`, both of which are six
 * orders of magnitude wider than the rounding of the doubles involved.
 */
const NEAR_PARALLEL = 1e-6;
const SHARE_SLACK = 1e-6;
/** How far apart the two nearest points may be, as a share of the longer line's length. */
const GAP = 1e-6;

/** A line offered to the collector: a drawn segment or an edge of the hull. */
interface Placed {
  /** `canonicalEdgeKey(a, b)`: the one name both kinds of line answer to. */
  key: string;
  a: string;
  b: string;
  from: V3;
  to: V3;
  /** `to - from`, kept because every pair would otherwise subtract it again exactly. */
  direction: V3;
  /** The same line in doubles. The shortlist runs on these and never on the exact numbers. */
  origin: Num;
  leg: Num;
  /**
   * The squared length, taken from the exact dot product rather than from the doubles.
   *
   * It is the denominator the span cutoff divides by, and a school figure lands on that
   * cutoff exactly: an edge of a hexagonal prism meets a face plane at a share of exactly
   * four. Squaring the rounded coordinates instead moves such a share to 4,000000000000001
   * and loses the candidate, so the number that decides the span is computed the one way.
   */
  legSq: number;
}

type Num = [number, number, number];

function numSub(a: Num, b: Num): Num {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function numDot(a: Num, b: Num): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Share along the segment, approximately — only to cut off crossings that are too far. */
function shareAlong(segment: Placed, at: V3): number {
  if (segment.legSq < 1e-12) return Number.NaN;
  return radToNumber(vDot(vSub(at, segment.from), segment.direction)) / segment.legSq;
}

function withinSpan(segment: Placed, at: V3): boolean {
  const t = shareAlong(segment, at);
  return Number.isFinite(t) && t >= SPAN.min && t <= SPAN.max;
}

function withinSlackSpan(t: number): boolean {
  return t >= SPAN.min - SHARE_SLACK && t <= SPAN.max + SHARE_SLACK;
}

function isEndpoint(segment: Placed, at: V3): boolean {
  return vEq(at, segment.from) || vEq(at, segment.to);
}

/**
 * Could these two lines have a crossing worth the exact solve?
 *
 * The same system `crossLines` solves, in doubles: the nearest points on the two lines and
 * their shares along them. A pair is rejected only when that answer is far outside the
 * span or the two nearest points are far apart — never when it is merely close to the
 * boundary. What survives is decided exactly, as before.
 */
function mayCross(first: Placed, second: Placed): boolean {
  const w = numSub(first.origin, second.origin);
  const a = first.legSq;
  const b = numDot(first.leg, second.leg);
  const c = second.legSq;
  const d = numDot(first.leg, w);
  const e = numDot(second.leg, w);
  const denominator = a * c - b * b;
  if (!(Math.abs(denominator) > NEAR_PARALLEL * a * c)) return true;

  const t = (b * e - c * d) / denominator;
  const s = (a * e - b * d) / denominator;
  if (!withinSlackSpan(t) || !withinSlackSpan(s)) return false;

  let gapSq = 0;
  for (let axis = 0; axis < 3; axis += 1) {
    const gap = first.origin[axis] + t * first.leg[axis] - (second.origin[axis] + s * second.leg[axis]);
    gapSq += gap * gap;
  }
  return gapSq <= GAP * GAP * Math.max(a, c);
}

/** A face plane kept exactly for the solve and numerically for the shortlist. */
interface FacePlane {
  ids: string[];
  /** The same ids as a set: every line asks whether one of its ends is a corner of this face. */
  corners: Set<string>;
  plane: Plane;
  point: Num;
  normal: Num;
  normalSq: number;
}

/** The same question for a line and a face plane: where the line meets it, in doubles. */
function mayCrossPlane(line: Placed, face: FacePlane): boolean {
  const denominator = numDot(face.normal, line.leg);
  if (!(denominator * denominator > NEAR_PARALLEL * face.normalSq * line.legSq)) return true;
  return withinSlackSpan(numDot(face.normal, numSub(face.point, line.origin)) / denominator);
}

/**
 * The candidates on every line of the drawing: what it crosses and where.
 * The key is `canonicalEdgeKey` of the line's two ends.
 */
export function collectCrossings(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  /** Ids of the drawn segments that are off the drawing — `hiddenObjects(...).segments`. */
  hiddenSegments: ReadonlySet<string>,
): Map<string, SegmentCrossing[]> {
  const result = new Map<string, SegmentCrossing[]>();
  const positionOf = (id: string) => resolved.byId.get(id)?.position ?? null;

  const placed: Placed[] = [];
  const place = (a: string, b: string): void => {
    const from = positionOf(a);
    const to = positionOf(b);
    if (!from || !to || vEq(from, to)) return;
    const origin = vApprox(from);
    const leg = numSub(vApprox(to), origin);
    const direction = vSub(to, from);
    placed.push({
      key: canonicalEdgeKey(a, b),
      a,
      b,
      from,
      to,
      direction,
      origin,
      leg,
      legSq: radToNumber(vDot(direction, direction)),
    });
  };
  for (const segment of scene.segments) {
    if (!hiddenSegments.has(segment.id)) place(segment.a, segment.b);
  }
  // A drawn segment can never lie along an edge — `withSegment` refuses one — so a line
  // key names exactly one of the two kinds and the two lists cannot collide.
  for (const [a, b] of faceBoundaryEdges(faces)) place(a, b);

  const add = (segment: Placed, at: V3, def: PointDef) => {
    const list = result.get(segment.key) ?? [];
    list.push({ at: vApprox(at), def });
    result.set(segment.key, list);
  };

  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const first = placed[i];
      const second = placed[j];
      // A shared end is the only place two lines with a common point can meet, and that
      // place is a vertex rather than a find. Recognising it by id costs nothing.
      if (first.a === second.a || first.a === second.b || first.b === second.a || first.b === second.b) continue;
      if (!mayCross(first, second)) continue;
      const outcome = crossLines(first.from, first.direction, second.from, second.direction);
      if (!outcome.ok) continue;
      // A common end is a vertex, not a find: snapping to the segment's ends gives it.
      if (isEndpoint(first, outcome.at) || isEndpoint(second, outcome.at)) continue;
      if (!withinSpan(first, outcome.at) || !withinSpan(second, outcome.at)) continue;

      const def: PointDef = {
        kind: 'cross-lines',
        a: first.a,
        b: first.b,
        c: second.a,
        d: second.b,
      };
      add(first, outcome.at, def);
      add(second, outcome.at, def);
    }
  }

  // The plane of a face is the same for every line, so it is built once rather than once
  // per pair: the exact cross product behind it is the most expensive thing here.
  const planes: FacePlane[] = [];
  for (const face of faces) {
    if (face.ids.length < 3) continue;
    const plane = planeFromPoints(face.positions[0], face.positions[1], face.positions[2]);
    if (!plane) continue;
    const normal = vApprox(plane.normal);
    planes.push({
      ids: face.ids,
      corners: new Set(face.ids),
      plane,
      point: vApprox(plane.point),
      normal,
      normalSq: numDot(normal, normal),
    });
  }

  for (const segment of placed) {
    for (const face of planes) {
      // An end of the line standing in the face's own corner puts the crossing exactly at
      // that end, and an end is a vertex rather than a find. Exact, and free.
      if (face.corners.has(segment.a) || face.corners.has(segment.b)) continue;
      if (!mayCrossPlane(segment, face)) continue;
      const outcome = crossPlane(segment.from, segment.direction, face.plane);
      if (!outcome.ok) continue;
      if (isEndpoint(segment, outcome.at)) continue;
      if (!withinSpan(segment, outcome.at)) continue;

      add(segment, outcome.at, {
        kind: 'cross-plane',
        a: segment.a,
        b: segment.b,
        refs: [...face.ids],
      });
    }
  }

  return result;
}
