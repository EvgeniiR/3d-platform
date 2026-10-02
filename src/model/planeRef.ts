import { tr } from '../i18n/messages';
import { planeFromPoints, type Plane } from '../geometry/section';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { radIsZero } from '../math/rad';

/**
 * The one module that reads a plane written by a record.
 *
 * A plane is stored flat, as the point ids a record already has plus an optional form code, so
 * every generic mechanism that treats those ids as dependencies (deletion cascade, renaming,
 * parser checks) keeps working. Only the readers that interpret the plane come through here.
 * Pure: no import of the scene, names come in by callback.
 */

export type PlaneForm = 'parallel-line' | 'parallel-lines' | 'parallel-plane';
/**
 * Why a pair of parallel planes through two lines is refused for lines that lie in one plane:
 * through skew lines there is exactly one such pair, through coplanar ones there is none or
 * infinitely many. The drawing press and the solver of the construction task say it alike.
 */
export const NOT_SKEW_PAIR = tr("Прямые не скрещиваются: пара параллельных плоскостей через них не единственна.");

export const PLANE_FORMS: readonly PlaneForm[] = ['parallel-line', 'parallel-lines', 'parallel-plane'];

/** How any record writes a plane: point ids, and the form code; absent form = through points. */
export interface PlaneRef {
  refs: readonly string[];
  form?: PlaneForm;
}

type Pair = readonly [string, string];

/** The same, read into its roles. Built by `readPlaneRef`, never stored. */
export type PlaneDef =
  | { form: 'points'; points: readonly string[] }
  | { form: 'parallel-line'; points: Pair; line: Pair }
  | { form: 'parallel-lines'; point: string; lines: readonly [Pair, Pair] }
  | { form: 'parallel-plane'; point: string; plane: readonly string[] };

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
export function readPlaneRef(ref: PlaneRef, options?: { exactlyThree?: boolean }): PlaneDef | string {
  const { refs, form } = ref;
  if (form === undefined) {
    if (options?.exactlyThree ? refs.length !== 3 : refs.length < 3) {
      return options?.exactlyThree ? tr("Плоскость задаётся тремя точками") : tr("Плоскость задаётся не менее чем тремя точками");
    }
    if (!distinct(refs)) return tr("Точки плоскости должны быть разными");
    return { form: 'points', points: refs };
  }
  if (form === 'parallel-line') {
    if (refs.length !== 4) return tr("Плоскость через две точки параллельно прямой задаётся четырьмя точками");
    const [p, q, a, b] = refs;
    if (p === q) return tr("Две точки плоскости должны быть разными");
    if (a === b) return tr("Две точки прямой должны быть разными");
    return { form, points: [p, q], line: [a, b] };
  }
  if (form === 'parallel-lines') {
    if (refs.length !== 5) return tr("Плоскость через точку параллельно двум прямым задаётся пятью точками");
    const [m, a, b, c, d] = refs;
    if (a === b || c === d) return tr("Две точки прямой должны быть разными");
    if ((a === c && b === d) || (a === d && b === c)) return tr("Две прямые должны быть разными");
    return { form, point: m, lines: [[a, b], [c, d]] };
  }
  if (form === 'parallel-plane') {
    if (refs.length < 4) return tr("Плоскость через точку параллельно плоскости задаётся точкой и не менее чем тремя точками плоскости");
    const [m, ...plane] = refs;
    if (!distinct(plane)) return tr("Точки плоскости должны быть разными");
    if (plane.includes(m)) return tr("Точка не должна лежать среди точек заданной плоскости");
    return { form, point: m, plane };
  }
  return tr("Неизвестный способ задания плоскости");
}

/** The stored spelling of a plane read by `readPlaneRef`; no `form` key for through-points. */
export function planeRefOf(def: PlaneDef): { refs: string[]; form?: PlaneForm } {
  switch (def.form) {
    case 'points':
      return { refs: [...def.points] };
    case 'parallel-line':
      return { refs: [...def.points, ...def.line], form: def.form };
    case 'parallel-lines':
      return { refs: [def.point, ...def.lines[0], ...def.lines[1]], form: def.form };
    case 'parallel-plane':
      return { refs: [def.point, ...def.plane], form: def.form };
  }
}

const sortPair = (a: string, b: string) => [a, b].sort().join('|');

/**
 * Identity of a plane: equal keys and equal forms are one plane. Through-points keeps the
 * sorted-ids key every existing section id was built from.
 */
export function planeRefKey(ref: PlaneRef): string {
  const r = ref.refs;
  switch (ref.form) {
    case undefined:
      return [...r].sort().join('|');
    case 'parallel-line':
      return `${sortPair(r[0], r[1])}//${sortPair(r[2], r[3])}`;
    case 'parallel-lines':
      return `${r[0]}//${[sortPair(r[1], r[2]), sortPair(r[3], r[4])].sort().join('&')}`;
    case 'parallel-plane':
      return `${r[0]}//${r.slice(1).sort().join('|')}`;
  }
}

export function samePlaneRef(a: PlaneRef, b: PlaneRef): boolean {
  return a.form === b.form && planeRefKey(a) === planeRefKey(b);
}

const COLLINEAR = tr("Три точки плоскости лежат на одной прямой");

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
      if (vEq(pos(p), pos(q))) return fail(tr("Точки {{0}} и {{1}} совпадают: плоскость через них не задана", [name(p), name(q)]));
      if (vEq(pos(a), pos(b))) return fail(tr("Точки {{0}} и {{1}} совпадают: прямая {{2}} не задана", [name(a), name(b), line(a, b)]));
      const n = vCross(vSub(pos(q), pos(p)), vSub(pos(b), pos(a)));
      if (vIsZero(n)) {
        return fail(
          tr("Прямые {{0}} и {{1}} параллельны: через {{2}} и {{3}} проходит много плоскостей, параллельных {{4}}", [line(p, q), line(a, b), name(p), name(q), line(a, b)]),
        );
      }
      if (radIsZero(vDot(n, vSub(pos(a), pos(p))))) {
        return fail(
          tr("Прямая {{0}} лежит в плоскости через {{1}} и {{2}}, а не параллельна ей: задайте эту плоскость тремя точками или через прямую и точку", [line(a, b), name(p), name(q)]),
        );
      }
      return ok(pos(p), n);
    }
    case 'parallel-lines': {
      const m = def.point;
      const [[a, b], [c, d]] = def.lines;
      if (!load([m, a, b, c, d])) return fail(dependencyError!);
      for (const [x, y] of def.lines) {
        if (vEq(pos(x), pos(y))) return fail(tr("Точки {{0}} и {{1}} совпадают: прямая {{2}} не задана", [name(x), name(y), line(x, y)]));
      }
      const n = vCross(vSub(pos(b), pos(a)), vSub(pos(d), pos(c)));
      if (vIsZero(n)) {
        return fail(tr("Прямые {{0}} и {{1}} параллельны: точка и одно направление не задают плоскость", [line(a, b), line(c, d)]));
      }
      for (const [x, y] of def.lines) {
        if (radIsZero(vDot(n, vSub(pos(x), pos(m))))) {
          const both = tr("{{0}} и {{1}}", [line(a, b), line(c, d)]);
          // Which of the two facts is stated depends on where M is: the plane through M
          // parallel to both lines contains the line either way, but M is on it only sometimes.
          const through = vIsZero(vCross(vSub(pos(m), pos(x)), vSub(pos(y), pos(x))));
          return fail(
            through
              ? tr("Прямая {{0}} проходит через {{1}}, поэтому лежит в плоскости через {{2}} параллельно {{3}}, а не параллельна ей", [line(x, y), name(m), name(m), both])
              : tr("Прямая {{0}} лежит в плоскости через {{1}} параллельно {{2}}, а не параллельна ей", [line(x, y), name(m), both]),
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
      if (!base) return fail(tr("Точки {{0}} лежат на одной прямой: плоскость не задана", [names(r.slice(0, 3), ', ')]));
      for (const id of r.slice(3)) {
        if (!radIsZero(vDot(base.normal, vSub(pos(id), pos(r[0]))))) {
          return fail(tr("Точки {{0}} не лежат в одной плоскости", [planeName(r)]));
        }
      }
      if (radIsZero(vDot(base.normal, vSub(pos(m), pos(r[0]))))) {
        return fail(
          tr("Точка {{0}} лежит в плоскости {{1}}: параллельная ей плоскость через {{2}} — сама эта плоскость", [name(m), planeName(r), name(m)]),
        );
      }
      return ok(pos(m), base.normal);
    }
  }
}

/**
 * The plane as text. `'field'` is the short form of a task chip or a statement token,
 * `'phrase'` the one a section name is made of. `parallel` is the sign: «∥», or a TeX
 * command for the formula path.
 */
export function formatPlane(def: PlaneDef, names: PlaneNames, style: 'field' | 'phrase', parallel = '∥'): string {
  const sign = parallel.trim();
  const field = style === 'field';
  switch (def.form) {
    case 'points':
      return names.plane(def.points);
    case 'parallel-line': {
      const [p, q] = def.points.map(names.point);
      const line = names.line(...def.line);
      return field ? `(${p}, ${q} ${sign} ${line})` : tr("через {{0}} и {{1}} {{2}} {{3}}", [p, q, sign, line]);
    }
    case 'parallel-lines': {
      const m = names.point(def.point);
      const [l1, l2] = def.lines.map(([a, b]) => names.line(a, b));
      return field ? `(${m} ${sign} ${l1}, ${l2})` : tr("через {{0}} {{1}} {{2}} и {{3}}", [m, sign, l1, l2]);
    }
    case 'parallel-plane': {
      const m = names.point(def.point);
      const plane = names.plane(def.plane);
      return field ? `(${m} ${sign} ${plane})` : tr("через {{0}} {{1}} ({{2}})", [m, sign, plane]);
    }
  }
}

/**
 * «Parallel to the plane of `of`, through `point`», expressed without nesting: a plane
 * through points becomes a parallel-plane, a plane given by one line and a point becomes a
 * plane given by two lines. A point that is already one of the refs of the result is refused
 * in one sentence, whatever the form.
 */
export function planeParallelThrough(of: PlaneRef, point: string): PlaneRef | string {
  const def = readPlaneRef(of);
  if (typeof def === 'string') return def;
  let result: PlaneRef;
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
  }
  // One sentence for every form: a point that already fixes the plane lies in it, whether
  // the structural reading would have caught it (a parallel plane's refs) or not (a line's
  // end), so the parallel plane through it would be the plane itself.
  if (result.refs.slice(1).includes(point)) return tr("Точка уже участвует в задании этой плоскости");
  const read = readPlaneRef(result);
  if (typeof read === 'string') return read;
  return result;
}
