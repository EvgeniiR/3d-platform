import { tr } from '../i18n/messages';
/**
 * Where each step of a solution is looked at from — `SolutionStep.view`.
 *
 * A step owns its picture (D-060); the side the class looks at the picture from belongs to
 * it just as much. The school argument about a dihedral angle is read along its edge, where
 * both faces become rays and the linear angle stands in true size; a triangle is read face
 * on; a distance from a point to a plane is read with the plane edge-on, so that the
 * perpendicular is the only thing left at its true length.
 *
 * The view is a function of the task, not of the method that happens to explain it: every
 * rule below is one geometric situation, computed once per solution from the task's own
 * exact data, and it is handed to every step whose cues show that situation. Two steps
 * about the same thing therefore look from the same direction and the same side, whichever
 * method produced them — the geometric argument's cosine-rule step and the coordinate
 * argument's final step about one linear angle land on one drawing. The trace method is the
 * one solver whose steps each stand on a face of their own; it declares those views where it
 * builds the steps (`faceView`), and this pass leaves a declared view alone.
 *
 * What a step shows is read from its cues in exact arithmetic — a perpendicular is a zero
 * dot product, a parallel a zero cross product — never from a title or a step id: an id is
 * an identity for the reveal, and a title is Russian text.
 *
 * The direction is exact like every cue (D-003); the camera and the flat drawing normalise
 * it for the screen.
 */

import { footOnPlane, type Plane } from '../geometry/section';
import { displayName } from '../math/format';
import { radCmp, radDiv, radIsZero, radMul, radSign, radSub } from '../math/rad';
import { type V3, v3int, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vNeg, vScale, vSub } from '../math/vec3';
import type { Cue, GivenPlane, Pt, Solution, StepPlane, StepView, TaskKind } from './types';

/**
 * The side of the figure the class already looks from.
 *
 * A direction and its opposite show the same projection mirrored, so each view is turned
 * to one side by a single rule: the camera ends on the side of the opening isometric view
 * (`(0.95; −1.35; 0.85)` in the viewport, here in integers). The flight from the opening
 * view is then never longer than a quarter turn, the flat drawing is the picture the class
 * would see from there, and two steps that computed their directions in opposite senses
 * still agree. A direction exactly across that side falls to the next rule: from above,
 * then from the front, then from the right.
 */
const CAMERA_SIDES: readonly V3[] = [v3int(19, -27, 17), v3int(0, 0, 1), v3int(0, -1, 0), v3int(1, 0, 0)];

function fromCameraSide(direction: V3): V3 {
  for (const side of CAMERA_SIDES) {
    const sign = radSign(vDot(direction, side));
    // The camera stands at −direction: that point has to be on the side.
    if (sign !== 0) return sign > 0 ? vNeg(direction) : direction;
  }
  return direction;
}

/**
 * A look that shows the step without a plane in true shape: a line end-on through `aim`,
 * a plane edge-on.
 */
function lookAlong(direction: V3, along: string, aim: V3): StepView {
  return { direction: fromCameraSide(direction), along, aim, trueShape: false };
}

/**
 * A look across the plane of the step's figure: the figure is seen, and can be drawn, in
 * true shape. `aim` is given where the look also runs along a line the step has — the edge
 * of the dihedral angle whose linear angle this is. `name` says what lies in the plane,
 * `short` names the plane itself (`StepPlane`).
 */
export function lookAcross(direction: V3, along: string, through: V3, name: { full: string; short: string }, aim?: V3): StepView {
  return {
    direction: fromCameraSide(direction),
    along,
    ...(aim ? { aim } : {}),
    trueShape: true,
    plane: { through, name: name.full, short: name.short },
  };
}

/** The plane of a face, for the trace method's steps that each stand on one face. */
export function faceView(normal: V3, faceName: string, corner: V3): StepView {
  return lookAcross(normal, tr('на плоскость грани {{0}}', [faceName]), corner, { full: tr('грань {{0}}', [faceName]), short: faceName });
}

/** How the base list of the flat drawing names a step's plane: “step 4 · ∠ at AB”. */
export function stepPlaneLabel(number: number, plane: StepPlane): string {
  return tr('шаг {{0}} · {{1}}', [number, plane.short]);
}

// ─────────────────────────────── exact predicates ───────────────────────────────

const perpendicular = (u: V3, d: V3): boolean => radIsZero(vDot(u, d));
const parallel = (u: V3, d: V3): boolean => vIsZero(vCross(u, d));
/** `p` lies on the line through `a` with direction `d`. */
const onLine = (p: V3, a: V3, d: V3): boolean => parallel(vSub(p, a), d);
/** `p` lies in the plane through `a` with normal `n`. */
const inPlane = (p: V3, a: V3, n: V3): boolean => perpendicular(vSub(p, a), n);

function lineName(points: readonly Pt[]): string {
  return points.map((point) => displayName(point.name)).join('');
}

/** The strokes the cues draw: their segments and vectors, as pairs of ends. */
function strokes(cues: readonly Cue[]): [V3, V3][] {
  return cues.flatMap((cue): [V3, V3][] =>
    (cue.kind === 'segment' || cue.kind === 'vector') && !vEq(cue.from, cue.to) ? [[cue.from, cue.to]] : [],
  );
}

function nonDegenerate(points: readonly V3[]): boolean {
  if (points.length < 3) return false;
  return points.slice(2).some((p) => !vIsZero(vCross(vSub(points[1], points[0]), vSub(p, points[0]))));
}

/** A polygon cue lies in a plane perpendicular to `d`. */
function polygonAcross(points: readonly V3[], d: V3): boolean {
  return points.every((p) => perpendicular(vSub(p, points[0]), d));
}

/** An angle cue whose two arms both lie across `d` — the angle is seen in true size. */
function angleAcross(cue: Extract<Cue, { kind: 'angle' }>, d: V3): boolean {
  return perpendicular(vSub(cue.toward1, cue.at), d) && perpendicular(vSub(cue.toward2, cue.at), d);
}

/**
 * The figures a true-shape step promises to show undistorted: its angles and its polygons.
 * A single segment is not among them — the trace method draws the sides found on other
 * faces beside the face it stands on, and they are context, drawn as the projection draws
 * them.
 */
function figuresAcross(cues: readonly Cue[], d: V3): boolean {
  return cues.every((cue) => (cue.kind === 'angle' ? angleAcross(cue, d) : cue.kind === 'polygon' ? polygonAcross(cue.points, d) : true));
}

/**
 * Where the step draws an angle across `d`: the vertex of an angle cue, or the common start
 * of two non-parallel rays (the coordinate argument draws the two perpendiculars of a
 * dihedral angle as vectors from one point before it marks the angle between them).
 */
function angleVertex(cues: readonly Cue[], d: V3): V3 | null {
  for (const cue of cues) if (cue.kind === 'angle' && angleAcross(cue, d)) return cue.at;
  const rays = cues.flatMap((cue) =>
    cue.kind === 'vector' && !vEq(cue.from, cue.to) && perpendicular(vSub(cue.to, cue.from), d) ? [cue] : [],
  );
  for (const [index, one] of rays.entries()) {
    for (const other of rays.slice(index + 1)) {
      if (vEq(one.from, other.from) && !parallel(vSub(one.to, one.from), vSub(other.to, other.from))) return one.from;
    }
  }
  return null;
}

/**
 * Where the step draws a figure lying in the plane through `a` with normal `n`: a polygon
 * in it, two non-parallel strokes meeting at an endpoint, or a circle in it.
 */
function figureInPlane(cues: readonly Cue[], a: V3, n: V3): V3 | null {
  for (const cue of cues) {
    if (cue.kind === 'polygon' && nonDegenerate(cue.points) && cue.points.every((p) => inPlane(p, a, n))) return cue.points[0];
    if (cue.kind === 'circle' && inPlane(cue.center, a, n) && parallel(cue.normal, n)) return cue.center;
  }
  const lying = strokes(cues).filter(([from, to]) => inPlane(from, a, n) && inPlane(to, a, n));
  for (const [index, [from, to]] of lying.entries()) {
    if (
      lying
        .slice(index + 1)
        .some(([p, q]) => (vEq(from, p) || vEq(from, q) || vEq(to, p) || vEq(to, q)) && !parallel(vSub(to, from), vSub(q, p)))
    )
      return from;
  }
  return null;
}

// ───────────────────────────── the situations ─────────────────────────────

/** One geometric situation of a task: the view it is read from and the steps that show it. */
interface Situation {
  /** The view of a step that shows the situation, or null for a step that does not. */
  viewOf(cues: readonly Cue[]): StepView | null;
  /** The view of the concluding step when no step draws the situation: the answer is still read from there. */
  readonly conclusion?: StepView;
}

/**
 * An angle seen in true size across `d`: a dihedral angle, an angle between lines or planes.
 *
 * `aim` is a point of the line the look runs along, where the situation has one — the edge
 * of a dihedral angle, the line two planes share, a point of the plane a line meets — which
 * is then seen end-on, and the faces or the plane through it as lines. Two lines carried to
 * a common point have no such line: their angle faces the camera from anywhere.
 */
function angleSituation(d: V3, along: string, name: { full: string; short: string }, aim: V3 | null): Situation | null {
  if (vIsZero(d)) return null;
  return {
    viewOf(cues) {
      const vertex = angleVertex(cues, d);
      return vertex && figuresAcross(cues, d) ? lookAcross(d, along, vertex, name, aim ?? undefined) : null;
    },
  };
}

/**
 * A point of the line two planes share: the one nearest the origin, which solves both plane
 * equations and lies across their common direction. `null` where the quotient is not exact.
 */
function commonPoint(first: readonly Pt[], second: readonly Pt[]): V3 | null {
  const n1 = normalOf(first);
  const n2 = normalOf(second);
  const across = vCross(n1, n2);
  const d1 = vDot(n1, first[0].position);
  const d2 = vDot(n2, second[0].position);
  const n12 = vDot(n1, n2);
  const size = vLenSq(across);
  // Parallel planes share no line; their angle has no view either (`angleSituation`).
  if (radIsZero(size)) return null;
  const a = radDiv(radSub(radMul(d1, vLenSq(n2)), radMul(d2, n12)), size);
  const b = radDiv(radSub(radMul(d2, vLenSq(n1)), radMul(d1, n12)), size);
  return a && b ? vAdd(vScale(n1, a), vScale(n2, b)) : null;
}

/** Where a line meets a plane, or a point of the plane where that point is not exact. */
function meetingPoint(line: readonly Pt[], plane: readonly Pt[], given?: Plane): V3 {
  const n = given?.normal ?? normalOf(plane);
  const anchor = given?.point ?? plane[0].position;
  const [a1, a2] = line.map((point) => point.position);
  const slope = vDot(n, vSub(a2, a1));
  // A line parallel to the plane never meets it; the foot of one of its points will do.
  const t = radIsZero(slope) ? null : radDiv(vDot(n, vSub(anchor, a1)), slope);
  return t ? vAdd(a1, vScale(vSub(a2, a1), t)) : (footOnPlane(a1, { point: anchor, normal: n }) ?? anchor);
}

/** A plane figure seen face on: a triangle, a section. */
function planeSituation(points: readonly Pt[], along: string, name: { full: string; short: string }): Situation | null {
  const [p, q, r] = points.map((point) => point.position);
  return planeSituationOf(p, vCross(vSub(q, p), vSub(r, p)), along, name);
}

/** The same, for a plane given by a point and a normal. */
function planeSituationOf(p: V3, n: V3, along: string, name: { full: string; short: string }): Situation | null {
  if (vIsZero(n)) return null;
  return {
    viewOf(cues) {
      const through = figureInPlane(cues, p, n);
      return through && figuresAcross(cues, n) ? lookAcross(n, along, through, name) : null;
    },
  };
}

/** Normal of the plane through three points; zero when they are collinear. */
function normalOf(points: readonly Pt[]): V3 {
  const [p, q, r] = points.map((point) => point.position);
  return vCross(vSub(q, p), vSub(r, p));
}

function situationOf(kind: TaskKind, slots: Record<string, Pt[]>, planes: Readonly<Record<string, GivenPlane>>): Situation | null {
  switch (kind) {
    case 'dihedral-edge': {
      const [m, n] = slots.edge;
      const edge = lineName(slots.edge);
      return angleSituation(
        vSub(n.position, m.position),
        tr('вдоль ребра {{0}}', [edge]),
        { full: tr('линейный угол при ребре {{0}}', [edge]), short: tr('∠ при {{0}}', [edge]) },
        m.position,
      );
    }
    case 'angle-planes': {
      // The linear angle stands across the line both planes share; its direction is the
      // cross product of their normals, whichever points name that line in a proof.
      const short = `∠(${lineName(slots.plane1)}, ${lineName(slots.plane2)})`;
      return angleSituation(
        vCross(normalOf(slots.plane1), normalOf(slots.plane2)),
        tr('вдоль линии пересечения плоскостей'),
        { full: tr('линейный угол между плоскостями'), short },
        commonPoint(slots.plane1, slots.plane2),
      );
    }
    case 'angle-lines': {
      const [a1, a2] = slots.l1;
      const [b1, b2] = slots.l2;
      const first = lineName(slots.l1);
      const second = lineName(slots.l2);
      // Across both directions: carried to a common point, the lines span a plane
      // perpendicular to this, and the angle between them is seen in true size.
      return angleSituation(
        vCross(vSub(a2.position, a1.position), vSub(b2.position, b1.position)),
        tr('перпендикулярно прямым {{0}} и {{1}}', [first, second]),
        { full: tr('угол между прямыми {{0}} и {{1}}', [first, second]), short: `∠(${first}, ${second})` },
        null,
      );
    }
    case 'angle-line-plane': {
      const given = planes.plane;
      const [a1, a2] = slots.line;
      const line = lineName(slots.line);
      // Across the line and the normal: the plane is seen edge-on, and the line with its
      // projection — both in the plane of the line and the normal — in true size.
      return angleSituation(
        vCross(vSub(a2.position, a1.position), given?.plane.normal ?? normalOf(slots.plane)),
        tr('перпендикулярно прямой {{0}} и её проекции', [line]),
        {
          full: tr('угол между прямой {{0}} и её проекцией', [line]),
          short: `∠(${line}, ${given?.name.display ?? lineName(slots.plane)})`,
        },
        meetingPoint(slots.line, slots.plane, given?.plane),
      );
    }
    case 'segment-plane-ratio':
    case 'segment-plane-length': {
      const given = planes.plane;
      return given ? segmentPlaneSituation(slots.from[0].position, slots.to[0].position, given) : null;
    }
    case 'distance-point-plane':
      return pointPlaneSituation(slots.point[0], slots.plane);
    case 'distance-point-line':
      return pointLineSituation(slots.point[0], slots.line);
    case 'distance-skew-lines':
      return skewSituation(slots.l1, slots.l2);
    case 'triangle-area': {
      const name = lineName(slots.tri);
      return planeSituation(slots.tri, tr('на плоскость {{0}}', [name]), { full: tr('треугольник {{0}}', [name]), short: name });
    }
    case 'section':
    case 'section-kind':
    case 'construct-section': {
      // The cutting plane as the field gives it: through three points, or by parallelism —
      // then its normal and name come from the construction, not from points it lacks.
      const given = planes.plane;
      if (!given) return null;
      const name = given.name.display;
      // Parallelism notation stays complete while spaces need no room in the base list.
      const short = given.form === 'points' ? name : name.replace(/\s+/g, '');
      return planeSituationOf(given.plane.point, given.plane.normal, tr('на секущую плоскость {{0}}', [name]), {
        full: tr('сечение'),
        short,
      });
    }
    // The equation of a plane, volumes and surface areas have no view that carries their
    // school picture: the whole figure is the subject, and any side of it will do.
    default:
      return null;
  }
}

/**
 * The plane edge-on and the segment at its true length: the look runs along the plane and
 * across the segment, `d = n × u`, so the point where the line meets the plane is seen on
 * the plane's line. A segment perpendicular to the plane has no such look of its own
 * (`n × u` vanishes); any direction along the plane will do, and the horizontal one keeps
 * the figure upright. The look is not a true shape: the plane is a line here, not a face.
 */
function segmentPlaneSituation(from: V3, to: V3, given: GivenPlane): Situation | null {
  const n = given.plane.normal;
  const u = vSub(to, from);
  if (vIsZero(n) || vIsZero(u)) return null;
  let d = vCross(n, u);
  if (vIsZero(d)) d = vCross(n, v3int(0, 0, 1));
  if (vIsZero(d)) d = vCross(n, v3int(1, 0, 0));
  const slope = vDot(n, u);
  const t = radIsZero(slope) ? null : radDiv(vDot(n, vSub(given.plane.point, from)), slope);
  // A line parallel to the plane never meets it (`solve` refuses that); aim at the segment's start.
  const aim = t ? vAdd(from, vScale(u, t)) : from;
  const view = lookAlong(d, tr('вдоль плоскости {{0}}', [given.name.display]), aim);
  return {
    viewOf(cues) {
      const shows = strokes(cues).some(([p, q]) => onLine(p, from, u) && onLine(q, from, u));
      return shows ? view : null;
    },
  };
}

/**
 * The plane edge-on, looked at horizontally where it can be.
 *
 * The perpendicular from the point is parallel to the normal, so every direction lying in
 * the plane shows it at its true length and the plane as a line; which of them only decides
 * how the rest of the figure is laid out. The horizontal one keeps the figure upright, the
 * way a side view is drawn at the board: a prism stands on its base and a lateral face
 * becomes a vertical line. A horizontal plane has every horizontal direction in it; there
 * the look goes across the longest side of the triangle naming the plane, so that side is
 * drawn at its full length along the line of the plane rather than folded into a point.
 */
function pointPlaneSituation(point: Pt, plane: readonly Pt[]): Situation | null {
  const n = normalOf(plane);
  if (vIsZero(n)) return null;
  const sides = plane.map((p, index) => vSub(plane[(index + 1) % plane.length].position, p.position));
  const longest = sides.reduce((best, side) => (radCmp(vLenSq(side), vLenSq(best)) > 0 ? side : best));
  const level = vCross(n, v3int(0, 0, 1));
  const direction = vIsZero(level) ? vCross(n, longest) : level;
  // Aimed at the foot of the perpendicular: the camera stands in the plane, which is then a
  // line, with the foot at the centre of the picture.
  const foot = footOnPlane(point.position, { point: plane[0].position, normal: n }) ?? plane[0].position;
  const view = lookAlong(direction, tr('вдоль плоскости {{0}}', [lineName(plane)]), foot);
  return {
    viewOf(cues) {
      // The step draws the perpendicular itself: a stroke from the point along the normal.
      const shows = strokes(cues).some(
        ([from, to]) => (vEq(from, point.position) || vEq(to, point.position)) && parallel(vSub(to, from), n),
      );
      return shows ? view : null;
    },
    conclusion: view,
  };
}

/** Along the line: it becomes a point, and the perpendicular from the point is seen whole. */
function pointLineSituation(point: Pt, line: readonly Pt[]): Situation | null {
  const [a, b] = line.map((p) => p.position);
  const d = vSub(b, a);
  if (vIsZero(d)) return null;
  const view = lookAlong(d, tr('вдоль прямой {{0}}', [lineName(line)]), a);
  return {
    viewOf(cues) {
      const shows = strokes(cues).some(([from, to]) => {
        const foot = vEq(from, point.position) ? to : vEq(to, point.position) ? from : null;
        return foot !== null && onLine(foot, a, d) && perpendicular(vSub(foot, point.position), d);
      });
      return shows ? view : null;
    },
  };
}

/**
 * Along the first line: it becomes a point, the second a line, and the common perpendicular
 * — across both — is seen at its true length as the distance from that point to that line.
 */
function skewSituation(first: readonly Pt[], second: readonly Pt[]): Situation | null {
  const [a1, a2] = first.map((p) => p.position);
  const [b1, b2] = second.map((p) => p.position);
  const a = vSub(a2, a1);
  const b = vSub(b2, b1);
  if (vIsZero(a) || vIsZero(b)) return null;
  const across = vCross(a, b);
  const view = lookAlong(a, tr('вдоль прямой {{0}}', [lineName(first)]), a1);
  return {
    viewOf(cues) {
      const shows = strokes(cues).some(([from, to]) => {
        const stroke = vSub(to, from);
        // Skew lines: the common perpendicular, or a perpendicular to the plane through
        // one line parallel to the other — both run across both lines. Parallel lines: a
        // perpendicular from one line to the other.
        return vIsZero(across)
          ? perpendicular(stroke, a) && ((onLine(from, a1, a) && onLine(to, b1, b)) || (onLine(to, a1, a) && onLine(from, b1, b)))
          : parallel(stroke, across);
      });
      return shows ? view : null;
    },
    // The distance of a route that measures it by a volume draws no perpendicular; it is read along a line all the same.
    conclusion: view,
  };
}

/** A complete right-triangle witness is read in its own plane, including its altitude. */
function rightTriangleWitnessView(cues: readonly Cue[]): StepView | null {
  const edges = [
    ...strokes(cues),
    ...cues.flatMap((cue): [V3, V3][] =>
      cue.kind === 'polygon' ? cue.points.map((point, i) => [point, cue.points[(i + 1) % cue.points.length]]) : [],
    ),
  ];
  const hasSide = (a: V3, b: V3) => edges.some(([p, q]) => (vEq(p, a) && vEq(q, b)) || (vEq(p, b) && vEq(q, a)));
  for (const cue of cues) {
    if (cue.kind !== 'angle') continue;
    const points = [cue.at, cue.toward1, cue.toward2];
    const normal = vCross(vSub(points[1], points[0]), vSub(points[2], points[0]));
    if (vIsZero(normal) || !radIsZero(vDot(vSub(points[1], points[0]), vSub(points[2], points[0])))) continue;
    if (!hasSide(points[0], points[1]) || !hasSide(points[0], points[2]) || !hasSide(points[1], points[2])) continue;
    // The selected picture has one plane; a spatial criterion keeps the task's view.
    if (edges.some(([a, b]) => !inPlane(a, points[0], normal) || !inPlane(b, points[0], normal)) || !figuresAcross(cues, normal)) continue;
    const labels = points.map(
      (at) =>
        cues.find(
          (point): point is Extract<Cue, { kind: 'point' }> => point.kind === 'point' && point.label !== undefined && vEq(point.at, at),
        )?.label,
    );
    const name = labels.every((label) => label) ? labels.join('') : tr('треугольник');
    return lookAcross(normal, tr('на плоскость {{0}}', [name]), points[0], {
      full: labels.every((label) => label) ? tr('треугольник {{0}}', [name]) : name,
      short: name,
    });
  }
  return null;
}

/** Give each method's steps the view of their own geometry; explicit trace-face views stay. */
export function withStepViews(
  kind: TaskKind,
  slots: Record<string, Pt[]>,
  planes: Readonly<Record<string, GivenPlane>>,
  solution: Solution,
): Solution {
  const situation = situationOf(kind, slots, planes);
  if (!situation) return solution;
  return {
    ...solution,
    steps: solution.steps.map((step, index) => {
      if (step.view) return step;
      const witnessView = kind === 'section' || kind === 'distance-point-line' ? rightTriangleWitnessView(step.cues) : null;
      const view = witnessView ?? situation.viewOf(step.cues) ?? (index === solution.steps.length - 1 ? situation.conclusion : undefined);
      return view ? { ...step, view } : step;
    }),
  };
}
