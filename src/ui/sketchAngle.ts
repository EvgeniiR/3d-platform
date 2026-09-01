/**
 * Geometry of the «Пометка угла» mark: the arcs a textbook draws inside a corner, the
 * little square it draws instead for a right angle, and where the caption sits.
 *
 * Pure arithmetic and no markup, like `sketchCloud.ts` and `sketchStroke.ts` beside it.
 * The things worth being sure of here are all numbers a rendering test cannot see: an arc
 * that sweeps the wrong way round the vertex (through the reflex angle, across the rest of
 * the drawing), a mark drawn bigger than the rays it is marking, a caption that lands on
 * the wrong side of the corner.
 *
 * Everything here works in the **SVG** coordinates the artwork draws in — y already
 * flipped — because that is where an arc's sweep direction has to be decided and it is
 * decided once, here, rather than by each caller.
 */

type Pt2 = [number, number];

/** How far along the shorter ray the mark is allowed to reach: past this it stops marking the corner and starts hiding it. */
const MAX_REACH = 0.38;

/** Each further concentric arc steps out by this much, enough to read as separate strokes at any zoom. */
const ARC_SPACING = 1.3;

/** The right-angle square's own side, relative to the arc radius — a touch smaller, so the two marks read as the same size. */
const SQUARE_SIDE = 0.78;

/** How far out along the bisector the caption sits, relative to the outermost arc. */
const LABEL_REACH = 1.45;

export interface SketchAngleMark {
  /** One `d` per concentric arc, innermost first — empty while `square` is set. */
  arcs: string[];
  /** The radius of each of those arcs, in the same order — what a hit test needs, and what a path string will not give back. */
  radii: number[];
  /** The three corners of the right-angle square, or `null` when the mark is arcs. */
  square: Pt2[] | null;
  /** Where the caption goes, on the bisector, outside the mark. */
  labelAt: Pt2;
  /** Parameterisation of every circular arc, used by hit and marquee geometry. */
  arcStartAngle: number;
  arcSweep: number;
}

function angleOnSweep(angle: number, start: number, sweep: number, epsilon = 1e-9): boolean {
  const positive = (value: number): number => ((value % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return sweep >= 0
    ? positive(angle - start) <= sweep + epsilon
    : positive(start - angle) <= -sweep + epsilon;
}

/**
 * The mark at `vertex` between the rays to `a` and to `b` — `null` when there is no corner
 * to mark, which is either ray having no length at all.
 *
 * The arc always sweeps the *lesser* of the two angles at the vertex: a corner is the side
 * the two rays enclose, and an arc taking the long way round would swing across the rest of
 * the drawing. `radius` is the size the mark would like to be, cut down to a fraction of
 * the shorter ray so the mark never outgrows the very corner it points at — a short ray
 * with a full-sized arc across it reads as a circle stuck on the end of a line.
 */
export function angleMark(
  vertex: Pt2,
  a: Pt2,
  b: Pt2,
  radius: number,
  { arcs = 1, square = false }: { arcs?: number; square?: boolean } = {},
): SketchAngleMark | null {
  const toA: Pt2 = [a[0] - vertex[0], a[1] - vertex[1]];
  const toB: Pt2 = [b[0] - vertex[0], b[1] - vertex[1]];
  const lengthA = Math.hypot(toA[0], toA[1]);
  const lengthB = Math.hypot(toB[0], toB[1]);
  if (lengthA < 1e-9 || lengthB < 1e-9) return null;
  const ua: Pt2 = [toA[0] / lengthA, toA[1] / lengthA];
  const ub: Pt2 = [toB[0] / lengthB, toB[1] / lengthB];

  const count = square ? 1 : Math.max(1, Math.min(3, Math.round(arcs)));
  const outermost = square ? SQUARE_SIDE * Math.SQRT2 : ARC_SPACING ** (count - 1);
  const reach = Math.min(radius, (MAX_REACH * Math.min(lengthA, lengthB)) / outermost);

  // The bisector, and — when the two rays are opposite (a straight angle, whose bisector is
  // undefined) — the perpendicular to them, which is where a straight angle's mark belongs.
  let bisector: Pt2 = [ua[0] + ub[0], ua[1] + ub[1]];
  const bisectorLength = Math.hypot(bisector[0], bisector[1]);
  bisector = bisectorLength < 1e-9 ? [-ua[1], ua[0]] : [bisector[0] / bisectorLength, bisector[1] / bisectorLength];

  const at = (u: Pt2, r: number): Pt2 => [vertex[0] + u[0] * r, vertex[1] + u[1] * r];
  const arcStartAngle = Math.atan2(ua[1], ua[0]);
  const cross = ua[0] * ub[1] - ua[1] * ub[0];
  const dot = ua[0] * ub[0] + ua[1] * ub[1];
  const arcSweep = Math.abs(cross) < 1e-12 && dot < 0 ? -Math.PI : Math.atan2(cross, dot);

  if (square) {
    const side = reach * SQUARE_SIDE;
    return {
      arcs: [],
      radii: [],
      square: [
        at(ua, side),
        [vertex[0] + ua[0] * side + ub[0] * side, vertex[1] + ua[1] * side + ub[1] * side],
        at(ub, side),
      ],
      labelAt: at(bisector, side * Math.SQRT2 * LABEL_REACH),
      arcStartAngle,
      arcSweep,
    };
  }

  // In SVG's y-down space a positive cross product turns clockwise on screen, which is
  // exactly what sweep-flag 1 draws; the large-arc flag stays 0 so the lesser angle is the
  // one swept, whichever way round the two rays were given.
  const sweep = ua[0] * ub[1] - ua[1] * ub[0] > 0 ? 1 : 0;
  const paths: string[] = [];
  const radii: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const r = reach * ARC_SPACING ** index;
    radii.push(r);
    const from = at(ua, r);
    const to = at(ub, r);
    paths.push(`M ${from[0]} ${from[1]} A ${r} ${r} 0 0 ${sweep} ${to[0]} ${to[1]}`);
  }
  return {
    arcs: paths,
    radii,
    square: null,
    labelAt: at(bisector, reach * ARC_SPACING ** (count - 1) * LABEL_REACH),
    arcStartAngle,
    arcSweep,
  };
}

/** Distance from `p` to the segment `a`–`b`. */
function toSegment(p: Pt2, a: Pt2, b: Pt2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1e-18) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/**
 * Whether `p` lands on the mark itself — the stroke a teacher can see, not the whole corner
 * behind it. An angle mark is a thin arc (or a small square) drawn over the two lines that
 * form the corner, and those lines are pickable in their own right; a hit test covering the
 * whole wedge would quietly take every click near the vertex away from them.
 *
 * For arcs that means within `tolerance` of one of the arcs' own radii *and* inside the
 * wedge the arc actually spans — a ring is a full circle, and the three quarters of it the
 * mark does not draw must not be clickable. Everything is in the caller's own coordinates:
 * pass screen positions and a screen tolerance to pick, drawing positions to draw.
 */
export function angleMarkHit(
  vertex: Pt2,
  a: Pt2,
  b: Pt2,
  radius: number,
  options: { arcs?: number; square?: boolean },
  p: Pt2,
  tolerance: number,
): boolean {
  const mark = angleMark(vertex, a, b, radius, options);
  if (!mark) return false;
  if (mark.square) {
    return toSegment(p, mark.square[0], mark.square[1]) <= tolerance
      || toSegment(p, mark.square[1], mark.square[2]) <= tolerance;
  }
  const reach = Math.hypot(p[0] - vertex[0], p[1] - vertex[1]);
  if (reach < 1e-9) return false;
  const onSomeArc = mark.radii.some((r) => Math.abs(reach - r) <= tolerance);
  if (!onSomeArc) return false;
  return angleOnSweep(Math.atan2(p[1] - vertex[1], p[0] - vertex[0]), mark.arcStartAngle, mark.arcSweep);
}

export interface SketchAngleRect { minX: number; minY: number; maxX: number; maxY: number }

function pointInAngleRect(point: Pt2, rect: SketchAngleRect): boolean {
  return point[0] >= rect.minX && point[0] <= rect.maxX && point[1] >= rect.minY && point[1] <= rect.maxY;
}

function segmentIntersectsAngleRect(a: Pt2, b: Pt2, rect: SketchAngleRect): boolean {
  if (pointInAngleRect(a, rect) || pointInAngleRect(b, rect)) return true;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let low = 0;
  let high = 1;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const ratio = q / p;
    if (p < 0) low = Math.max(low, ratio);
    else high = Math.min(high, ratio);
    return low <= high;
  };
  return clip(-dx, a[0] - rect.minX)
    && clip(dx, rect.maxX - a[0])
    && clip(-dy, a[1] - rect.minY)
    && clip(dy, rect.maxY - a[1]);
}

/** Whether a marquee touches the visible arc/square itself, never merely a defining ray. */
export function angleMarkIntersectsRect(
  vertex: Pt2,
  a: Pt2,
  b: Pt2,
  radius: number,
  options: { arcs?: number; square?: boolean },
  rect: SketchAngleRect,
): boolean {
  const mark = angleMark(vertex, a, b, radius, options);
  if (!mark) return false;
  if (mark.square) {
    return segmentIntersectsAngleRect(mark.square[0], mark.square[1], rect)
      || segmentIntersectsAngleRect(mark.square[1], mark.square[2], rect);
  }
  const onArc = (point: Pt2): boolean => angleOnSweep(
    Math.atan2(point[1] - vertex[1], point[0] - vertex[0]),
    mark.arcStartAngle,
    mark.arcSweep,
  );
  const offer = (point: Pt2): boolean => pointInAngleRect(point, rect) && onArc(point);
  for (const arcRadius of mark.radii) {
    const endAngle = mark.arcStartAngle + mark.arcSweep;
    if (pointInAngleRect([
      vertex[0] + arcRadius * Math.cos(mark.arcStartAngle),
      vertex[1] + arcRadius * Math.sin(mark.arcStartAngle),
    ], rect) || pointInAngleRect([
      vertex[0] + arcRadius * Math.cos(endAngle),
      vertex[1] + arcRadius * Math.sin(endAngle),
    ], rect)) return true;
    for (const x of [rect.minX, rect.maxX]) {
      const remaining = arcRadius * arcRadius - (x - vertex[0]) ** 2;
      if (remaining < -1e-12) continue;
      const root = Math.sqrt(Math.max(0, remaining));
      if (offer([x, vertex[1] - root]) || offer([x, vertex[1] + root])) return true;
    }
    for (const y of [rect.minY, rect.maxY]) {
      const remaining = arcRadius * arcRadius - (y - vertex[1]) ** 2;
      if (remaining < -1e-12) continue;
      const root = Math.sqrt(Math.max(0, remaining));
      if (offer([vertex[0] - root, y]) || offer([vertex[0] + root, y])) return true;
    }
  }
  return false;
}