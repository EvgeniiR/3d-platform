/**
 * Snap resolution for the «Набросок» drawing tools.
 *
 * A tap on the flat sketch page already lands on a plain `[x, y]`; this module decides
 * whether that raw position is worth pulling onto something more exact first — an
 * existing point, a clean direction from where a line started, level alignment with some
 * other point already on the sketch, the direction of a line already drawn, or the
 * coordinate grid — before `SketchPanel.tsx` either shows it as a live preview or turns it
 * into a dispatched action.
 *
 * Pure arithmetic, no React and no DOM, for the same reason `sketchCloud.ts` and
 * `sketchPick.ts` are pure: a `.tsx` module cannot be reached by the node-environment unit
 * suite at all, and every defect this feature exists to prevent — a diagonal masquerading
 * as a right angle, a line almost-but-not-quite parallel to another, a point offered as
 * "level" with a neighbour it is actually a hair's breadth off — lives in exactly the kind
 * of parameter (pointer angle, distance to a candidate, how many candidates compete) that a
 * single worked example cannot cover. `SketchPanel` calls `resolveDrawSnap` twice for the
 * same gesture: once on every pointer move, to render the preview, and once more on the
 * terminating tap, using that tap's own final position — never the preview state — so what
 * gets drawn can never promise a placement the tap does not actually commit (the same
 * click/preview symmetry the round-solid surface ladder keeps, `docs/architecture.md`).
 *
 * **Point alignment — design.** The product ask (`docs/architecture.md`, «Набросок») was to
 * notice when a teacher is trying to place — or finish a line — exactly level (horizontally
 * or vertically) with some *other* point already on the drawing, the way a layout tool's
 * "smart guides" or the Cities: Skylines road tool offer an alignment as the cursor nears
 * it. Two axes only: horizontal and vertical through another point (`kind: 'align'`).
 * Rejected on purpose:
 *  - A 45° ray through another point. The fixed ladder already gives 45° from the line's
 *    *own* start, which is the case that actually comes up (a diagonal brace, a roof
 *    slope); a second, independent 45° candidate anchored at every other point on the sketch
 *    would multiply candidates six-fold (2 axes → 6 ladder rungs) for a case nobody asked
 *    for, turning a sketch with a dozen points into exactly the "thicket" this feature must
 *    avoid.
 *  - A line's midpoint as a source. Only named, model-level points (`SketchSnapPoint`) are
 *    candidates — a midpoint is a computed position the teacher never placed and cannot see
 *    as a thing to align to; offering it would be a snap firing for a reason invisible in
 *    the drawing itself, which is the "unasked" failure mode the brief calls out by name.
 *  - A plane cloud. `sketchCloud.ts`'s cloud is a deliberately wobbly hand-drawn boundary
 *    with no exact centre or edge a teacher would expect a straight line to land on.
 *
 * Alignment sits behind the same `options.anchor` toggle as the direction ladder — it *is*
 * a reference direction, just one anchored at a point elsewhere on the sketch rather than at
 * the line's own start — and applies in both placing tools: a standalone point (`start ===
 * null`) has nothing else to lock onto but the grid, so alignment is the entire point of
 * turning the toggle on there; a line's free end tries the direction-from-start candidates
 * first (below), same as ever, but a direction lock and an alignment are no longer treated
 * as two offers for the same thing that must fight over the same point. **They compose.** A
 * direction constrains which way the segment points; an alignment constrains one coordinate
 * of where it ends — different degrees of freedom, and a single point can satisfy both at
 * once: the intersection of the direction ray (from `start`, along the locked angle) with
 * the alignment line (through the other point, at its own row or column). Composing is what
 * lets a teacher draw level with an earlier horizontal line *and* land exactly under its
 * far end in the same gesture, instead of picking one or the other (the bug this design
 * exists to fix: the direction lock used to win outright and alignment never got a say once
 * one had already fired). Composition only fires when the ray and the alignment line
 * actually cross somewhere useful — see `MIN_COMPOSE_ANGLE_DEG` below for the near-parallel
 * case where they do not — and when it does not, the direction lock alone still resolves
 * exactly as before, so "parallel to a drawn line" and "extend the line I started" never
 * regress into worse guesses than they already were.
 *
 * The composition is one rule, not three special cases. A point in the plane has exactly
 * two degrees of freedom, and every guide this module ever draws claims exactly one of
 * them — a direction guide claims "which way", an alignment guide claims "row" or "column".
 * At most two guides can ever apply for that reason alone, whichever combination supplies
 * them: two alignment axes (row and column, from two different points — the standalone-point
 * case, and the same fallback a line's free end reaches when no direction locked) or one
 * direction and one alignment axis (this composition). A *second* alignment axis can never
 * join a direction lock — a direction ray already pins both coordinates down to a single
 * free parameter (distance along it), so only one more constraint fits before the point is
 * fully determined; asking for two would generically ask the ray to pass through two
 * unrelated lines at once, which it cannot. When both a row and a column candidate are
 * available to compose with an active direction, the same comparator that already picks the
 * winner within one axis (`alignCandidateBetter`) picks which axis gets to compose — nearest
 * to the pointer wins, exactly the same "closest, then reach, then array order" rule used
 * everywhere else in this module.
 *
 * **Tolerance.** Reuses `pointRadius` — the same "close enough to be touching" pixel radius
 * (10px mouse / 20px touch, converted by `SketchPanel`) that already decides whether the
 * pointer is *on* a point at all. An alignment candidate's own tolerance is a perpendicular
 * offset from the point's row or column, not a Euclidean distance, so it forms a straight
 * corridor along the guide rather than a circle around the point — a fixed pixel width, the
 * same value already used for "how close counts as intentional" everywhere else on this
 * page, so the feature does not ask a teacher to learn a second, differently-tuned notion of
 * closeness. Crucially, this offset is always measured against the raw pointer (`raw[axis]`
 * in `bestAlignCandidate`), never against a point already moved by some other lock — a
 * direction lock composing with alignment still asks "is *the pointer* near this point's row
 * or column", not "does the direction ray happen to pass near it eventually". Testing the
 * composed point instead would let a far-off intersection satisfy a corridor the teacher
 * never actually aimed the pointer through, the same unasked-for-lock failure mode the
 * midpoint and plane-cloud rejections above exist to avoid.
 *
 * **At most one candidate per axis** (the nearest — smallest perpendicular offset, ties
 * broken by the candidate closer to the pointer overall, then by earlier point in `points`
 * for a stable, reproducible choice), so **at most two guides ever draw at once** — see the
 * degrees-of-freedom argument above for why two is the ceiling regardless of whether they
 * come from two alignment axes or a direction plus one alignment axis. The two-alignment
 * crossing is the case named in the brief — "поставить точку сбоку от одной и на уровне
 * другой" — and the direction-plus-alignment crossing is the one the bug report asked for —
 * "провести линию ровно и на уровне другой одновременно".
 *
 * **The degenerate case.** A direction ray composes with an alignment line by solving for
 * where they cross; when the ray runs (near-)parallel to the alignment line — a horizontal
 * direction meeting a *row* alignment, or a near-horizontal `'parallel'`/`'extension'`
 * direction meeting one — that crossing is at best undefined and at worst a division by a
 * near-zero number that flings the resolved point arbitrarily far off screen: a "lock" that
 * is really numerical noise, not a placement anyone aimed for. `MIN_COMPOSE_ANGLE_DEG`
 * (10°, see its own doc comment below) is the least angle between the ray and the alignment
 * line's own direction for composition to be attempted at all; below it, the alignment
 * candidate is dropped and the direction lock alone resolves, exactly as if no alignment
 * candidate had been nearby — the same fallback "what happens instead" as no candidate
 * existing, never a jump to a distant point.
 * When several points tie for the same axis, only the winner draws — showing two competing
 * horizontal rails without saying which one the pointer will actually land on would be the
 * unexplained-jerk failure mode with an extra step.
 */

import { COORD_STEP, snapTo } from '../model/drag';

export type Pt2 = readonly [number, number];

export interface SketchSnapPoint {
  id: string;
  at: Pt2;
}

export interface SketchLineRef {
  id: string;
  a: Pt2;
  b: Pt2;
}

export type SketchSnapKind = 'point' | 'extension' | 'parallel' | 'angle' | 'align' | 'grid' | 'none';

export interface SketchSnapGuide {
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
   * «К опорным направлениям» — clean angles from a line's own start, and matching or
   * extending an already-drawn line's direction. On by default (the product ask: a
   * schematic is made almost entirely of right angles, parallels and level base lines,
   * and today's page draws none of them reliably by hand).
   */
  anchor: boolean;
  /**
   * «Привязка к сетке» — the half-unit coordinate grid every sketch point already lands
   * on today. Kept as its own switch, independent of `anchor`: unlike the exact scene,
   * a sketch coordinate is a plain number with no algebra to protect from an odd
   * fraction, so forcing the grid serves only a look, not a mathematical guarantee, and a
   * teacher who wants a genuinely freehand mark should be able to turn just this off
   * without losing the angle and parallel help.
   */
  grid: boolean;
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
  /** How close, in sketch-coordinate units, counts as "the pointer is over this point." */
  pointRadius: number;
  options: SketchSnapOptions;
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
 * Which coordinate of the *source point* is being matched. 0 tests/locks `x` (a vertical,
 * column alignment — the candidate offers "level in x"); 1 tests/locks `y` (a horizontal,
 * row alignment). It indexes straight into a `Pt2`, and doubles as the index of the
 * coordinate `bestAlignCandidate` reads off both `raw` and the candidate point to measure
 * the offset — was previously (and wrongly) documented the other way around; the code below
 * (`resolveAlignment` calling `bestAlignCandidate(raw, points, 1, …)` for its `horizontal`
 * result) has always used this direction.
 */
type AlignAxis = 0 | 1;

interface AlignCandidate {
  axis: AlignAxis;
  /** The locked coordinate — the source point's own `x` or `y`. */
  value: number;
  /** Perpendicular offset from the pointer to the candidate's row/column — the tie-break metric, and the tolerance test. */
  offset: number;
  /** Full distance from the pointer to the source point — the second tie-break, once `offset` ties. */
  reach: number;
  /** Position in the input `points` array — the third, final tie-break. */
  index: number;
  pointId: string;
  at: Pt2;
}

/**
 * Smaller perpendicular offset wins; a tie broken by overall distance to the pointer; a
 * further tie by earlier position in `points` (stable and reproducible, rather than
 * "whichever the loop happened to see last"). The one comparator both `bestAlignCandidate`
 * (choosing the winner within one axis) and `resolveDrawSnap` (choosing which axis composes
 * with an active direction lock, see its own doc comment) use — one rule, not two.
 */
function alignCandidateBetter(a: AlignCandidate, b: AlignCandidate): boolean {
  if (a.offset < b.offset - 1e-9) return true;
  if (a.offset > b.offset + 1e-9) return false;
  if (a.reach < b.reach - 1e-9) return true;
  if (a.reach > b.reach + 1e-9) return false;
  return a.index < b.index;
}

/**
 * The nearest point offering an alignment on one axis, within `tolerance` measured against
 * `raw` itself. Only one winner per axis: see this module's own doc comment above for why a
 * second, losing candidate on the same axis must not draw its own guide.
 */
function bestAlignCandidate(raw: Pt2, points: readonly SketchSnapPoint[], axis: AlignAxis, tolerance: number): AlignCandidate | null {
  let best: AlignCandidate | null = null;
  points.forEach((point, index) => {
    const offset = Math.abs(raw[axis] - point.at[axis]);
    if (offset > tolerance + 1e-9) return;
    const reach = distance(raw, point.at);
    const candidate: AlignCandidate = { axis, value: point.at[axis], offset, reach, index, pointId: point.id, at: point.at };
    if (!best || alignCandidateBetter(candidate, best)) best = candidate;
  });
  return best;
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
 * Where a direction ray from `start` along the unit vector `(ux, uy)` crosses one alignment
 * axis's row or column (`value`) — `null` when the ray is too close to parallel with that
 * axis's own guide line (`MIN_COMPOSE_ANGLE_DEG`'s own doc comment covers why and how the
 * threshold was chosen) or when the crossing falls behind `start` (a negative reach): the
 * alignment candidate would then sit on the opposite side of `start` from the direction the
 * pointer actually chose, which would silently flip the segment instead of placing its free
 * end further along the way the teacher pointed.
 */
function directionAlignIntersection(start: Pt2, ux: number, uy: number, axis: AlignAxis, value: number): { reach: number; point: Pt2 } | null {
  const component = axis === 0 ? ux : uy; // how much the locked coordinate moves per unit of reach
  if (Math.abs(component) < MIN_COMPOSE_COMPONENT - 1e-9) return null;
  const startCoord = axis === 0 ? start[0] : start[1];
  const reach = (value - startCoord) / component;
  if (reach < -1e-9) return null;
  const clamped = Math.max(reach, 0);
  return { reach: clamped, point: [start[0] + ux * clamped, start[1] + uy * clamped] };
}

/**
 * Which alignment axis, if any, a locked direction ray should compose with — at most one:
 * see this module's own doc comment above for why a direction and a *second* alignment axis
 * can never both apply. When both a row and a column candidate are available and neither is
 * degenerate for this direction, `alignCandidateBetter` — the same comparator that already
 * picks the winner within one axis — picks between them, so choosing *which* alignment wins
 * here is not a second, bespoke rule.
 */
function composeDirectionWithAlignment(
  start: Pt2,
  ux: number,
  uy: number,
  horizontal: AlignCandidate | null,
  vertical: AlignCandidate | null,
): { axis: AlignAxis; candidate: AlignCandidate; reach: number; point: Pt2 } | null {
  let best: { axis: AlignAxis; candidate: AlignCandidate; reach: number; point: Pt2 } | null = null;
  const attempts: ReadonlyArray<{ axis: AlignAxis; candidate: AlignCandidate | null }> = [
    { axis: 0, candidate: vertical },
    { axis: 1, candidate: horizontal },
  ];
  for (const { axis, candidate } of attempts) {
    if (!candidate) continue;
    const hit = directionAlignIntersection(start, ux, uy, axis, candidate.value);
    if (!hit) continue;
    if (!best || alignCandidateBetter(candidate, best.candidate)) {
      best = { axis, candidate, reach: hit.reach, point: hit.point };
    }
  }
  return best;
}

/**
 * Alignment with another point already on the sketch — horizontal (level row) and/or
 * vertical (level column), see this module's own doc comment above for the full design.
 * `null` when neither axis found a candidate within `tolerance`.
 */
function resolveAlignment(raw: Pt2, points: readonly SketchSnapPoint[], tolerance: number): SketchSnapResult | null {
  if (tolerance <= 0) return null;
  const horizontal = bestAlignCandidate(raw, points, 1, tolerance);
  const vertical = bestAlignCandidate(raw, points, 0, tolerance);
  if (!horizontal && !vertical) return null;

  const point: Pt2 = [vertical ? vertical.value : raw[0], horizontal ? horizontal.value : raw[1]];
  const guides: SketchSnapGuide[] = [];
  // `alignGuide`'s own `axis` means the same thing `bestAlignCandidate`'s does: which
  // coordinate is the locked one. A horizontal (row) candidate locks `y` — axis 1; a
  // vertical (column) candidate locks `x` — axis 0.
  if (horizontal) guides.push(alignGuide(1, horizontal.at, point, horizontal.pointId));
  if (vertical) guides.push(alignGuide(0, vertical.at, point, vertical.pointId));
  return { point, kind: 'align', guides };
}

/**
 * The direction-from-start guide: a ray through `start` along `(ux, uy)`, reaching `reach`
 * units before the resolved point, extended a bit further past it (`GUIDE_OVERSHOOT`) and a
 * bit back past `start` (`GUIDE_BACK`) so it reads as the line the segment sits on. Shared
 * by the plain direction lock and by a direction composed with an alignment axis — the
 * guide itself does not care which supplied `reach`.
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
 * Where the pointer resolves to while placing a point on the sketch.
 *
 * Priority: an existing point under the pointer always wins outright — a teacher aiming
 * near a named point almost never means "a new, unnamed twin one pixel away," and taking
 * it keeps a line built from it exact rather than off by a fraction of a grid step. Next,
 * with a `start` and `options.anchor` on, the direction candidate whose angle is nearest
 * the pointer's own current direction from `start`, provided it is within
 * `ANGLE_TOLERANCE_DEG`: a line already touching `start` resolves as `'extension'`, any
 * other existing line's own direction as `'parallel'`, and the fixed 45° ladder as
 * `'angle'`. When that direction locks, it no longer wins outright over an alignment: any
 * row/column candidate within `pointRadius` of the *pointer* (`bestAlignCandidate`, the same
 * call `resolveAlignment` below makes) composes with it into their intersection, unless the
 * ray is too near parallel with that alignment's own line (`MIN_COMPOSE_ANGLE_DEG`) — in
 * which case the direction lock alone resolves, exactly as if no alignment had been nearby.
 * If the direction lock did not fire at all — no `start` (the point tool), or a line's free
 * end whose current angle from `start` matches nothing — alignment is tried on its own next,
 * still gated by `options.anchor`, composing its own two axes when both match (`resolveAlignment`,
 * unchanged from the direction-free case). Only once none of point, direction or alignment
 * matched does the coordinate grid apply, and only if `options.grid` is on — a locked point
 * is already exact enough that rounding it to the grid on top would nudge it visibly off the
 * very angle or alignment just caught, so grid and anchor snaps never both act on the same
 * point.
 */
export function resolveDrawSnap(input: SketchSnapInput): SketchSnapResult {
  const { raw, start, points, lines, pointRadius, options } = input;

  let nearestPoint: { id: string; at: Pt2; distance: number } | null = null;
  for (const point of points) {
    const d = distance(raw, point.at);
    if (d <= pointRadius && (!nearestPoint || d < nearestPoint.distance)) {
      nearestPoint = { id: point.id, at: point.at, distance: d };
    }
  }
  if (nearestPoint) return { point: nearestPoint.at, kind: 'point', pointId: nearestPoint.id };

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
        const incident = samePoint(line.a, start) || samePoint(line.b, start);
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
        const better = !best
          || delta < best.delta - 1e-9
          || (delta <= best.delta + 1e-9 && KIND_PRIORITY[candidate.kind] < KIND_PRIORITY[best.candidate.kind]);
        if (better) best = { candidate, delta };
      }

      if (best) {
        const rad = (best.candidate.angleDeg * Math.PI) / 180;
        const ux = Math.cos(rad);
        const uy = Math.sin(rad);

        // The direction lock is set; see whether an alignment axis composes with it before
        // falling back to the plain direction-only placement below. Tolerance is measured
        // against `raw` (the pointer), never against the not-yet-computed composed point —
        // this module's own doc comment on tolerance explains why that order matters.
        const horizontal = bestAlignCandidate(raw, points, 1, pointRadius);
        const vertical = bestAlignCandidate(raw, points, 0, pointRadius);
        const composed = composeDirectionWithAlignment(start, ux, uy, horizontal, vertical);
        if (composed) {
          const directionGuide = buildDirectionGuide(start, ux, uy, composed.reach, best.candidate.sourceLineId);
          const alignmentGuide = alignGuide(composed.axis, composed.candidate.at, composed.point, composed.candidate.pointId);
          return { point: composed.point, kind: best.candidate.kind, guides: [directionGuide, alignmentGuide] };
        }

        const reach = Math.max(dx * ux + dy * uy, 0);
        const point: Pt2 = [start[0] + ux * reach, start[1] + uy * reach];
        const guide = buildDirectionGuide(start, ux, uy, reach, best.candidate.sourceLineId);
        return { point, kind: best.candidate.kind, guides: [guide] };
      }
    }
  }

  if (options.anchor) {
    const aligned = resolveAlignment(raw, points, pointRadius);
    if (aligned) return aligned;
  }

  if (options.grid) {
    return { point: [snapTo(raw[0], COORD_STEP), snapTo(raw[1], COORD_STEP)], kind: 'grid' };
  }
  return { point: raw, kind: 'none' };
}
