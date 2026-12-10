import { tr } from '../i18n/messages';
import { planeFromPoints, type Plane } from '../geometry/section';
import { V3_ZERO, vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { radIsZero, type Rad } from '../math/rad';
import { readPlaneEquation, type PlaneEquation } from './planeEquation';
import {
  COORDINATE_AXES,
  COORDINATE_PLANES,
  axisDirection,
  coordinatePlaneLabel,
  planeNormalAxis,
  planePerpendicularTo,
  type CoordinateAxis,
  type CoordinatePlane,
} from './coordinateFrame';

/**
 * The one module that reads a plane written by a record.
 *
 * A plane is stored flat, as the point ids a record already has plus an optional form code, so
 * every generic mechanism that treats those ids as dependencies (deletion cascade, renaming,
 * parser checks) keeps working. Only the readers that interpret the plane come through here.
 * Pure: no import of the scene, names come in by callback.
 */

export type PlaneForm = 'parallel-line' | 'parallel-lines' | 'parallel-plane' | 'perpendicular-line';
/**
 * Why a pair of parallel planes through two lines is refused for lines that lie in one plane:
 * through skew lines there is exactly one such pair, through coplanar ones there is none or
 * infinitely many. The drawing press and the solver of the construction task say it alike.
 */
export const NOT_SKEW_PAIR = tr('Прямые не скрещиваются: единственной пары параллельных плоскостей через них нет.');

/** A plane through a point perpendicular to a line is allowed in specific task fields (D-097). */
export const PERPENDICULAR_PLANE_TASK = tr('Это поле задачи не принимает плоскость, перпендикулярную прямой');

/** Why a plane of the coordinate frame fills no task field: the solver has not learned it (D-102). */
export const FRAME_PLANE_TASK = tr('Координатная плоскость в задаче не поддерживается');

/** Why a tangent plane of a cylinder or a cone fills no task field: the solver has not learned it (D-097). */
export const TANGENT_PLANE_TASK = tr('Касательная плоскость в задаче не поддерживается');

export const PLANE_FORMS: readonly PlaneForm[] = ['parallel-line', 'parallel-lines', 'parallel-plane', 'perpendicular-line'];

/**
 * The planes of the coordinate frame (D-102): a coordinate plane (no points), or the plane through
 * a point perpendicular to an axis (one point; parallel to a coordinate plane, or that plane
 * itself, so it never fails for a point lying in it). Only the plane of a point's projection may
 * carry these codes: sections, task fields and the other point definitions keep `PlaneForm`.
 */
export type CoordinatePlaneForm =
  'coordinate-xy' | 'coordinate-yz' | 'coordinate-zx' | 'axis-perpendicular-x' | 'axis-perpendicular-y' | 'axis-perpendicular-z';

export const COORDINATE_PLANE_FORMS: readonly CoordinatePlaneForm[] = [
  ...COORDINATE_PLANES.map((plane) => `coordinate-${plane}` as const),
  ...COORDINATE_AXES.map((axis) => `axis-perpendicular-${axis}` as const),
];

/**
 * The tangent plane of a cylinder or a cone at a point of its lateral surface: a plane in space, held by it and by the
 * points built on it, like the frame planes, so no solver reads it (D-097, D-103).
 */
export type TangentPlaneForm = 'tangent-generator';

/** The forms a point definition's plane may carry. */
export type PointPlaneForm = PlaneForm | CoordinatePlaneForm | TangentPlaneForm | 'equation';

/** Whether the plane form is available only for constructions in the scene. */
export const isSolverBlindForm = (form: PointPlaneForm | undefined): form is CoordinatePlaneForm | TangentPlaneForm | 'equation' =>
  isCoordinatePlaneForm(form) || form === 'tangent-generator' || form === 'equation';

export const EQUATION_PLANE_TASK = tr('Плоскость, заданная уравнением, в задаче не поддерживается');

export const isCoordinatePlaneForm = (form: PointPlaneForm | undefined): form is CoordinatePlaneForm =>
  form !== undefined && (COORDINATE_PLANE_FORMS as readonly string[]).includes(form);

/** The coordinate plane a plane in space is, or null for any other plane (a plane parallel to one is not it). */
export function coordinatePlaneOf(ref: PointPlaneRef): CoordinatePlane | null {
  const def = readPlaneRef(ref);
  return typeof def !== 'string' && def.form === 'coordinate' ? def.plane : null;
}

/** The form code of a coordinate plane, and of the plane perpendicular to an axis. */
export const coordinatePlaneForm = (plane: CoordinatePlane): CoordinatePlaneForm => `coordinate-${plane}`;
export const axisPerpendicularForm = (axis: CoordinateAxis): CoordinatePlaneForm => `axis-perpendicular-${axis}`;

/** How a section or a task field writes a plane: point ids, and the form code; absent form = through points. */
export interface PlaneRef {
  refs: readonly string[];
  form?: PlaneForm;
}

/** The plane of a space construction, which may also come from an equation or the coordinate frame. */
export interface PointPlaneRef<F extends PointPlaneForm = PointPlaneForm> {
  refs: readonly string[];
  form?: F;
  equation?: PlaneEquation;
}

export function copyPlaneRef(ref: PointPlaneRef): PointPlaneRef & { refs: string[] } {
  return {
    refs: [...ref.refs],
    ...(ref.form === undefined ? {} : { form: ref.form }),
    ...(ref.equation === undefined ? {} : { equation: ref.equation }),
  };
}

type Pair = readonly [string, string];

/** A plane fixed by points of the figure: what sections and task fields may hold. */
export type FigurePlaneDef =
  | { form: 'points'; points: readonly string[] }
  | { form: 'parallel-line'; points: Pair; line: Pair }
  | { form: 'parallel-lines'; point: string; lines: readonly [Pair, Pair] }
  | { form: 'parallel-plane'; point: string; plane: readonly string[] }
  | { form: 'perpendicular-line'; point: string; line: Pair };

/** The same, read into its roles. Built by `readPlaneRef`, never stored. */
export type PlaneDef =
  | FigurePlaneDef
  | { form: 'coordinate'; plane: CoordinatePlane }
  | { form: 'axis-perpendicular'; axis: CoordinateAxis; point: string }
  | { form: 'equation'; equation: PlaneEquation; normal: V3; constant: Rad }
  /**
   * The plane through `point` whose normal is (u × v) × u, with u the direction of `along` and v the vector from its
   * first end to `toward`: a cylinder's tangent plane (`along` the axis, `toward` the point itself) and a cone's
   * (`along` the generator from the apex, `toward` the base centre). Exact: no radius and no root.
   */
  | { form: 'tangent-generator'; point: string; along: Pair; toward: string };

export interface PlaneNames {
  point(id: string): string;
  line(a: string, b: string): string;
  plane(refs: readonly string[]): string;
}

const distinct = (ids: readonly string[]) => new Set(ids).size === ids.length;

/**
 * Structural check and reading, before any geometry. The error is Russian text meant to be
 * shown to the user under the path of the record that holds the plane.
 */
export function readPlaneRef(ref: PlaneRef, options?: { exactlyThree?: boolean }): FigurePlaneDef | string;
export function readPlaneRef(ref: PointPlaneRef, options?: { exactlyThree?: boolean }): PlaneDef | string;
export function readPlaneRef(ref: PointPlaneRef, options?: { exactlyThree?: boolean }): PlaneDef | string {
  const { refs, form, equation } = ref;
  if (form === 'equation') {
    if (refs.length !== 0) return tr('Плоскость, заданная уравнением, не задаётся точками');
    if (equation === undefined) return tr('Для уравнения плоскости нужны четыре коэффициента');
    const exact = readPlaneEquation(equation);
    return typeof exact === 'string' ? exact : { form, equation: exact.coefficients, normal: exact.normal, constant: exact.constant };
  }
  if (form === undefined) {
    if (options?.exactlyThree ? refs.length !== 3 : refs.length < 3) {
      return options?.exactlyThree ? tr('Плоскость задаётся тремя точками') : tr('Плоскость задаётся не менее чем тремя точками');
    }
    if (!distinct(refs)) return tr('Точки плоскости должны быть разными');
    return { form: 'points', points: refs };
  }
  if (form === 'parallel-line') {
    if (refs.length !== 4) return tr('Плоскость через две точки параллельно прямой задаётся четырьмя точками');
    const [p, q, a, b] = refs;
    if (p === q) return tr('Две точки плоскости должны быть разными');
    if (a === b) return tr('Две точки прямой должны быть разными');
    return { form, points: [p, q], line: [a, b] };
  }
  if (form === 'parallel-lines') {
    if (refs.length !== 5) return tr('Плоскость через точку параллельно двум прямым задаётся пятью точками');
    const [m, a, b, c, d] = refs;
    if (a === b || c === d) return tr('Две точки прямой должны быть разными');
    if ((a === c && b === d) || (a === d && b === c)) return tr('Две прямые должны быть разными');
    return {
      form,
      point: m,
      lines: [
        [a, b],
        [c, d],
      ],
    };
  }
  if (form === 'parallel-plane') {
    if (refs.length < 4) return tr('Плоскость через точку параллельно плоскости задаётся точкой и не менее чем тремя точками плоскости');
    const [m, ...plane] = refs;
    if (!distinct(plane)) return tr('Точки плоскости должны быть разными');
    if (plane.includes(m)) return tr('Точка не должна лежать среди точек заданной плоскости');
    return { form, point: m, plane };
  }
  if (form === 'perpendicular-line') {
    if (refs.length !== 3) return tr('Плоскость через точку перпендикулярно прямой задаётся точкой и двумя точками прямой');
    const [m, a, b] = refs;
    if (a === b) return tr('Две точки прямой должны быть разными');
    return { form, point: m, line: [a, b] };
  }
  if (form === 'tangent-generator') {
    if (refs.length !== 4) return tr('Касательная плоскость задаётся точкой касания, двумя точками прямой и ещё одной точкой');
    const [m, a, b, w] = refs;
    if (a === b) return tr('Две точки прямой должны быть разными');
    return { form, point: m, along: [a, b], toward: w };
  }
  const plane = COORDINATE_PLANES.find((candidate) => coordinatePlaneForm(candidate) === form);
  if (plane) {
    if (refs.length !== 0) return tr('Координатная плоскость не задаётся точками');
    return { form: 'coordinate', plane };
  }
  const axis = COORDINATE_AXES.find((candidate) => axisPerpendicularForm(candidate) === form);
  if (axis) {
    if (refs.length !== 1) return tr('Плоскость, перпендикулярная оси, задаётся одной точкой');
    return { form: 'axis-perpendicular', axis, point: refs[0] };
  }
  return tr('Неизвестный способ задания плоскости');
}

const sortPair = (a: string, b: string) => [a, b].sort().join('|');

/**
 * Identity of a plane: equal keys and equal forms are one plane. Through-points keeps the
 * sorted-ids key every existing section id was built from.
 */
export function planeRefKey(ref: PointPlaneRef): string {
  const r = ref.refs;
  switch (ref.form) {
    case 'equation': {
      const equation = readPlaneRef(ref);
      return typeof equation !== 'string' && equation.form === 'equation' ? equation.equation.join('|') : '';
    }
    case undefined:
      return [...r].sort().join('|');
    case 'parallel-line':
      return `${sortPair(r[0], r[1])}//${sortPair(r[2], r[3])}`;
    case 'parallel-lines':
      return `${r[0]}//${[sortPair(r[1], r[2]), sortPair(r[3], r[4])].sort().join('&')}`;
    case 'parallel-plane':
      return `${r[0]}//${r.slice(1).sort().join('|')}`;
    case 'perpendicular-line':
      return `${r[0]}⊥${sortPair(r[1], r[2])}`;
    case 'tangent-generator':
      return `${r[0]}⌒${r[1]}|${r[2]}|${r[3]}`;
    case 'coordinate-xy':
    case 'coordinate-yz':
    case 'coordinate-zx':
      return coordinatePlaneLabel(ref.form.slice('coordinate-'.length) as CoordinatePlane);
    case 'axis-perpendicular-x':
    case 'axis-perpendicular-y':
    case 'axis-perpendicular-z':
      return `${r[0]}⊥${ref.form.slice('axis-perpendicular-'.length)}`;
  }
}

export function samePlaneRef(a: PointPlaneRef, b: PointPlaneRef): boolean {
  return a.form === b.form && planeRefKey(a) === planeRefKey(b);
}

const COLLINEAR = tr('Три точки плоскости лежат на одной прямой');

/**
 * The exact plane of a definition: a point and a normal, no roots and no normalisation.
 * Every refusal is a sentence for the user; «∥ SC» is an assertion, so a line lying in the
 * plane is refused rather than accepted as parallel (D-013).
 *
 * `words` names a line and a plane in those sentences the way `formatPlane` names them, so a
 * refusal and the plane's own name never spell one line two ways; without it the letters are
 * joined in the order they are written.
 */
export function resolvePlaneDef(
  def: PlaneDef,
  at: (id: string) => { position: V3 } | { error: string },
  name: (id: string) => string,
  words?: Pick<PlaneNames, 'line' | 'plane'>,
): { ok: true; plane: Plane } | { ok: false; reason: string } {
  const fail = (reason: string) => ({ ok: false as const, reason });
  const names = (ids: readonly string[], sep = '') => ids.map(name).join(sep);
  const line = (a: string, b: string) => (words ? words.line(a, b) : names([a, b]));
  const planeName = (ids: readonly string[]) => (words ? words.plane(ids) : names(ids));
  const positions = new Map<string, V3>();
  let dependencyError: string | null = null;
  const pos = (id: string): V3 => positions.get(id) as V3;
  // Dependency errors are returned as they are, in the order the ids are written.
  const load = (ids: readonly string[]) => {
    for (const id of ids) {
      const got = at(id);
      if ('error' in got) {
        dependencyError = got.error;
        return false;
      }
      positions.set(id, got.position);
    }
    return true;
  };
  const ok = (point: V3, normal: V3) => ({ ok: true as const, plane: { point, normal } });

  switch (def.form) {
    case 'points': {
      const three = def.points.slice(0, 3);
      if (!load(three)) return fail(dependencyError!);
      const plane = planeFromPoints(pos(three[0]), pos(three[1]), pos(three[2]));
      return plane ? { ok: true, plane } : fail(COLLINEAR);
    }
    case 'parallel-line': {
      const [p, q] = def.points;
      const [a, b] = def.line;
      if (!load([p, q, a, b])) return fail(dependencyError!);
      if (vEq(pos(p), pos(q))) return fail(tr('Точки {{0}} и {{1}} совпадают: плоскость через них не задана', [name(p), name(q)]));
      if (vEq(pos(a), pos(b))) return fail(tr('Точки {{0}} и {{1}} совпадают: прямая {{2}} не задана', [name(a), name(b), line(a, b)]));
      const n = vCross(vSub(pos(q), pos(p)), vSub(pos(b), pos(a)));
      if (vIsZero(n)) {
        return fail(
          tr('Прямые {{0}} и {{1}} параллельны: через {{2}} и {{3}} проходит много плоскостей, параллельных {{4}}', [
            line(p, q),
            line(a, b),
            name(p),
            name(q),
            line(a, b),
          ]),
        );
      }
      if (radIsZero(vDot(n, vSub(pos(a), pos(p))))) {
        return fail(
          tr(
            'Прямая {{0}} лежит в плоскости через {{1}} и {{2}}, а не параллельна ей: задайте эту плоскость тремя точками или через прямую и точку',
            [line(a, b), name(p), name(q)],
          ),
        );
      }
      return ok(pos(p), n);
    }
    case 'parallel-lines': {
      const m = def.point;
      const [[a, b], [c, d]] = def.lines;
      if (!load([m, a, b, c, d])) return fail(dependencyError!);
      for (const [x, y] of def.lines) {
        if (vEq(pos(x), pos(y))) return fail(tr('Точки {{0}} и {{1}} совпадают: прямая {{2}} не задана', [name(x), name(y), line(x, y)]));
      }
      const n = vCross(vSub(pos(b), pos(a)), vSub(pos(d), pos(c)));
      if (vIsZero(n)) {
        return fail(tr('Прямые {{0}} и {{1}} параллельны: точка и одно направление не задают плоскость', [line(a, b), line(c, d)]));
      }
      for (const [x, y] of def.lines) {
        if (radIsZero(vDot(n, vSub(pos(x), pos(m))))) {
          const both = tr('{{0}} и {{1}}', [line(a, b), line(c, d)]);
          // Which of the two facts is stated depends on where M is: the plane through M
          // parallel to both lines contains the line either way, but M is on it only sometimes.
          const through = vIsZero(vCross(vSub(pos(m), pos(x)), vSub(pos(y), pos(x))));
          return fail(
            through
              ? tr('Прямая {{0}} проходит через {{1}}, поэтому лежит в плоскости через {{2}} параллельно {{3}}, а не параллельна ей', [
                  line(x, y),
                  name(m),
                  name(m),
                  both,
                ])
              : tr('Прямая {{0}} лежит в плоскости через {{1}} параллельно {{2}}, а не параллельна ей', [line(x, y), name(m), both]),
          );
        }
      }
      return ok(pos(m), n);
    }
    case 'parallel-plane': {
      const m = def.point;
      const r = def.plane;
      if (!load([m, ...r])) return fail(dependencyError!);
      const base = planeFromPoints(pos(r[0]), pos(r[1]), pos(r[2]));
      if (!base) return fail(tr('Точки {{0}} лежат на одной прямой: плоскость не задана', [names(r.slice(0, 3), ', ')]));
      for (const id of r.slice(3)) {
        if (!radIsZero(vDot(base.normal, vSub(pos(id), pos(r[0]))))) {
          return fail(tr('Точки {{0}} не лежат в одной плоскости', [planeName(r)]));
        }
      }
      if (radIsZero(vDot(base.normal, vSub(pos(m), pos(r[0]))))) {
        return fail(
          tr('Точка {{0}} лежит в плоскости {{1}}: параллельная ей плоскость через {{2}} — сама эта плоскость', [
            name(m),
            planeName(r),
            name(m),
          ]),
        );
      }
      return ok(pos(m), base.normal);
    }
    case 'perpendicular-line': {
      const [a, b] = def.line;
      if (!load([def.point, a, b])) return fail(dependencyError!);
      if (vEq(pos(a), pos(b))) return fail(tr('Точки {{0}} и {{1}} совпадают: прямая {{2}} не задана', [name(a), name(b), line(a, b)]));
      return ok(pos(def.point), vSub(pos(b), pos(a)));
    }
    case 'tangent-generator': {
      const [a, b] = def.along;
      if (!load([def.point, a, b, def.toward])) return fail(dependencyError!);
      if (vEq(pos(a), pos(b))) return fail(tr('Точки {{0}} и {{1}} совпадают: прямая {{2}} не задана', [name(a), name(b), line(a, b)]));
      const u = vSub(pos(b), pos(a));
      const n = vCross(vCross(u, vSub(pos(def.toward), pos(a))), u);
      if (vIsZero(n)) {
        return fail(tr('Точка {{0}} лежит на прямой {{1}}: касательная плоскость в ней не определена', [name(def.toward), line(a, b)]));
      }
      return ok(pos(def.point), n);
    }
    case 'equation': {
      // The leading nonzero coefficient is 1, so setting the other two coordinates to zero
      // gives a point on the plane without another division.
      const axis = COORDINATE_AXES.find((candidate) => !radIsZero(def.normal[candidate]))!;
      return ok({ ...V3_ZERO, [axis]: def.constant }, def.normal);
    }
    case 'coordinate':
      return ok(V3_ZERO, axisDirection(planeNormalAxis(def.plane)));
    case 'axis-perpendicular': {
      if (!load([def.point])) return fail(dependencyError!);
      return ok(pos(def.point), axisDirection(def.axis));
    }
  }
}

/**
 * A plane's short name appears on chips and diagrams. In a statement the parallel
 * construction instead names its points and the object it is parallel to in words.
 */
export function formatPlane(def: PlaneDef, names: PlaneNames, style: 'field' | 'bare' | 'phrase' | 'statement', parallel = '∥'): string {
  const sign = parallel.trim();
  const field = style === 'field' || style === 'bare';
  // A `field` name of a constructed plane carries its own brackets; `bare` leaves them to a sentence that brackets every plane.
  const bracket = (text: string) => (style === 'field' ? `(${text})` : text);
  switch (def.form) {
    case 'points':
      return names.plane(def.points);
    case 'parallel-line': {
      const [p, q] = def.points.map(names.point);
      const line = names.line(...def.line);
      if (style === 'statement') return tr('через {{0}} и {{1}} параллельно прямой {{2}}', [p, q, line]);
      return field ? bracket(`${p}, ${q} ${sign} ${line}`) : tr('через {{0}} и {{1}} {{2}} {{3}}', [p, q, sign, line]);
    }
    case 'parallel-lines': {
      const m = names.point(def.point);
      const [l1, l2] = def.lines.map(([a, b]) => names.line(a, b));
      if (style === 'statement') return tr('через {{0}} параллельно прямым {{1}} и {{2}}', [m, l1, l2]);
      return field ? bracket(`${m} ${sign} ${l1}, ${l2}`) : tr('через {{0}} {{1}} {{2}} и {{3}}', [m, sign, l1, l2]);
    }
    case 'parallel-plane': {
      const m = names.point(def.point);
      const plane = names.plane(def.plane);
      if (style === 'statement') return tr('через {{0}} параллельно плоскости {{1}}', [m, plane]);
      return field ? bracket(`${m} ${sign} ${plane}`) : tr('через {{0}} {{1}} ({{2}})', [m, sign, plane]);
    }
    case 'perpendicular-line': {
      const m = names.point(def.point);
      const line = names.line(...def.line);
      const perpendicular = sign === '∥' ? '⊥' : '\\perp';
      if (style === 'statement') return tr('через {{0}} перпендикулярно прямой {{1}}', [m, line]);
      return field ? bracket(`${m} ${perpendicular} ${line}`) : tr('через {{0}} перпендикулярно {{1}}', [m, line]);
    }
    case 'tangent-generator': {
      const m = names.point(def.point);
      return field ? `(${m} ⌒ ${names.line(...def.along)})` : tr('через {{0}} касательно к телу', [m]);
    }
    case 'equation':
      return tr('по уравнению');
    case 'coordinate':
      return coordinatePlaneLabel(def.plane);
    case 'axis-perpendicular': {
      const m = names.point(def.point);
      // Spoken as the teacher built it, parallel to a coordinate plane; the stored form is the perpendicular to the plane's axis (D-102).
      const plane = coordinatePlaneLabel(planePerpendicularTo(def.axis));
      return field ? `(${m} ${sign} ${plane})` : tr('через {{0}} параллельно {{1}}', [m, plane]);
    }
  }
}

/**
 * «Parallel to the plane of `of`, through `point`», expressed without nesting: a plane
 * through points becomes a parallel-plane, a plane given by one line and a point becomes a
 * plane given by two lines. A point that is already one of the refs of the result is refused
 * in one sentence, whatever the form.
 */
export function planeParallelThrough(of: PlaneRef, point: string): PlaneRef | string;
/** The same for a plane in space, which may also be a frame plane: it becomes the plane through the point perpendicular to its axis. */
export function planeParallelThrough(of: PointPlaneRef, point: string): PointPlaneRef | string;
export function planeParallelThrough(of: PointPlaneRef, point: string): PointPlaneRef | string {
  const def = readPlaneRef(of);
  if (typeof def === 'string') return def;
  let result: PointPlaneRef;
  switch (def.form) {
    case 'points':
      result = { refs: [point, ...def.points], form: 'parallel-plane' };
      break;
    case 'parallel-line':
      result = { refs: [point, ...def.points, ...def.line], form: 'parallel-lines' };
      break;
    case 'parallel-lines':
      result = { refs: [point, ...def.lines[0], ...def.lines[1]], form: 'parallel-lines' };
      break;
    case 'parallel-plane':
      result = { refs: [point, ...def.plane], form: 'parallel-plane' };
      break;
    case 'perpendicular-line':
      // Planes perpendicular to one line are parallel to one another.
      result = { refs: [point, ...def.line], form: 'perpendicular-line' };
      break;
    case 'equation':
      return tr('Плоскость, параллельную плоскости, заданной уравнением, площадка не строит');
    case 'tangent-generator':
      return tr('Плоскость, параллельную касательной плоскости, площадка не строит');
    // A plane parallel to a coordinate plane is read as perpendicular to the axis (D-102): the second reading
    // fails for a point lying in the plane.
    case 'coordinate':
      result = { refs: [point], form: axisPerpendicularForm(planeNormalAxis(def.plane)) };
      break;
    case 'axis-perpendicular':
      if (def.point === point) return tr('Точка уже участвует в задании этой плоскости');
      result = { refs: [point], form: axisPerpendicularForm(def.axis) };
      break;
  }
  // One sentence for every form: a point that already fixes the plane lies in it, whether
  // the structural reading would have caught it (a parallel plane's refs) or not (a line's
  // end), so the parallel plane through it would be the plane itself.
  if (result.refs.slice(1).includes(point)) return tr('Точка уже участвует в задании этой плоскости');
  const read = readPlaneRef(result);
  if (typeof read === 'string') return read;
  return result;
}
