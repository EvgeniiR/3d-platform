import { tr } from '../i18n/messages';
import { displayName, escapeName } from '../math/format';
import { planeFromPoints } from '../geometry/section';
import { vSub, vTriple } from '../math/vec3';
import { radIsZero } from '../math/rad';
import {
  NOT_SKEW_PAIR,
  EQUATION_PLANE_TASK,
  FRAME_PLANE_TASK,
  formatPlane,
  readPlaneRef,
  resolvePlaneDef,
  type FigurePlaneDef,
  type PlaneForm,
  type PlaneNames,
  type PointPlaneRef,
  TANGENT_PLANE_TASK,
} from '../model/planeRef';

import type { GivenPlane, Pt, SolveInput } from './types';

/** Names a plane is spoken with in the solver, from the points' own names. */
function namesOf(byId: ReadonlyMap<string, Pt>, write: (name: string) => string): PlaneNames {
  const point = (id: string) => write(byId.get(id)?.name ?? id);
  return {
    point,
    line: (a, b) => point(a) + point(b),
    plane: (refs) => refs.map(point).join(''),
  };
}

function rolesOf(
  def: Exclude<FigurePlaneDef, { form: 'perpendicular-line' }>,
  at: (id: string) => Pt,
): Pick<GivenPlane, 'through' | 'lines' | 'parallelTo'> {
  const pair = ([a, b]: readonly [string, string]): [Pt, Pt] => [at(a), at(b)];
  switch (def.form) {
    case 'points':
      return { through: def.points.map(at), lines: [], parallelTo: null };
    case 'parallel-line':
      return { through: def.points.map(at), lines: [pair(def.line)], parallelTo: null };
    case 'parallel-lines':
      return { through: [at(def.point)], lines: def.lines.map(pair), parallelTo: null };
    case 'parallel-plane':
      return { through: [at(def.point)], lines: [], parallelTo: def.plane.map(at) };
  }
}

/**
 * A plane field read into the solver's terms, or the sentence saying why it fixes no plane.
 *
 * `byId` holds the points the figure could place; a point the plane needs that is not among
 * them is refused in `missing`'s words when given (the cause the point's own resolution
 * gives), otherwise by name. The resolution is `resolvePlaneDef`, exact, the same one a
 * section on the drawing stands on, so the task and the object can never disagree about
 * which plane the field names.
 */
export function givenPlane(
  ref: PointPlaneRef,
  byId: ReadonlyMap<string, Pt>,
  missing?: (id: string) => string | undefined,
  /** The points are the corners of a face: more than three of them still name one plane. */
  face = false,
): GivenPlane | string {
  const def = readPlaneRef(ref, { exactlyThree: ref.form === undefined && !face });
  if (typeof def === 'string') return def;
  // The solver's own planes are those of the figure; a plane of the coordinate frame is refused at this boundary.
  if (def.form === 'coordinate' || def.form === 'axis-perpendicular') return FRAME_PLANE_TASK;
  if (def.form === 'tangent-generator') return TANGENT_PLANE_TASK;
  if (def.form === 'equation') return EQUATION_PLANE_TASK;
  const lost = ref.refs.find((id) => !byId.has(id));
  if (lost !== undefined) return missing?.(lost) ?? tr('Точка {{0}} не найдена', [lost]);
  const at = (id: string) => byId.get(id) as Pt;
  const resolved = resolvePlaneDef(
    def,
    (id) => ({ position: at(id).position }),
    (id) => displayName(at(id).name),
  );
  if (!resolved.ok) return resolved.reason;
  const geometry = {
    plane: resolved.plane,
    name: {
      display: formatPlane(def, namesOf(byId, displayName), 'field'),
      tex: formatPlane(def, namesOf(byId, escapeName), 'field', '\\parallel '),
    },
  };
  if (def.form === 'perpendicular-line') {
    const [a, b] = def.line;
    return { ...geometry, form: def.form, through: [at(def.point)], lines: [], parallelTo: null, perpendicularTo: [at(a), at(b)] };
  }
  return { ...geometry, form: def.form, ...rolesOf(def, at) };
}

/**
 * The plane a field of the task names, read as the solver reads every plane: the given
 * construction when the field holds one (`planes`), otherwise the plane through the field's
 * three points. The string is why no plane is fixed.
 */
export function planeOfSlot(input: SolveInput, key: string): GivenPlane | string {
  const given = input.planes?.[key];
  if (given !== undefined) return given;
  const points = input.slots[key] ?? [];
  if (points.length !== 3) return tr('Плоскость задаётся тремя точками, указано: {{0}}', [points.length]);
  const plane = planeFromPoints(points[0].position, points[1].position, points[2].position);
  if (!plane) return tr('Три точки лежат на одной прямой — плоскость не определена');
  const display = points.map((point) => displayName(point.name)).join('');
  const tex = points.map((point) => escapeName(point.name)).join('');
  return { form: 'points', through: [...points], lines: [], parallelTo: null, plane, name: { display, tex } };
}

/** The field holds a plane given by its construction, whether that construction resolves or fails. */
export function constructedPlaneSlot(input: SolveInput, key: string): boolean {
  const given = input.planes?.[key];
  return given !== undefined && (typeof given === 'string' || given.form !== 'points');
}

/**
 * The two planes of “Construct parallel sections”: through each of two skew lines, the plane
 * parallel to the other one. Through skew lines the pair is unique; the sentence says why it is
 * not, for the same lines, wherever the pair is asked (`NOT_SKEW_PAIR`, `planParallelSectionPair`).
 * `alpha` holds the first line and is parallel to the second; `beta` the other way round.
 */
export function parallelSectionPlanes(input: SolveInput): { alpha: GivenPlane; beta: GivenPlane } | string {
  const [a, b] = input.slots.l1 ?? [];
  const [c, d] = input.slots.l2 ?? [];
  if (!a || !b || !c || !d) return tr('Не заполнено: нужны две прямые, по две точки каждая');
  const same = (one: Pt, two: Pt) => one.id === two.id;
  if ((same(a, c) && same(b, d)) || (same(a, d) && same(b, c))) return tr('Выберите две разные прямые.');
  if (radIsZero(vTriple(vSub(b.position, a.position), vSub(c.position, a.position), vSub(d.position, a.position)))) return NOT_SKEW_PAIR;
  const byId = new Map<string, Pt>([a, b, c, d].map((point) => [point.id, point]));
  const alpha = givenPlane({ refs: [a.id, b.id, c.id, d.id], form: 'parallel-line' }, byId);
  if (typeof alpha === 'string') return alpha;
  const beta = givenPlane({ refs: [c.id, d.id, a.id, b.id], form: 'parallel-line' }, byId);
  if (typeof beta === 'string') return beta;
  return { alpha, beta };
}

/** The plane a field names as a record writes it — the point ids and the form — for the planners that work on the scene. */
export function planeRecordOf(given: GivenPlane): { refs: string[]; form?: PlaneForm } {
  const ids = (points: readonly Pt[]) => points.map((point) => point.id);
  switch (given.form) {
    case 'points':
      return { refs: ids(given.through) };
    case 'parallel-line':
      return { refs: [...ids(given.through), ...ids(given.lines[0])], form: 'parallel-line' };
    case 'parallel-lines':
      return { refs: [given.through[0].id, ...ids(given.lines[0]), ...ids(given.lines[1])], form: 'parallel-lines' };
    case 'parallel-plane':
      return { refs: [given.through[0].id, ...ids(given.parallelTo ?? [])], form: 'parallel-plane' };
    case 'perpendicular-line':
      return { refs: [given.through[0].id, ...ids(given.perpendicularTo)], form: given.form };
  }
}
