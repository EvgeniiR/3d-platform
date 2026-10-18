/**
 * Pure snap resolution for sketch placement. `sketchPlacement.ts` supplies model-space
 * pointers, visible line spans and viewport-derived tolerances; preview and commit both
 * resolve their own event position through that entry point.
 *
 * Priority: reuse an existing point, then choose a circle feature (intersection, centre,
 * outline), then try a direction from the line's start, optionally composed with one
 * straight-line constraint. Without a direction lock, use two crossing constraints or the
 * pointer's foot on one. With no candidate, use the grid or the raw pointer. A resolved
 * position coinciding with an existing point reuses that point instead of creating a twin.
 *
 * Drawn lines and horizontal/vertical alignments share one constraint model. Two independent
 * constraints determine a position, so at most two guides apply: two constraints or a
 * direction and one constraint. `constraintBetter` ranks by perpendicular offset, source
 * distance, then stable candidate order. Near-parallel crossings are rejected rather than
 * producing distant intersections; the numerical bound is beside `MIN_COMPOSE_ANGLE_DEG`.
 *
 * Tolerance is measured against the raw pointer so a lock cannot manufacture eligibility
 * for another. Reach limits an alignment's source distance so a distant point cannot
 * silently claim a row or column. Drawn-line constraints cover only the visible stroke,
 * with authored endpoints kept separately for extension directions. `anchor` controls directions and alignments;
 * landing on existing points, drawn lines and circle features remains available without it.
 *
 * The grid and a lock compose only along a remaining straight degree of freedom: slide
 * along a direction ray or a lone constraint to a grid crossing, preserving the lock.
 * Fully determined intersections and circle features stay fixed. `slideOntoGrid` keeps the
 * travel bound and the callers enforce the visible span and forward-ray restrictions.
 */

import { COORD_STEP, snapTo } from '../../model/drag';
import type { SketchCircle } from '../../model/types';
import { ellipseClosestPoint, ellipseEllipseIntersections, lineEllipseIntersections } from './sketchGeometry';

export type Pt2 = readonly [number, number];

interface SketchSnapPoint {
  id: string;
  at: Pt2;
}

export interface SketchLineRef {
  id: string;
  /** Finite endpoints of the stroke currently visible on the SVG canvas. */
  a: Pt2;
  b: Pt2;
  /**
   * Model-authored endpoints. Rays and infinite lines extend their visible stroke past
   * these points, but only these two points make a new line an extension of the authored
   * construction. A point merely lying on the rendered continuation is not an endpoint.
   * Segment/vector callers may omit them because their visible and authored ends match.
   */
  authoredA?: Pt2;
  authoredB?: Pt2;
}

export type SketchCircleRef = Pick<SketchCircle, 'id' | 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'>;

/** Geometry that depends only on the sketch, never on the live pointer position. */
export interface PreparedSketchSnap {
  /** Every visible line–ellipse and ellipse–ellipse intersection, computed once per sketch. */
  intersections: readonly Pt2[];
}

type SketchSnapKind =
  'point' | 'circle-center' | 'on-circle' | 'intersection' | 'extension' | 'parallel' | 'angle' | 'align' | 'on-line' | 'grid' | 'none';

interface SketchSnapGuide {
  /** The direction ray to draw, already extended to read as a rail, in sketch coordinates. */
  from: Pt2;
  to: Pt2;
  /** The existing line this direction came from (`'extension'`/`'parallel'`, including when composed with an alignment) — `SketchPanel` highlights it alongside the guide. */
  sourceLineId?: string;
  /** The existing point this alignment is level with (`kind: 'align'`, or a direction kind composed with one) — `SketchPanel` highlights it alongside the guide. */
  sourcePointId?: string;
}

export interface SketchSnapResult {
  point: Pt2;
  /**
   * A direction kind (`'extension'`/`'parallel'`/`'angle'`) stays the reported kind even
   * when composed with an alignment guide — the direction is still what picked the ray, the
   * alignment only supplied the point along it; `guides.length` is what tells the two apart
   * from a lone direction lock (see below).
   */
  kind: SketchSnapKind;
  /**
   * Zero, one or two guides. Two means two constraints applied — either two alignment axes
   * (`kind: 'align'`, a horizontal and a vertical candidate both matched, the resolved point
   * their intersection) or one direction plus one alignment axis (a direction kind, composed
   * with whichever row/column candidate the direction ray actually crosses — this module's
   * own doc comment above covers why two is the ceiling either way, and why a *sourceLineId*
   * guide and a *sourcePointId* guide can now appear together in the same result).
   */
  guides?: readonly SketchSnapGuide[];
  /** Set only for `kind: 'point'` — the existing point the pointer landed on. */
  pointId?: string;
}

export interface SketchSnapOptions {
  /**
   * “Snap to directions” — clean angles from a line's own start, and matching or
   * extending an already-drawn line's direction. On by default (the product ask: a
   * schematic is made almost entirely of right angles, parallels and level base lines,
   * and today's page draws none of them reliably by hand).
   */
  anchor: boolean;
  /**
   * “Snap to grid” — the half-unit coordinate grid every sketch point already lands
   * on today. Kept as its own switch, independent of `anchor`: unlike the exact scene,
   * a sketch coordinate is a plain number with no algebra to protect from an odd
   * fraction, so forcing the grid serves only a look, not a mathematical guarantee, and a
   * teacher who wants a genuinely freehand mark should be able to turn just this off
   * without losing the angle and parallel help.
   *
   * Independent of `anchor`, but not blind to it: with both on, the grid rounds whatever
   * freedom the anchor lock leaves over rather than standing aside — «The grid and a lock»
   * in this module's own doc comment.
   */
  grid: boolean;
  /**
   * How far from the pointer an alignment's source point may sit and still offer its row
   * or column, in sketch units. Unlimited when omitted — this module knows nothing about
   * the viewport, so the ceiling belongs to the caller that does (`alignReachFor`, which
   * `SketchPanel` feeds from the frame currently on screen). See «Reach» in this module's
   * own doc comment for why an alignment needs one and a drawn line does not.
   */
  alignReach?: number;
  /**
   * The grid step to round to, in sketch units — the spacing of the grid the teacher can
   * actually see, which `ui/sketchGrid.ts` chooses from the current zoom. Defaults to
   * `COORD_STEP`, the step a scene-point drag uses and the one this page shows at the
   * scale it opens at. It is a parameter rather than a constant because a promise of
   * "on the grid" is only worth anything if the point lands on a line the teacher can
   * point at: see `gridStepFor`'s own doc comment.
   */
  gridStep?: number;
}

export interface SketchSnapInput {
  /** Raw pointer position, already converted into sketch coordinates. */
  raw: Pt2;
  /** The line's already-placed end, when resolving the free end of a line in progress; `null` for a standalone point. */
  start: Pt2 | null;
  /** Existing sketch points — candidates for "land exactly here instead of a twin nearby." */
  points: readonly SketchSnapPoint[];
  /** Existing sketch lines — candidates for a matching or continued direction. */
  lines: readonly SketchLineRef[];
  /** Circle/ellipse centres, outlines and their intersections with segments and each other. */
  circles?: readonly SketchCircleRef[];
  /**
   * Pointer-independent intersections prepared by `prepareSketchSnap`. `SketchPanel`
   * memoizes this value from the current sketch, so pointermove remains O(C + L) instead
   * of repeating every line×ellipse and ellipse×ellipse solve on every frame.
   * Optional only for small standalone callers and backwards-compatible tests.
   */
  prepared?: PreparedSketchSnap;
  /** How close, in sketch-coordinate units, counts as "the pointer is over this point." */
  pointRadius: number;
  options: SketchSnapOptions;
}

function pushUnique(points: Pt2[], candidate: Pt2): void {
  if (points.some((point) => samePoint(point, candidate))) return;
  points.push(candidate);
}

/**
 * Prepare every pointer-independent intersection candidate for one immutable sketch.
 * Visible line spans are intentional here: snapping/picking follows rendered geometry,
 * while `authoredA`/`authoredB` remain reserved for endpoint semantics.
 */
export function prepareSketchSnap(lines: readonly SketchLineRef[], circles: readonly SketchCircleRef[]): PreparedSketchSnap {
  const intersections: Pt2[] = [];
  for (const circle of circles) {
    for (const line of lines) {
      for (const point of lineEllipseIntersections(line.a, line.b, circle)) pushUnique(intersections, point);
    }
  }
  for (let one = 0; one < circles.length; one += 1) {
    for (let two = one + 1; two < circles.length; two += 1) {
      for (const point of ellipseEllipseIntersections(circles[one], circles[two])) pushUnique(intersections, point);
    }
  }
  return { intersections };
}

/**
 * Stable geometry-only identity for the expensive intersection preparation. JSON tuples
 * deliberately keep authored ids unambiguous (an id may contain any punctuation) while
 * excluding captions, styles, names and label placement that cannot move an intersection.
 */
export function sketchSnapGeometryKey(lines: readonly SketchLineRef[], circles: readonly SketchCircleRef[]): string {
  return JSON.stringify([
    lines.map((line) => [line.id, line.a[0], line.a[1], line.b[0], line.b[1]]),
    circles.map((circle) => [circle.id, circle.cx, circle.cy, circle.rx, circle.ry, circle.rotation ?? 0]),
  ]);
}

export interface SketchSnapPreparationCache {
  get: (key: string, lines: readonly SketchLineRef[], circles: readonly SketchCircleRef[]) => PreparedSketchSnap;
}

/** One-entry cache: immutable document edits are sequential, so the current geometry wins. */
export function createSketchSnapPreparationCache(compute: typeof prepareSketchSnap = prepareSketchSnap): SketchSnapPreparationCache {
  let previousKey: string | null = null;
  let previous: PreparedSketchSnap | null = null;
  return {
    get(key, lines, circles) {
      if (previous && key === previousKey) return previous;
      previousKey = key;
      previous = compute(lines, circles);
      return previous;
    },
  };
}

/** Multiples of this many degrees make up the clean-angle ladder: horizontal, vertical, both diagonals. */
export const ANGLE_STEP_DEG = 45;

/**
 * How far off a clean angle the pointer may be and still be pulled onto it, in degrees.
 *
 * Wide enough that a hand aiming for "straight up" on a touch screen — where a few
 * pixels of jitter near the start point already reads as several degrees — reliably
 * locks in; narrow enough that roughly two thirds of the space between adjacent ladder
 * directions (45° apart) stays free for a genuinely oblique line the teacher meant to
 * draw at its own angle, matching e.g. a preset's own foreshortened axis.
 */
export const ANGLE_TOLERANCE_DEG = 6;

/**
 * How far, in degrees, a locked direction and an alignment axis's own guide line (0° for a
 * row/horizontal lock, 90° for a column/vertical lock) must diverge before the two are
 * allowed to compose into their intersection.
 *
 * Composing solves `start + t·(cos θ, sin θ) = alignment line`, and the divisor is exactly
 * the sine of this divergence — the same quantity a fixed pixel angle threshold controls
 * directly, unlike a raw distance cutoff, which would need rescaling per drawing. At the
 * chosen 10°, `sin(10°) ≈ 0.174`, so the resolved point never lands more than ~1/0.174 ≈
 * 5.8× farther from `start`, along the ray, than the plain gap between `start` and the
 * alignment's own row or column — close enough to the drawing that the composed lock still
 * reads as "this point, made exact," never a jump to a distant coordinate the teacher never
 * aimed near. It is comfortably above `ANGLE_TOLERANCE_DEG` (a different question — how far
 * a *pointer* angle may drift from a candidate direction, not how steeply two already-locked
 * lines may cross) and comfortably below the 45° spacing between ladder rungs, so it never
 * second-guesses a direction that is genuinely oblique to both alignment axes — only the
 * case where the direction and the alignment line are themselves nearly the same line.
 */
export const MIN_COMPOSE_ANGLE_DEG = 10;
const MIN_COMPOSE_COMPONENT = Math.sin((MIN_COMPOSE_ANGLE_DEG * Math.PI) / 180);

/**
 * The share of the visible page an alignment may reach across for its source point.
 *
 * A point at four fifths of the shorter visible side is still on the page with the pointer
 * — the teacher can see both ends of the rail the lock draws and read straight off the
 * screen why the placement moved. Nothing beyond that is a promise this page can explain,
 * and the case that made the limit necessary is exactly the one past it: a mark far off in
 * the drawing, or scrolled out of sight, whose row or column silently caught a placement
 * aimed nowhere near it. Measured against the *shorter* side so the reach means the same
 * thing in every direction — a rule stated as one distance, like `pointRadius` above it —
 * and against the frame actually visible rather than the drawing's own extent, because the
 * question it answers is «can the teacher see it», not «is it in the document».
 */
export const ALIGN_REACH_SHARE = 0.8;

/** The visible sketch rectangle, in sketch units — `ui/sketchGrid.ts`'s `visibleGridFrame`. */
export interface SketchViewExtent {
  w: number;
  h: number;
}

/**
 * `SketchSnapOptions.alignReach` for the page currently on screen: `ALIGN_REACH_SHARE` of
 * its shorter side. Unlimited (`Infinity`) before the frame has been measured at all —
 * with no page to measure against, an arbitrary ceiling would be a worse guess than the
 * behaviour every other caller gets by omitting the option.
 */
export function alignReachFor(view: SketchViewExtent | null): number {
  if (!view) return Number.POSITIVE_INFINITY;
  const shorter = Math.min(Math.abs(view.w), Math.abs(view.h));
  return Number.isFinite(shorter) && shorter > 0 ? shorter * ALIGN_REACH_SHARE : Number.POSITIVE_INFINITY;
}

/**
 * How far a guide ray reaches past its meaningful endpoints, so it reads as a direction or
 * an alignment rather than just the segment drawn so far. For a direction-from-start guide
 * that means past the resolved point; for an alignment guide, past *both* the source point
 * and the resolved point, since neither end is "the start" the way a line's own start is.
 */
const GUIDE_OVERSHOOT = 1.2;

/** How far a direction-from-start guide reaches back past the start point, so it reads as a line the segment sits on, not a ray that begins at the point. */
const GUIDE_BACK = 0.4;

/** A guide is at least this long even the instant a lock engages, so the rail is visible before the pointer has travelled far. */
const GUIDE_MIN_LENGTH = 2.5;

function angleOf(dx: number, dy: number): number {
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return deg < 0 ? deg + 360 : deg;
}

/** Smallest rotation between two directions, both mod 360 — in [0, 180]. */
function angleDelta(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function distance(a: Pt2, b: Pt2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function samePoint(a: Pt2, b: Pt2): boolean {
  return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
}

type DirectionKind = 'extension' | 'parallel' | 'angle';

interface DirectionCandidate {
  angleDeg: number;
  kind: DirectionKind;
  sourceLineId?: string;
}

/** Lower wins a tie in angular distance: extending or paralleling a real line beats an arbitrary clean angle. */
const KIND_PRIORITY: Record<DirectionKind, number> = { extension: 0, parallel: 1, angle: 2 };

/**
 * Which coordinate of the *source point* an alignment matches. 0 locks `x` (a vertical,
 * column alignment — the candidate offers "level in x"); 1 locks `y` (a horizontal, row
 * alignment). It indexes straight into a `Pt2`, and doubles as the index of the coordinate
 * `alignConstraint` reads off both `raw` and the candidate point to measure the offset.
 */
type AlignAxis = 0 | 1;

/** Where a constraint came from — what `SketchPanel` highlights to explain the lock. */
type ConstraintSource = { kind: 'align'; axis: AlignAxis; pointId: string; at: Pt2 } | { kind: 'line'; lineId: string; a: Pt2; b: Pt2 };

/**
 * One straight line the resolved point is asked to lie on — a row or a column through some
 * other point, or a line the teacher has already drawn. See this module's own doc comment
 * for why those are one type: each claims exactly one of the point's two degrees of
 * freedom, so every rule about combining them is written once, over this.
 */
interface Constraint {
  /** A point the line passes through: the source point, or a drawn line's own `a` end. */
  at: Pt2;
  /** Unit direction of the line. */
  dir: Pt2;
  /** Perpendicular offset from the pointer to the line — the tolerance test and the first tie-break. */
  offset: number;
  /** Distance from the pointer to the source itself, once `offset` ties — the second tie-break. */
  reach: number;
  /** Position in the candidate order, the third and final tie-break: see `collectConstraints`. */
  index: number;
  /**
   * How far along `dir` from `at` the constraint actually exists, or `null` for one that
   * runs forever. A drawn line is only a candidate *between* its endpoints — see this
   * module's doc comment on why its imagined continuation must not catch anything.
   */
  span: number | null;
  source: ConstraintSource;
}

/**
 * Smaller perpendicular offset wins; a tie broken by overall distance to the pointer; a
 * further tie by earlier position in the candidate order (stable and reproducible, rather
 * than "whichever the loop happened to see last"). One comparator for every choice this
 * module makes between candidates: the winner within one alignment axis, which of two
 * constraints a direction lock composes with, and which two constraints cross.
 */
function constraintBetter(a: Constraint, b: Constraint): boolean {
  if (a.offset < b.offset - 1e-9) return true;
  if (a.offset > b.offset + 1e-9) return false;
  if (a.reach < b.reach - 1e-9) return true;
  if (a.reach > b.reach + 1e-9) return false;
  return a.index < b.index;
}

function cross(a: Pt2, b: Pt2): number {
  return a[0] * b[1] - a[1] * b[0];
}

/** How far along the constraint's own direction, from `at`, the perpendicular foot of `p` falls. */
function alongConstraint(constraint: Constraint, p: Pt2): number {
  return (p[0] - constraint.at[0]) * constraint.dir[0] + (p[1] - constraint.at[1]) * constraint.dir[1];
}

/** Whether a position along the constraint is one it actually covers (always true for an endless one). */
function withinSpan(constraint: Constraint, along: number): boolean {
  if (constraint.span === null) return true;
  return along >= -1e-9 && along <= constraint.span + 1e-9;
}

function footOnConstraint(constraint: Constraint, p: Pt2): Pt2 {
  const along = alongConstraint(constraint, p);
  return [constraint.at[0] + constraint.dir[0] * along, constraint.at[1] + constraint.dir[1] * along];
}

/**
 * How far along `dir` from `point` the nearest grid crossing sits — the grid's claim on the
 * one degree of freedom a single lock leaves over (see «The grid and a lock» in this
 * module's own doc comment).
 *
 * Both axes are tried and the shorter travel wins, which is the whole rule. Along a
 * horizontal or a vertical line only one axis can offer anything at all — the other's
 * component is zero, and the coordinate it would round is the very one the lock has already
 * fixed. Along a diagonal both offer a crossing and the nearer is taken. Along an arbitrary
 * slant the answer is the nearest single grid line the lock's own line crosses, which is
 * what "on the grid" can honestly mean there.
 *
 * A unit direction always has one component of at least 1/√2, so the winning travel is never
 * more than `step / 2 ÷ (1/√2)` ≈ 0.71 of a cell: the same bound plain grid rounding already
 * carries when it moves a point diagonally to the nearest node. A near-parallel axis cannot
 * drag the answer out with it — its huge candidate simply loses to the other one.
 */
function slideOntoGrid(point: Pt2, dir: Pt2, step: number): number {
  if (!(step > 0)) return 0;
  let best = 0;
  let travel = Number.POSITIVE_INFINITY;
  for (const axis of [0, 1] as const) {
    const component = dir[axis];
    if (Math.abs(component) < 1e-9) continue;
    const shift = (snapTo(point[axis], step) - point[axis]) / component;
    if (Math.abs(shift) < travel) {
      travel = Math.abs(shift);
      best = shift;
    }
  }
  return Number.isFinite(travel) ? best : 0;
}

/**
 * The nearest point offering an alignment on one axis, within `tolerance` measured against
 * `raw` itself and no farther from it than `reachLimit`. Only one winner per axis: see this
 * module's own doc comment above for why a second, losing candidate on the same axis must
 * not draw its own guide, and «Reach» there for the distance ceiling.
 */
function bestAlignConstraint(
  raw: Pt2,
  points: readonly SketchSnapPoint[],
  axis: AlignAxis,
  tolerance: number,
  reachLimit: number,
  indexBase: number,
): Constraint | null {
  let best: Constraint | null = null;
  points.forEach((point, index) => {
    const offset = Math.abs(raw[axis] - point.at[axis]);
    if (offset > tolerance + 1e-9) return;
    // Too far to be seen with the pointer is too far to explain the placement it would
    // claim: «Reach» in this module's own doc comment.
    const reach = distance(raw, point.at);
    if (reach > reachLimit + 1e-9) return;
    const candidate: Constraint = {
      at: point.at,
      dir: axis === 0 ? [0, 1] : [1, 0],
      offset,
      reach,
      index: indexBase + index,
      span: null,
      source: { kind: 'align', axis, pointId: point.id, at: point.at },
    };
    if (!best || constraintBetter(candidate, best)) best = candidate;
  });
  return best;
}

/**
 * Every drawn line the pointer is currently *on*: within `tolerance` of the segment, with
 * the perpendicular foot between the two endpoints rather than out on the continuation.
 *
 * Unlike an alignment, all of them are kept rather than one winner. Two lines are not two
 * offers of the same thing the way two points offering the same row are — they are two
 * different objects, and being near both at once is exactly the case that matters: it is
 * how a teacher asks for the point where they cross.
 *
 * `reach` is the same perpendicular offset rather than a distance to some anchor: a line
 * has no single "source" spot to be near, and its distance to the pointer *is* that offset.
 */
function lineConstraints(raw: Pt2, lines: readonly SketchLineRef[], tolerance: number, indexBase: number): Constraint[] {
  const found: Constraint[] = [];
  lines.forEach((line, index) => {
    const dx = line.b[0] - line.a[0];
    const dy = line.b[1] - line.a[1];
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) return;
    const dir: Pt2 = [dx / length, dy / length];
    const along = (raw[0] - line.a[0]) * dir[0] + (raw[1] - line.a[1]) * dir[1];
    if (along < -1e-9 || along > length + 1e-9) return;
    const offset = Math.abs(cross([raw[0] - line.a[0], raw[1] - line.a[1]], dir));
    if (offset > tolerance + 1e-9) return;
    found.push({
      at: line.a,
      dir,
      offset,
      reach: offset,
      index: indexBase + index,
      span: length,
      source: { kind: 'line', lineId: line.id, a: line.a, b: line.b },
    });
  });
  return found;
}

/**
 * Every candidate constraint for one pointer position, in tie-break order: drawn lines
 * first, then at most one alignment per axis.
 *
 * Lines come first so that a drawn line wins an exact tie against an alignment corridor of
 * the same width — a line is an object on the page the teacher can point at, an alignment
 * is an aid inferred from a point somewhere else. They are also collected regardless of
 * `anchor` and regardless of `alignReach`, while alignments are subject to both: see this
 * module's doc comment for the first split and «Reach» there for the second.
 */
function collectConstraints(
  raw: Pt2,
  points: readonly SketchSnapPoint[],
  lines: readonly SketchLineRef[],
  tolerance: number,
  anchor: boolean,
  alignReach: number,
): Constraint[] {
  if (tolerance <= 0) return [];
  const constraints = lineConstraints(raw, lines, tolerance, 0);
  if (anchor) {
    const horizontal = bestAlignConstraint(raw, points, 1, tolerance, alignReach, lines.length);
    const vertical = bestAlignConstraint(raw, points, 0, tolerance, alignReach, lines.length);
    if (horizontal) constraints.push(horizontal);
    if (vertical) constraints.push(vertical);
  }
  return constraints;
}

/**
 * The guide rail for one alignment axis: a straight line through the source point at its
 * locked coordinate, extended past *both* the source point and the resolved point by
 * `GUIDE_OVERSHOOT` (there is no "start" end to treat differently here, unlike the
 * direction-from-start guide below), and at least `GUIDE_MIN_LENGTH` long so it reads as a
 * rail immediately, even when the source and resolved points sit close together.
 */
function alignGuide(axis: AlignAxis, source: Pt2, resolved: Pt2, pointId: string): SketchSnapGuide {
  const free = axis === 0 ? 1 : 0; // the coordinate that varies along the rail
  const lo = Math.min(source[free], resolved[free]);
  const hi = Math.max(source[free], resolved[free]);
  const half = Math.max((hi - lo) / 2 + GUIDE_OVERSHOOT, GUIDE_MIN_LENGTH / 2);
  const centre = (lo + hi) / 2;
  const from: Pt2 = axis === 0 ? [source[0], centre - half] : [centre - half, source[1]];
  const to: Pt2 = axis === 0 ? [source[0], centre + half] : [centre + half, source[1]];
  return { from, to, sourcePointId: pointId };
}

/**
 * The guide that explains one constraint. An alignment gets its rail (above); a drawn line
 * gets *itself* — the segment, end to end, named by `sourceLineId` so the panel highlights
 * the real line underneath it. A line is already visible, so a rail stretching past its
 * ends would claim reach the lock does not have: the point landed between these two ends,
 * and the guide says exactly that much.
 */
function constraintGuide(constraint: Constraint, resolved: Pt2): SketchSnapGuide {
  const source = constraint.source;
  if (source.kind === 'align') return alignGuide(source.axis, source.at, resolved, source.pointId);
  return { from: source.a, to: source.b, sourceLineId: source.lineId };
}

/** `'on-line'` as soon as a drawn line is one of the constraints that resolved the point; `'align'` otherwise. */
function constraintKind(constraints: readonly Constraint[]): SketchSnapKind {
  return constraints.some((constraint) => constraint.source.kind === 'line') ? 'on-line' : 'align';
}

/**
 * Where two constraints cross — `null` when they run too close to parallel to have a
 * meaningful crossing (`MIN_COMPOSE_ANGLE_DEG`'s own doc comment covers why and how the
 * threshold was chosen), or when the crossing falls outside the stretch either of them
 * actually covers (a drawn line's own two ends).
 */
function constraintCrossing(one: Constraint, two: Constraint): Pt2 | null {
  const denominator = cross(one.dir, two.dir);
  if (Math.abs(denominator) < MIN_COMPOSE_COMPONENT - 1e-9) return null;
  const gap: Pt2 = [two.at[0] - one.at[0], two.at[1] - one.at[1]];
  const along = cross(gap, two.dir) / denominator;
  if (!withinSpan(one, along)) return null;
  const point: Pt2 = [one.at[0] + one.dir[0] * along, one.at[1] + one.dir[1] * along];
  if (!withinSpan(two, alongConstraint(two, point))) return null;
  return point;
}

/**
 * Where a direction ray from `start` along the unit vector `u` crosses one constraint —
 * `null` when the ray is too close to parallel with it (`MIN_COMPOSE_ANGLE_DEG`), when the
 * crossing falls behind `start` (a negative reach: the candidate would sit on the opposite
 * side of `start` from the direction the pointer actually chose, silently flipping the
 * segment instead of placing its free end further along the way the teacher pointed), or
 * when it falls outside the stretch the constraint covers.
 */
function rayCrossing(start: Pt2, u: Pt2, constraint: Constraint): { reach: number; point: Pt2 } | null {
  const denominator = cross(u, constraint.dir);
  if (Math.abs(denominator) < MIN_COMPOSE_COMPONENT - 1e-9) return null;
  const gap: Pt2 = [constraint.at[0] - start[0], constraint.at[1] - start[1]];
  const raw = cross(gap, constraint.dir) / denominator;
  if (raw < -1e-9) return null;
  const reach = Math.max(raw, 0);
  const point: Pt2 = [start[0] + u[0] * reach, start[1] + u[1] * reach];
  if (!withinSpan(constraint, alongConstraint(constraint, point))) return null;
  return { reach, point };
}

/**
 * Which constraint, if any, a locked direction ray should compose with — at most one: see
 * this module's own doc comment above for why a direction plus a *second* constraint can
 * never both apply. `constraintBetter` — the same comparator used everywhere else — picks
 * between the ones the ray actually crosses, so choosing *which* is not a second rule.
 */
function composeDirection(
  start: Pt2,
  u: Pt2,
  constraints: readonly Constraint[],
): { constraint: Constraint; reach: number; point: Pt2 } | null {
  let best: { constraint: Constraint; reach: number; point: Pt2 } | null = null;
  for (const constraint of constraints) {
    const hit = rayCrossing(start, u, constraint);
    if (!hit) continue;
    if (!best || constraintBetter(constraint, best.constraint)) best = { constraint, ...hit };
  }
  return best;
}

/**
 * The placement the constraints alone give, with no direction lock in play: the nearest
 * one, crossed with the best other one it actually crosses, or — when nothing crosses it
 * usefully — the pointer's own perpendicular foot on it. `null` when there is no candidate
 * at all.
 *
 * "The best other one" skips a constraint that would be the same claim twice: a second
 * alignment on the same axis (already impossible — `collectConstraints` keeps one per axis)
 * and, more to the point, anything running parallel to the winner, which `constraintCrossing`
 * rejects on its own. Two lines that cross, or a line and an alignment axis, resolve to
 * their crossing — the intersection of two drawn lines is a place a teacher aims for.
 */
function resolveConstraints(raw: Pt2, constraints: readonly Constraint[], gridStep: number, start: Pt2 | null): SketchSnapResult | null {
  let first: Constraint | null = null;
  for (const constraint of constraints) {
    if (!first || constraintBetter(constraint, first)) first = constraint;
  }
  if (!first) return null;
  const winner: Constraint = first;

  let second: Constraint | null = null;
  let crossed: Pt2 | null = null;
  for (const constraint of constraints) {
    if (constraint === winner) continue;
    const point = constraintCrossing(winner, constraint);
    if (!point) continue;
    if (!second || constraintBetter(constraint, second)) {
      second = constraint;
      crossed = point;
    }
  }

  if (second && crossed) {
    const both = [winner, second];
    return {
      point: crossed,
      kind: constraintKind(both),
      guides: both.map((constraint) => constraintGuide(constraint, crossed)),
    };
  }
  // One constraint leaves the point free to slide along it, and that freedom is the grid's
  // to claim: see «The grid and a lock» in this module's own doc comment. Two slides are
  // refused, and the plain foot stands instead — the same "what happens instead" as no grid
  // at all. One leaves the stretch a drawn line actually covers (`withinSpan`: its own two
  // ends). The other lands on the line in progress's own `start`: a free end that arrives
  // back at the point the line began at *finishes* the polyline rather than drawing a
  // segment, and the teacher aimed at a place the pick radius had already declined to read
  // as that point. The direction ray refuses the same thing for the same reason (its own
  // `slid > 1e-9` below), and it is reachable here because `start` is commonly both on a
  // drawn line and on a grid crossing of it — the very placement this feature produces.
  const foot = footOnConstraint(winner, raw);
  const shift = slideOntoGrid(foot, winner.dir, gridStep);
  const slid: Pt2 = [foot[0] + winner.dir[0] * shift, foot[1] + winner.dir[1] * shift];
  const slidable = shift !== 0 && withinSpan(winner, alongConstraint(winner, slid)) && !(start && samePoint(slid, start));
  const point = slidable ? slid : foot;
  return { point, kind: constraintKind([winner]), guides: [constraintGuide(winner, point)] };
}

/**
 * The direction-from-start guide: a ray through `start` along `(ux, uy)`, reaching `reach`
 * units before the resolved point, extended a bit further past it (`GUIDE_OVERSHOOT`) and a
 * bit back past `start` (`GUIDE_BACK`) so it reads as the line the segment sits on. Shared
 * by the plain direction lock and by a direction composed with a constraint — the guide
 * itself does not care which supplied `reach`.
 */
function buildDirectionGuide(start: Pt2, ux: number, uy: number, reach: number, sourceLineId: string | undefined): SketchSnapGuide {
  const guideLength = Math.max(reach + GUIDE_OVERSHOOT, GUIDE_MIN_LENGTH);
  return {
    from: [start[0] - ux * GUIDE_BACK, start[1] - uy * GUIDE_BACK],
    to: [start[0] + ux * guideLength, start[1] + uy * guideLength],
    sourceLineId,
  };
}

/**
 * The existing point the pointer counts as being *on*, or `null`.
 *
 * Two regions, and the pointer only has to be in one of them. The first is the ordinary
 * pick radius every other hit test on this page uses — a circle around the point. The
 * second exists only while the grid is on: the square cell of side `gridStep` centred on
 * the point, which is exactly the region the grid would round onto that point's own
 * coordinates anyway. Claiming it up front is not an extra favour, it is consistency —
 * without it the pointer could sit in a place the grid was about to round onto a named
 * point and instead get an unnamed second point a hair away from it, because some other
 * rule (a row alignment, say) resolved first and moved it by less than the full step.
 *
 * The cell matters because the grid step follows the zoom (`gridStepFor` in
 * `ui/sketchGrid.ts`) and is a little wider on screen than the pick radius: a teacher who
 * places a point and then taps the same spot again to build a line from it is a hair
 * outside the circle and well inside the cell, and used to get a twin for it. `0` for
 * `gridStep` turns the second region off entirely, which is what a caller with the grid
 * switched off passes.
 */
function pointUnderPointer(
  raw: Pt2,
  points: readonly SketchSnapPoint[],
  pointRadius: number,
  gridStep: number,
): { id: string; at: Pt2 } | null {
  const half = gridStep / 2;
  let best: { id: string; at: Pt2; distance: number } | null = null;
  for (const point of points) {
    const dx = Math.abs(raw[0] - point.at[0]);
    const dy = Math.abs(raw[1] - point.at[1]);
    const d = Math.hypot(dx, dy);
    const inCircle = d <= pointRadius;
    const inCell = half > 0 && dx <= half + 1e-9 && dy <= half + 1e-9;
    if (!inCircle && !inCell) continue;
    if (!best || d < best.distance) best = { id: point.id, at: point.at, distance: d };
  }
  return best;
}

/**
 * A resolution that landed exactly on a point already in the sketch *is* that point.
 *
 * Every rule above can end there: an alignment on two axes crosses at a point that is
 * itself the source of both, a locked direction runs through a far point too distant for
 * the pick radius. Without this, the caller would plant a second, unnamed point at exactly
 * the same coordinates as a named one — indistinguishable on screen, and a line built to it
 * would silently be built to the wrong one of the two.
 */
function reusingExistingPoint(result: SketchSnapResult, points: readonly SketchSnapPoint[]): SketchSnapResult {
  for (const point of points) {
    if (samePoint(point.at, result.point)) return { point: point.at, kind: 'point', pointId: point.id };
  }
  return result;
}

/** Nearest authored circle feature inside the same pixel-derived tolerance as points. */
function circleFeatureSnap(
  raw: Pt2,
  circles: readonly SketchCircleRef[],
  intersections: readonly Pt2[],
  tolerance: number,
): SketchSnapResult | null {
  if (tolerance <= 0 || circles.length === 0) return null;
  const candidates: { point: Pt2; kind: 'circle-center' | 'on-circle' | 'intersection'; distance: number; priority: number }[] = [];
  const offer = (point: Pt2, kind: 'circle-center' | 'on-circle' | 'intersection', priority: number): void => {
    const found = distance(raw, point);
    if (found <= tolerance + 1e-9) candidates.push({ point, kind, distance: found, priority });
  };
  for (const circle of circles) {
    offer([circle.cx, circle.cy], 'circle-center', 1);
    offer(ellipseClosestPoint([raw[0], raw[1]], { ...circle, style: 'solid' }), 'on-circle', 2);
  }
  for (const point of intersections) offer(point, 'intersection', 0);
  // A geometrically exact construction point is more useful than a merely-near outline:
  // keep the pointer tolerance as the admission test, then choose the most constrained
  // feature (intersection → centre → outline) and only use distance within that class.
  candidates.sort((a, b) => a.priority - b.priority || a.distance - b.distance);
  const winner = candidates[0];
  return winner ? { point: winner.point, kind: winner.kind } : null;
}

/**
 * Where the pointer resolves to while placing a point on the sketch.
 *
 * Priority: an existing point under the pointer always wins outright (`pointUnderPointer`,
 * whose own doc comment covers the two regions that count as "under") — a teacher aiming
 * near a named point almost never means "a new, unnamed twin one pixel away," and taking
 * it keeps a line built from it exact rather than off by a fraction of a grid step. Any
 * *other* rule that happens to resolve exactly onto an existing point reuses it too
 * (`reusingExistingPoint`), for the same reason. Next,
 * with a `start` and `options.anchor` on, the direction candidate whose angle is nearest
 * the pointer's own current direction from `start`, provided it is within
 * `ANGLE_TOLERANCE_DEG`: a line already touching `start` resolves as `'extension'`, any
 * other existing line's own direction as `'parallel'`, and the fixed 45° ladder as
 * `'angle'`. When that direction locks, it does not win outright over the constraints
 * (`collectConstraints`: the drawn lines the pointer is on, plus the row/column alignments
 * it is level with, from points near enough to be seen alongside it — `alignReach`):
 * whichever of them the ray actually crosses composes with it into that crossing, unless
 * the ray runs too near parallel to it (`MIN_COMPOSE_ANGLE_DEG`) — in which case the
 * direction lock alone resolves, exactly as if no constraint had been nearby.
 * If the direction lock did not fire at all — no `start` (the point tool), or a line's free
 * end whose current angle from `start` matches nothing — the constraints resolve on their
 * own next (`resolveConstraints`): the nearest one crossed with the best other, or the
 * pointer's foot on the nearest one alone. Only once none of point, direction or constraint
 * matched does the coordinate grid round the raw pointer itself, and only if `options.grid`
 * is on. That last step is not the only place the grid acts, though: whenever a lock leaves
 * one degree of freedom over — a direction ray's length, a lone constraint's own line — and
 * `options.grid` is on, the resolved point slides along that freedom onto the nearest grid
 * crossing, so both switches keep their promise at once. See «The grid and a lock» in this
 * module's own doc comment above for why that is one rule rather than two fighting ones,
 * and for the fully-determined placements it deliberately leaves alone.
 */
export function resolveDrawSnap(input: SketchSnapInput): SketchSnapResult {
  const { raw, start, points, lines, circles = [], pointRadius, options } = input;
  const step = options.gridStep ?? COORD_STEP;

  // The pick radius, widened to the grid cell a point owns whenever the grid is on: see
  // `pointUnderPointer`. Everything below resolves against this one answer to "is the
  // pointer on a point", including the coincidence check at the very end.
  const nearestPoint = pointUnderPointer(raw, points, pointRadius, options.grid ? step : 0);
  if (nearestPoint) return { point: nearestPoint.at, kind: 'point', pointId: nearestPoint.id };

  // The panel supplies a memoized preparation. The fallback keeps this pure helper useful
  // in isolated callers without making the live pointer path pay the quadratic work.
  const prepared = input.prepared ?? prepareSketchSnap(lines, circles);
  const circleFeature = circleFeatureSnap(raw, circles, prepared.intersections, pointRadius);
  if (circleFeature) return reusingExistingPoint(circleFeature, points);

  // Tolerance is measured against `raw` (the pointer), never against a point already moved
  // by some other lock — this module's own doc comment on tolerance explains why that order
  // matters, and it is why the candidates are collected once, here, before anything resolves.
  const constraints = collectConstraints(raw, points, lines, pointRadius, options.anchor, options.alignReach ?? Number.POSITIVE_INFINITY);

  if (start && options.anchor) {
    const dx = raw[0] - start[0];
    const dy = raw[1] - start[1];
    const length = Math.hypot(dx, dy);
    if (length > 1e-9) {
      const pointerAngle = angleOf(dx, dy);
      const candidates: DirectionCandidate[] = [];
      for (let k = 0; k * ANGLE_STEP_DEG < 360; k += 1) {
        candidates.push({ angleDeg: k * ANGLE_STEP_DEG, kind: 'angle' });
      }
      for (const line of lines) {
        const ldx = line.b[0] - line.a[0];
        const ldy = line.b[1] - line.a[1];
        if (Math.hypot(ldx, ldy) < 1e-9) continue;
        const authoredA = line.authoredA ?? line.a;
        const authoredB = line.authoredB ?? line.b;
        const incident = samePoint(authoredA, start) || samePoint(authoredB, start);
        const kind: DirectionKind = incident ? 'extension' : 'parallel';
        const base = angleOf(ldx, ldy);
        candidates.push({ angleDeg: base, kind, sourceLineId: line.id });
        candidates.push({ angleDeg: (base + 180) % 360, kind, sourceLineId: line.id });
      }

      let best: { candidate: DirectionCandidate; delta: number } | null = null;
      for (const candidate of candidates) {
        const delta = angleDelta(pointerAngle, candidate.angleDeg);
        // A tiny epsilon keeps a pointer angle landing exactly on the tolerance boundary
        // from falling out of the lock over ordinary floating-point rounding.
        if (delta > ANGLE_TOLERANCE_DEG + 1e-9) continue;
        const better =
          !best ||
          delta < best.delta - 1e-9 ||
          (delta <= best.delta + 1e-9 && KIND_PRIORITY[candidate.kind] < KIND_PRIORITY[best.candidate.kind]);
        if (better) best = { candidate, delta };
      }

      if (best) {
        const rad = (best.candidate.angleDeg * Math.PI) / 180;
        const ux = Math.cos(rad);
        const uy = Math.sin(rad);

        // The direction lock is set; see whether a constraint composes with it before
        // falling back to the plain direction-only placement below.
        const composed = composeDirection(start, [ux, uy], constraints);
        if (composed) {
          const directionGuide = buildDirectionGuide(start, ux, uy, composed.reach, best.candidate.sourceLineId);
          return reusingExistingPoint(
            {
              point: composed.point,
              kind: best.candidate.kind,
              guides: [directionGuide, constraintGuide(composed.constraint, composed.point)],
            },
            points,
          );
        }

        // The ray fixes which way the segment points and leaves its length free, so the
        // grid rounds *that* — sliding along the ray to the nearest grid crossing rather
        // than rounding both coordinates and dropping the point off the very ray just
        // caught («The grid and a lock», this module's own doc comment). A slide that
        // would land behind `start` is dropped, the same way `rayCrossing` refuses a
        // negative reach: it would flip the segment instead of setting its length.
        const pointerReach = Math.max(dx * ux + dy * uy, 0);
        const at: Pt2 = [start[0] + ux * pointerReach, start[1] + uy * pointerReach];
        const slid = pointerReach + (options.grid ? slideOntoGrid(at, [ux, uy], step) : 0);
        const reach = slid > 1e-9 ? slid : pointerReach;
        const point: Pt2 = [start[0] + ux * reach, start[1] + uy * reach];
        const guide = buildDirectionGuide(start, ux, uy, reach, best.candidate.sourceLineId);
        return reusingExistingPoint({ point, kind: best.candidate.kind, guides: [guide] }, points);
      }
    }
  }

  const constrained = resolveConstraints(raw, constraints, options.grid ? step : 0, start);
  if (constrained) return reusingExistingPoint(constrained, points);

  if (options.grid) {
    return { point: [snapTo(raw[0], step), snapTo(raw[1], step)], kind: 'grid' };
  }
  return { point: raw, kind: 'none' };
}
