import { displayName, escapeName } from '../math/format';
import { planeFromPoints } from '../geometry/section';
import { formatPlane, readPlaneRef, resolvePlaneDef, type PlaneDef, type PlaneNames, type PlaneRef } from '../model/planeRef';
import type { SolveInput } from './solvers';
import type { GivenPlane, Pt } from './types';

/** Names a plane is spoken with in the solver, from the points' own names. */
function namesOf(byId: ReadonlyMap<string, Pt>, write: (name: string) => string): PlaneNames {
  const point = (id: string) => write(byId.get(id)?.name ?? id);
  return {
    point,
    line: (a, b) => point(a) + point(b),
    plane: (refs) => refs.map(point).join(''),
  };
}

function rolesOf(def: PlaneDef, at: (id: string) => Pt): Pick<GivenPlane, 'through' | 'lines' | 'parallelTo'> {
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
  ref: PlaneRef,
  byId: ReadonlyMap<string, Pt>,
  missing?: (id: string) => string | undefined,
): GivenPlane | string {
  const def = readPlaneRef(ref, { exactlyThree: ref.form === undefined });
  if (typeof def === 'string') return def;
  const lost = ref.refs.find((id) => !byId.has(id));
  if (lost !== undefined) return missing?.(lost) ?? `Точка ${lost} не найдена`;
  const at = (id: string) => byId.get(id) as Pt;
  const resolved = resolvePlaneDef(
    def,
    (id) => ({ position: at(id).position }),
    (id) => displayName(at(id).name),
  );
  if (!resolved.ok) return resolved.reason;
  return {
    form: def.form,
    ...rolesOf(def, at),
    plane: resolved.plane,
    name: {
      display: formatPlane(def, namesOf(byId, displayName), 'field'),
      tex: formatPlane(def, namesOf(byId, escapeName), 'field', '\\parallel '),
    },
  };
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
  if (points.length !== 3) return `Плоскость задаётся тремя точками, указано: ${points.length}`;
  const plane = planeFromPoints(points[0].position, points[1].position, points[2].position);
  if (!plane) return 'Три точки лежат на одной прямой — плоскость не определена';
  const display = points.map((point) => displayName(point.name)).join('');
  const tex = points.map((point) => escapeName(point.name)).join('');
  return { form: 'points', through: [...points], lines: [], parallelTo: null, plane, name: { display, tex } };
}

/** The field holds a plane given by parallelism — resolved or not. */
export function parallelPlaneSlot(input: SolveInput, key: string): boolean {
  const given = input.planes?.[key];
  return given !== undefined && (typeof given === 'string' || given.form !== 'points');
}
