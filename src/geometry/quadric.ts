/**
 * Round solids in ordinary numbers: where a ray meets them, what they hide, what their
 * outline is.
 *
 * This is the counterpart of `visible.ts` for smooth surfaces. A convex polyhedron is an
 * intersection of half-spaces, so its visibility is decided by linear algebra alone. A
 * cylinder, a cone and a sphere are quadrics, so the same questions become quadratic
 * equations — but the answers keep the same shape, and the drawing needs them to: a
 * generatrix that is dashed on the projection must be dashed in the scene beside it.
 *
 * Two facts drive everything here. A solid is convex, so a line meets it in one span,
 * which is why `solidSpan` may return a single pair. And the surface normal of a cylinder
 * or a cone is constant along a ruling, so a ruling is either wholly on the silhouette or
 * wholly off it — that is what makes the outline of a round solid two straight segments
 * plus circles, and never a curve that has to be sampled.
 *
 * The module knows about neither three.js nor React, only numbers.
 */

import { circleFrame } from './circle';
import { add, cross, dot, EPS, length, reject, scale, sub, unit, type Eye, type Vec } from './vec';

/** A round solid as the drawing sees it: numbers, not the exact model. */
export type Solid =
  | { kind: 'cylinder'; base: Vec; top: Vec; radius: number }
  | { kind: 'cone'; base: Vec; apex: Vec; radius: number }
  /** A cone cut by a plane parallel to its base: `radius` is the lower base's, `topRadius` the smaller upper one's. */
  | { kind: 'frustum'; base: Vec; top: Vec; radius: number; topRadius: number }
  | { kind: 'sphere'; center: Vec; radius: number };

/** A circle in space: a base of a solid, or the silhouette of a sphere. */
export interface SolidCircle {
  center: Vec;
  normal: Vec;
  radius: number;
}

/** Half-open lower and upper bound of a parameter range; either end may be infinite. */
type Range = [number, number];

const WHOLE: Range = [-Infinity, Infinity];

/**
 * The tip of a cone and the rim of a cap are exact zeros of the equations below, so a
 * cut placed there would land on 0 or 1 and produce an empty span for the caller. Cuts
 * are kept strictly inside the segment with this margin, well under drawing accuracy.
 */
const CUT_MARGIN = 1e-9;

/**
 * Real roots of `a·t² + b·t + c`, sorted.
 *
 * The degree drops when the leading term is negligible against the others — a ray along
 * the axis of a cylinder, a ray along a generatrix of a cone — and then the equation is
 * genuinely linear, not an ill-conditioned quadratic. The surviving quadratic is solved
 * through the larger root first, because the textbook formula loses the small root to
 * cancellation exactly when the ray grazes the surface.
 */
function realRoots(a: number, b: number, c: number): number[] {
  const size = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  if (size === 0) return [];
  const tol = EPS * size;
  if (Math.abs(a) <= tol) return Math.abs(b) <= tol ? [] : [-c / b];

  const discriminant = b * b - 4 * a * c;
  // A tangent line has a double root, and reporting it as a crossing would make a solid
  // hide the point it merely touches. Treated as a miss, as the contract allows.
  if (discriminant <= 0) return [];
  const root = Math.sqrt(discriminant);
  const helper = -0.5 * (b + (b >= 0 ? root : -root));
  const first = helper / a;
  const second = helper !== 0 ? c / helper : -b / a - first;
  return first <= second ? [first, second] : [second, first];
}

/** The set where `a·t² + b·t + c ≥ 0`: a whole line, one range, or two rays. */
function nonNegativeRange(a: number, b: number, c: number): Range[] {
  const size = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  const tol = EPS * size;
  if (size === 0 || Math.abs(a) <= tol) {
    if (Math.abs(b) <= tol) return c >= -tol ? [WHOLE] : [];
    const root = -c / b;
    return b > 0 ? [[root, Infinity]] : [[-Infinity, root]];
  }
  const roots = realRoots(a, b, c);
  if (roots.length < 2) return a > 0 ? [WHOLE] : [];
  return a > 0
    ? [
        [-Infinity, roots[0]],
        [roots[1], Infinity],
      ]
    : [[roots[0], roots[1]]];
}

/** Where `start + t·slope` stays between `lo` and `hi` — the caps of a cylinder or cone. */
function slabRange(start: number, slope: number, lo: number, hi: number, slopeTol: number): Range | null {
  if (Math.abs(slope) <= slopeTol) {
    return start >= lo - EPS && start <= hi + EPS ? WHOLE : null;
  }
  const first = (lo - start) / slope;
  const second = (hi - start) / slope;
  return first <= second ? [first, second] : [second, first];
}

function overlap(a: Range, b: Range): Range | null {
  const lo = Math.max(a[0], b[0]);
  const hi = Math.min(a[1], b[1]);
  return lo <= hi ? [lo, hi] : null;
}

/** The one bounded piece a convex body can leave on a line, or null if nothing is left. */
function boundedPiece(pieces: readonly Range[], slab: Range): [number, number] | null {
  let best: Range | null = null;
  for (const piece of pieces) {
    const cut = overlap(piece, slab);
    if (!cut) continue;
    // Two rays survive only when the line runs through the apex of a cone, where both
    // nappes meet the slab; the longer piece is the one inside the solid.
    if (!best || cut[1] - cut[0] > best[1] - best[0]) best = cut;
  }
  if (!best) return null;
  const [enter, leave] = best;
  if (!Number.isFinite(enter) || !Number.isFinite(leave) || leave - enter <= 0) return null;
  return [enter, leave];
}

/**
 * The axis of a cylinder, a cone or a frustum: unit direction from the base, and the height.
 *
 * `reach` is how far from the base the lateral surface closes: the height of a cone, the height of the
 * whole cone a frustum is cut from, and infinite for a cylinder. Every cone-like formula below reads the
 * radius at a distance `along` as `radius · (1 − along / reach)`, so a frustum needs no formulas of its own.
 */
function solidAxis(solid: Solid): { origin: Vec; direction: Vec; height: number; reach: number } | null {
  if (solid.kind === 'sphere') return null;
  const far = solid.kind === 'cone' ? solid.apex : solid.top;
  const span = sub(far, solid.base);
  const direction = unit(span);
  if (!direction) return null;
  const height = length(span);
  const reach =
    solid.kind === 'cylinder'
      ? Infinity
      : solid.kind === 'frustum'
        ? (height * solid.radius) / Math.max(solid.radius - solid.topRadius, EPS * solid.radius)
        : height;
  return { origin: solid.base, direction, height, reach };
}

/** The radius of the lateral surface at distance `along` from the base, clamped to the solid. */
function radiusAt(solid: Exclude<Solid, { kind: 'sphere' }>, axis: NonNullable<ReturnType<typeof solidAxis>>, along: number): number {
  return solid.radius * (1 - Math.min(Math.max(along, 0), axis.height) / axis.reach);
}

/**
 * Whether a point lies in the solid, within `tolerance` (a point on the surface is inside).
 * A containment test for a drawing decision (D-003), never a mathematical statement.
 */
export function solidContains(solid: Solid, at: Vec, tolerance: number): boolean {
  if (solid.kind === 'sphere') {
    const reach = solid.radius + tolerance;
    const offset = sub(at, solid.center);
    return dot(offset, offset) <= reach * reach;
  }
  const axis = solidAxis(solid);
  if (!axis) return false;
  const offset = sub(at, axis.origin);
  const along = dot(offset, axis.direction);
  if (along < -tolerance || along > axis.height + tolerance) return false;
  const across = length(reject(offset, axis.direction));
  return across <= radiusAt(solid, axis, along) + tolerance;
}

/**
 * How far a point lies outside the solid: at most zero inside, the larger the farther out. The
 * distance across the axis past the slanted side of a cone is measured in the axial plane, as
 * the rest of this module does, not along the normal.
 */
function outsideBy(solid: Solid, at: Vec, axis: ReturnType<typeof solidAxis>): number {
  if (solid.kind === 'sphere') return length(sub(at, solid.center)) - solid.radius;
  if (!axis) return Infinity;
  const offset = sub(at, axis.origin);
  const along = dot(offset, axis.direction);
  const across = length(reject(offset, axis.direction));
  return Math.max(-along, along - axis.height, across - radiusAt(solid, axis, along));
}

/** Distance from a point to a segment in the plane. */
function distanceToSegment2(p: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const share = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - a[0] - share * dx, p[1] - a[1] - share * dy);
}

/**
 * The largest value of `value` on a circle: a coarse sweep finds each local peak and golden-section
 * search sharpens it, so a circle that only touches the surface is not mistaken for one that crosses it.
 */
function maxOnCircle(circle: SolidCircle, value: (at: Vec) => number): number {
  const frame = circleFrame(circle.normal);
  if (!frame || circle.radius <= 0) return value(circle.center);
  const at = (angle: number): number =>
    value(add(circle.center, add(scale(frame.u, circle.radius * Math.cos(angle)), scale(frame.w, circle.radius * Math.sin(angle)))));
  const steps = 360;
  const step = (2 * Math.PI) / steps;
  const samples = Array.from({ length: steps }, (_, index) => at(index * step));
  let best = Math.max(...samples);
  const golden = (Math.sqrt(5) - 1) / 2;
  for (let index = 0; index < steps; index += 1) {
    const here = samples[index];
    if (here < samples[(index + steps - 1) % steps] || here < samples[(index + 1) % steps]) continue;
    let lo = (index - 1) * step;
    let hi = (index + 1) * step;
    for (let round = 0; round < 40; round += 1) {
      const left = hi - golden * (hi - lo);
      const right = lo + golden * (hi - lo);
      if (at(left) < at(right)) lo = left;
      else hi = right;
    }
    best = Math.max(best, at((lo + hi) / 2));
  }
  return best;
}

/**
 * Whether the round solid `inner` lies in the convex round solid `outer`, within `tolerance` (a surface
 * resting on the other counts as inside). A drawing decision (D-003), never a mathematical statement.
 *
 * A sphere is tested from its centre and radius. A cylinder or a cone is the hull of its rim circles and
 * its apex, and `outer` is convex, so it is inside when those are.
 */
export function solidWithinSolid(outer: Solid, inner: Solid, tolerance: number): boolean {
  if (outer.radius <= EPS || inner.radius <= EPS) return false;
  const axis = solidAxis(outer);
  if (outer.kind !== 'sphere' && (!axis || axis.height < EPS)) return false;

  if (inner.kind === 'sphere') {
    if (outer.kind === 'sphere') return length(sub(inner.center, outer.center)) + inner.radius <= outer.radius + tolerance;
    const offset = sub(inner.center, axis!.origin);
    const along = dot(offset, axis!.direction);
    const across = length(reject(offset, axis!.direction));
    if (along < inner.radius - tolerance) return false;
    if (outer.kind === 'cylinder')
      return along <= axis!.height - inner.radius + tolerance && across + inner.radius <= outer.radius + tolerance;
    // A cone or a frustum: the centre is in it, and no nearer to the slanted side than the radius. The nearest
    // point of that side lies on the generator segment of the half-plane through the axis and the centre; a
    // frustum also keeps clear of its upper cap.
    if (outsideBy(outer, inner.center, axis) > tolerance) return false;
    if (outer.kind === 'frustum' && along > axis!.height - inner.radius + tolerance) return false;
    return (
      distanceToSegment2([along, across], [0, outer.radius], [axis!.height, radiusAt(outer, axis!, axis!.height)]) >=
      inner.radius - tolerance
    );
  }

  const innerAxis = solidAxis(inner);
  if (!innerAxis || innerAxis.height < EPS) return false;
  const apex = inner.kind === 'cone' ? inner.apex : null;
  if (apex && outsideBy(outer, apex, axis) > tolerance) return false;
  return solidCircles(inner).every((circle) => maxOnCircle(circle, (at) => outsideBy(outer, at, axis)) <= tolerance);
}

/** The piece of the line `from + t·direction` that lies inside the solid, or null. */
export function solidSpan(solid: Solid, from: Vec, direction: Vec): [number, number] | null {
  const reach = length(direction);
  if (reach < EPS || solid.radius <= EPS) return null;

  if (solid.kind === 'sphere') {
    const offset = sub(from, solid.center);
    const roots = realRoots(dot(direction, direction), 2 * dot(offset, direction), dot(offset, offset) - solid.radius * solid.radius);
    return roots.length < 2 || roots[1] - roots[0] <= 0 ? null : [roots[0], roots[1]];
  }

  const axis = solidAxis(solid);
  if (!axis || axis.height < EPS) return null;
  const slopeTol = EPS * reach;

  if (solid.kind === 'cylinder') {
    const offset = sub(from, axis.origin);
    const slab = slabRange(dot(offset, axis.direction), dot(direction, axis.direction), 0, axis.height, slopeTol);
    if (!slab) return null;
    // Inside the infinite tube the distance to the axis stays below the radius, and that
    // distance is measured on the components across the axis alone.
    const across = reject(offset, axis.direction);
    const step = reject(direction, axis.direction);
    const tube = nonNegativeRange(-dot(step, step), -2 * dot(across, step), solid.radius * solid.radius - dot(across, across));
    return boundedPiece(tube, slab);
  }

  // The apex is the natural origin for a cone: the surface is the set of points whose
  // angle to the axis is fixed, and the equation of that angle is centred there. A frustum is
  // the part of its whole cone between two planes, so it uses the whole cone's apex and the
  // slab between its two caps.
  const toBase = scale(axis.direction, -1);
  const offset = sub(from, add(solid.base, scale(axis.direction, axis.reach)));
  const taper = solid.radius / axis.reach;
  const widen = 1 + taper * taper;
  const depth = dot(offset, toBase);
  const step = dot(direction, toBase);
  // Only the nappe that carries the base is the solid: `depth ≥ 0` throws away the mirror
  // nappe beyond the apex, which the equation of the angle cannot tell from this one.
  const slab = slabRange(depth, step, axis.reach - axis.height, axis.reach, slopeTol);
  if (!slab) return null;
  const inside = nonNegativeRange(
    widen * step * step - dot(direction, direction),
    2 * (widen * depth * step - dot(offset, direction)),
    widen * depth * depth - dot(offset, offset),
  );
  return boundedPiece(inside, slab);
}

/**
 * Is the point `at` hidden behind this solid from this eye?
 *
 * The path from the eye is cut by the solid exactly on its span, so the question is
 * whether that span reaches the point. The far end keeps the small gap `visible.ts` uses:
 * a point on the near surface touches the solid only in itself and stays visible, and
 * without the gap ordinary rounding would let the surface hide the point lying on it.
 */
export function occludedBySolid(solid: Solid, eye: Eye, at: Vec): boolean {
  if (eye.kind === 'point') {
    const direction = sub(at, eye.at);
    if (length(direction) < EPS) return false;
    const span = solidSpan(solid, eye.at, direction);
    if (!span) return false;
    // t runs from the camera (0) to the point (1); what lies behind the camera is not on
    // the path, hence the clamp at zero.
    const enter = Math.max(span[0], 0);
    const leave = Math.min(span[1], 1 - 1e-7);
    return enter <= leave + EPS;
  }

  // For a parallel eye the viewer sits at infinity against the direction of view, so the
  // path arriving at the point is the whole ray t < 0 on the line at + t·direction.
  const direction = unit(eye.direction);
  if (!direction) return false;
  const span = solidSpan(solid, at, direction);
  if (!span) return false;
  return span[0] <= Math.min(span[1], -1e-7) + EPS;
}

/**
 * A point of the solid's **own** surface: whether it is visible or hidden by the same solid.
 *
 * For a sphere the general occlusion test is degenerate here: the ray from the eye touches
 * the sphere exactly at this point, and which side it passed on is decided by rounding. When
 * looking along the equator's axis the whole equator becomes tangent at once — and it used to
 * be declared hidden entirely, so the dashes lay over the solid outline and no solid line
 * was left at all.
 *
 * The sign of the normal answers the same question exactly: a point of the front hemisphere
 * is visible, of the back one hidden, and where the normal is perpendicular to the line of
 * sight the point belongs to the silhouette and counts as visible. The latter is not a
 * concession to a tolerance but the essence of the matter: the silhouette is the outline of
 * the solid, and it is drawn with a solid line.
 *
 * For a cylinder and a cone the own surface does not degenerate this way — the base circle
 * lies in a plane, not on a curvature — and the general test remains for them.
 */
export function hiddenOnOwnSurface(solid: Solid, eye: Eye, at: Vec): boolean {
  const toEye = eye.kind === 'point' ? sub(eye.at, at) : scale(unit(eye.direction) ?? [0, 0, 0], -1);
  const distance = length(toEye);
  if (distance < EPS) return false;
  const faces = ownSurfaceNormals(solid, at);
  if (faces.length === 0) return occludedBySolid(solid, eye, at);
  // A point of a convex solid is visible if at least one surface it belongs to faces the eye.
  // A point of a base circle has two — the base itself and the lateral surface — and on the edge
  // between them the ordinary occlusion test degenerates exactly as on a sphere.
  return !faces.some((normal) => {
    const outward = length(normal);
    return outward > EPS && dot(normal, toEye) / (outward * distance) > -1e-6;
  });
}

/**
 * Normals of the solid's surfaces that the point belongs to.
 *
 * A sphere has one. A point of a base circle has two: the base plane and the lateral
 * surface — the point lies on the edge between them. The normal of a cone's lateral surface
 * is tilted toward the apex: `h·u + r·a` is perpendicular to the generatrix `h·a − r·u`.
 */
function ownSurfaceNormals(solid: Solid, at: Vec): Vec[] {
  if (solid.kind === 'sphere') return [sub(at, solid.center)];
  const axis = solidAxis(solid);
  if (!axis) return [];
  const offset = sub(at, axis.origin);
  const along = dot(offset, axis.direction);
  const radial = sub(offset, scale(axis.direction, along));
  const outward = unit(radial);
  // Only base circles are checked: the drawing does not cover the lateral surface of the solid
  // with lines, so the question of its visibility does not arise.
  if (!outward || Math.abs(length(radial) - radiusAt(solid, axis, along)) > 1e-6 * Math.max(1, solid.radius)) return [];
  // The same tilt for a cone and a frustum: it depends on the whole cone's height and the lower radius alone.
  const lateral = solid.kind === 'cylinder' ? outward : add(scale(outward, axis.reach), scale(axis.direction, solid.radius));
  if (Math.abs(along) < 1e-6 * Math.max(1, axis.height)) {
    return [scale(axis.direction, -1), lateral];
  }
  if (Math.abs(along - axis.height) < 1e-6 * Math.max(1, axis.height)) {
    return [axis.direction, lateral];
  }
  return [];
}

/** Circles that belong to the solid itself: two for a cylinder or a frustum, one for a cone, none for a sphere. */
export function solidCircles(solid: Solid): SolidCircle[] {
  if (solid.radius <= EPS || solid.kind === 'sphere') return [];
  const axis = solidAxis(solid);
  if (!axis || axis.height < EPS) return [];
  const circles: SolidCircle[] = [{ center: solid.base, normal: axis.direction, radius: solid.radius }];
  if (solid.kind === 'cylinder') {
    circles.push({ center: solid.top, normal: axis.direction, radius: solid.radius });
  } else if (solid.kind === 'frustum') {
    circles.push({ center: solid.top, normal: axis.direction, radius: solid.topRadius });
  }
  return circles;
}

/**
 * The equator of a sphere — a great circle in the horizontal plane through its centre.
 *
 * It is not part of the solid but a way of depicting it. The outline of a sphere from any
 * side is a circle, and the outline alone reads as a flat disc always turned to the viewer:
 * it simply is a circle, there is nothing to argue about. Volume is given by a second line
 * that has a direction: half of the equator goes behind the sphere and is drawn dashed, and
 * the eye sees the sphere by it. This is how a sphere is drawn in a textbook, and for
 * exactly this reason.
 *
 * The plane is chosen horizontal: in a coordinate problem z is the height, and the equator
 * lies in the same plane as the base of a cylinder standing beside it. No meridian is added —
 * there is nothing to choose its plane by, any plane through the centre will do, and the
 * line would be arbitrary.
 *
 * Returns `null` when looking almost along the equator's axis. The projection of the equator
 * is an ellipse with semi-minor axis `r·|cos θ|`, where θ is the angle between the line of
 * sight and the normal of its plane; at `|cos θ| > 0.98` the ellipse differs from the outline
 * itself by less than two percent of the radius. Such a line adds nothing, while its far
 * half — and from this side the whole of it goes behind the sphere — lies dashed over the
 * solid outline and reads as a drawing error rather than as geometry. For a viewer looking
 * from above, the outline has already said everything about the sphere.
 */
const EQUATOR_EDGE_ON = 0.98;

export function sphereEquator(solid: Solid, eye: Eye): SolidCircle | null {
  if (solid.kind !== 'sphere' || solid.radius <= EPS) return null;
  const view = eye.kind === 'point' ? unit(sub(solid.center, eye.at)) : unit(eye.direction);
  if (!view) return null;
  if (Math.abs(view[2]) > EQUATOR_EDGE_ON) return null;
  return { center: solid.center, normal: [0, 0, 1], radius: solid.radius };
}

/**
 * The outline that depends on where you look from.
 *
 * For a cylinder, a cone and a frustum the outline is two straight generatrices. The normal along a
 * ruling never turns, so the whole ruling faces the eye edge-on at once, and the touching
 * rulings are found in the base plane: the two tangents drawn to the base circle from the
 * eye, projected into that plane through the apex. Writing that condition as `u·q = level`
 * covers both solids and both kinds of eye — a cylinder is a cone whose apex went to
 * infinity, and a parallel eye is the limit of a point eye receding along the view.
 */
export function solidSilhouette(solid: Solid, eye: Eye): { segments: [Vec, Vec][]; circles: SolidCircle[] } {
  const empty = { segments: [] as [Vec, Vec][], circles: [] as SolidCircle[] };
  if (solid.radius <= EPS) return empty;

  if (solid.kind === 'sphere') {
    if (eye.kind === 'parallel') {
      const direction = unit(eye.direction);
      if (!direction) return empty;
      return {
        segments: [],
        circles: [{ center: solid.center, normal: direction, radius: solid.radius }],
      };
    }
    const toEye = sub(eye.at, solid.center);
    const distance = length(toEye);
    // An eye inside or on the sphere sees no outline; the formulas below would give NaN.
    if (distance <= solid.radius + EPS) return empty;
    const normal = scale(toEye, 1 / distance);
    const radius = solid.radius;
    return {
      segments: [],
      circles: [
        {
          center: add(solid.center, scale(normal, (radius * radius) / distance)),
          normal,
          radius: (radius * Math.sqrt(distance * distance - radius * radius)) / distance,
        },
      ],
    };
  }

  const axis = solidAxis(solid);
  if (!axis || axis.height < EPS) return empty;

  let across: Vec;
  let level: number;
  if (eye.kind === 'point') {
    const toEye = sub(eye.at, solid.base);
    across = reject(toEye, axis.direction);
    level = solid.kind === 'cylinder' ? solid.radius : (solid.radius * (axis.reach - dot(axis.direction, toEye))) / axis.reach;
  } else {
    const view = unit(eye.direction);
    if (!view) return empty;
    // The eye lies against the view, so its in-plane offset points the other way; the
    // level is the same expression with the height of a receding eye divided out.
    across = scale(reject(view, axis.direction), -1);
    level = solid.kind === 'cylinder' ? 0 : (solid.radius * dot(axis.direction, view)) / axis.reach;
  }

  const reach = length(across);
  // The eye is inside the solid, or inside the cone continued past its base, or exactly on
  // the surface: no two distinct tangents exist and the outline is a circle already listed.
  if (reach <= Math.abs(level) + EPS) return empty;
  const alongEye = scale(across, 1 / reach);
  const aside = cross(axis.direction, alongEye);
  const cosine = level / reach;
  const sine = Math.sqrt(Math.max(0, 1 - cosine * cosine));

  const segments: [Vec, Vec][] = [];
  for (const side of [1, -1]) {
    const touch = add(scale(alongEye, cosine), scale(aside, side * sine));
    const foot = add(solid.base, scale(touch, solid.radius));
    // The ruling ends where the surface does: at the apex of a cone, above the foot of a cylinder, on the upper rim of a frustum.
    const end =
      solid.kind === 'cone'
        ? solid.apex
        : solid.kind === 'frustum'
          ? add(solid.top, scale(touch, solid.topRadius))
          : add(foot, scale(axis.direction, axis.height));
    segments.push([foot, end]);
  }
  return { segments, circles: [] };
}

/** Where the line crosses the plane of a circle — the boundary left when its shadow flattens. */
function planeCuts(circle: SolidCircle, normal: Vec, from: Vec, direction: Vec): number[] {
  const slope = dot(normal, direction);
  if (Math.abs(slope) < EPS) return [];
  return [dot(normal, sub(circle.center, from)) / slope];
}

/**
 * Where the line crosses the shadow of a circle.
 *
 * The shadow is the surface swept by the rays that graze the circle: a cone from a point
 * eye, a cylinder from a parallel one. Instead of building that surface, the point on the
 * line is sent back along its own ray into the plane of the circle and asked how far from
 * the centre it lands — a condition that stays quadratic in t, so two crossings at most.
 */
function circleShadowCuts(circle: SolidCircle, eye: Eye, from: Vec, direction: Vec): number[] {
  const normal = unit(circle.normal);
  if (!normal || circle.radius <= EPS) return [];
  const radius = circle.radius;

  if (eye.kind === 'parallel') {
    const view = unit(eye.direction);
    if (!view) return [];
    const slant = dot(normal, view);
    // Looking along the plane of the circle: the shadow collapses into that plane, and all
    // that is left of the boundary is the plane itself.
    if (Math.abs(slant) < EPS) return planeCuts(circle, normal, from, direction);
    const startDepth = dot(normal, sub(from, circle.center)) / slant;
    const stepDepth = dot(normal, direction) / slant;
    const startOffset = sub(sub(from, circle.center), scale(view, startDepth));
    const stepOffset = sub(direction, scale(view, stepDepth));
    return realRoots(dot(stepOffset, stepOffset), 2 * dot(startOffset, stepOffset), dot(startOffset, startOffset) - radius * radius);
  }

  const eyeDepth = dot(normal, sub(eye.at, circle.center));
  // The eye lies in the plane of the circle: its shadow is a flat wedge inside that plane.
  if (Math.abs(eyeDepth) < EPS) return planeCuts(circle, normal, from, direction);
  const toEye = sub(eye.at, circle.center);
  const startDepth = dot(normal, sub(from, eye.at));
  const stepDepth = dot(normal, direction);
  // Cleared of the division by depth, the landing point is affine in t and the condition
  // "landed on the circle" becomes an ordinary quadratic.
  const startOffset = sub(scale(toEye, startDepth), scale(sub(from, eye.at), eyeDepth));
  const stepOffset = sub(scale(toEye, stepDepth), scale(direction, eyeDepth));
  const squared = radius * radius;
  return realRoots(
    dot(stepOffset, stepOffset) - squared * stepDepth * stepDepth,
    2 * (dot(startOffset, stepOffset) - squared * startDepth * stepDepth),
    dot(startOffset, startOffset) - squared * startDepth * startDepth,
  );
}

/**
 * Parameters t at which `from + t·direction` may change from visible to hidden.
 *
 * A superset is deliberate. The caller classifies every interval by its midpoint and
 * merges neighbours that agree, exactly as `splitByVisibility()` does for polyhedra, so a
 * cut too many costs nothing while a cut missing would leave a span half dashed. The
 * boundary of the shadow of a round solid is made of the surface itself, the plane through
 * the eye and each silhouette generatrix, and the shadow cone of each circle — the base
 * circles, which bound the shadow whenever the eye sees a cap, and the silhouette circle
 * of a sphere.
 */
export function silhouetteCuts(solid: Solid, eye: Eye, from: Vec, direction: Vec): number[] {
  if (length(direction) < EPS) return [];
  const cuts: number[] = [];
  const keep = (t: number) => {
    if (Number.isFinite(t) && t > CUT_MARGIN && t < 1 - CUT_MARGIN) cuts.push(t);
  };

  const span = solidSpan(solid, from, direction);
  if (span) {
    keep(span[0]);
    keep(span[1]);
  }

  const outline = solidSilhouette(solid, eye);
  for (const [start, end] of outline.segments) {
    const along = sub(end, start);
    const toEye = eye.kind === 'point' ? sub(eye.at, start) : eye.direction;
    const normal = unit(cross(along, toEye));
    if (!normal) continue;
    const slope = dot(normal, direction);
    if (Math.abs(slope) < EPS) continue;
    keep(dot(normal, sub(start, from)) / slope);
  }
  for (const circle of [...solidCircles(solid), ...outline.circles]) {
    for (const t of circleShadowCuts(circle, eye, from, direction)) keep(t);
  }

  cuts.sort((a, b) => a - b);
  return cuts.filter((value, index) => index === 0 || value - cuts[index - 1] > 1e-12);
}
