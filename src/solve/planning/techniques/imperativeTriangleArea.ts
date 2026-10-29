/**
 * Retained imperative area and slant continuations for section recipes.
 * These local routes are outside the registered technique language; ordinary area and volume consumers use open proposals.
 */
import { vCross, vDot, vEq, vIsZero, vLenSq, vMid, vSub } from '../../../math/vec3';
import { compare } from '../../claim/identity';
import type { LineRef, PointId, Square, Triple } from '../../claim/types';
import type { ClaimDemand } from '../demandTypes';
import { lengthDemand, metricLine, orthogonalDemand, type MetricSpine } from '../metricDemands';
import { registeredTriangle } from '../registeredTriangle';
import { planarAltitude, retainedPlanarAltitude } from '../planeProjection';
import { appendNativeProjection, containedIn, ensureOnLine, threePerpendiculars } from '../schoolConstructions';
import type { StructuralIndex } from '../structure/types';
import { RAD_ONE, radEq, radFromRat, radIsZero, radSub } from '../../../math/rad';
import { rat } from '../../../math/rational';
import { techniqueRoleKey, type TechniqueGoal, type TechniqueRole } from './types';

/** Retained imperative section and source-volume continuations, outside the technique registry. */
const defineAreaRoute = <R extends TechniqueRole>(route: {
  id: string;
  goals: readonly string[];
  argument: string;
  roles(goal: TechniqueGoal, index: StructuralIndex): Iterable<R>;
  append(goal: TechniqueGoal, role: R, spine: MetricSpine): boolean;
}) => route;

type How = 'right' | 'equilateral' | 'median' | 'altitude' | 'slant';
interface TriangleRole extends TechniqueRole {
  readonly how: How;
  /** The vertex the height starts from (the right angle for `right`). */
  readonly vertex: PointId;
  /** The side the height falls on (the hypotenuse for `right` is not used). */
  readonly side: LineRef;
  /** `altitude`: the index point where the height meets the side. */
  readonly foot: PointId | null;
  /** `slant`: the foot of the vertex on the plane through the side. */
  readonly below: PointId | null;
}

const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });

/**
 * The triple of index points that names a plane on a board: figure vertices, then other given points, then built points, and no
 * three of them on a line.
 */
function namedTriple(s: MetricSpine, points: readonly PointId[]): Triple | null {
  const index = s.index,
    vertices = new Set(s.structure.faces.flat()),
    rank = (id: PointId) => (vertices.has(id) ? 0 : index.virtual.has(id) ? 2 : 1);
  const ordered = points
    .map((id, at) => ({ id, at }))
    .sort((x, y) => rank(x.id) - rank(y.id) || x.at - y.at)
    .map(({ id }) => id);
  for (let i = 0; i < ordered.length; i++)
    for (let j = i + 1; j < ordered.length; j++)
      for (let k = j + 1; k < ordered.length; k++) {
        const [a, b, c] = [ordered[i], ordered[j], ordered[k]].map((id) => index.position(id));
        if (a && b && c && !vIsZero(vCross(vSub(b, a), vSub(c, a)))) return [ordered[i], ordered[j], ordered[k]];
      }
  return null;
}

/** One line is perpendicular to a plane through the other (named by its figure vertices): the plane is found among the index planes through that line. */
function perpendicularByPlane(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  const index = s.index;
  for (const [normal, inPlane] of [
    [first, second],
    [second, first],
  ] as const) {
    if (![...normal, ...inPlane].every((id) => index.position(id))) continue;
    const [n0, n1, a, b] = [...normal, ...inPlane].map((id) => index.position(id)!);
    const direction = vSub(n1, n0);
    const own = new Set(index.onLine(inPlane)),
      planes: PointId[][] = [];
    for (const point of index.all) {
      if (own.has(point) || planes.some((known) => known.includes(point))) continue;
      const c = index.position(point)!;
      if (!radIsZero(vDot(direction, vSub(b, a))) || !radIsZero(vDot(direction, vSub(c, a)))) continue;
      planes.push([...index.pointsIn([inPlane[0], inPlane[1], point])]);
    }
    for (const members of planes) {
      const triple = namedTriple(s, members);
      if (!triple) continue;
      const done = s.commit((t) => {
        const points = triple.map((id) => t.indexPoint(id));
        if (points.some((id) => !id)) return false;
        const plane = t.carrier(points as unknown as Triple);
        if (!t.normal(normal, plane) || !containedIn(t, inPlane, plane)) return false;
        t.add({ kind: 'perpendicular.plane-direction', normal: metricLine(...normal), line: metricLine(...inPlane), plane }, [
          { kind: 'line-perp-plane', line: metricLine(...normal), plane },
          { kind: 'line-in-plane', line: metricLine(...inPlane), plane },
        ]);
        return true;
      });
      if (done) return true;
    }
  }
  return false;
}

/** The index point on the side, named by the side's own ends when it is their midpoint (the centre of a square is the midpoint of either diagonal). */
function pointOnSide(s: MetricSpine, id: PointId, side: LineRef): string | null {
  const position = s.index.position(id),
    [a, b] = side.map((end) => s.index.position(end));
  if (position && a && b && vEq(position, vMid(a, b))) {
    const midpoint = s.addAux({ kind: 'midpoint', a: side[0], b: side[1] }, 'M');
    return s.construct(midpoint) ? midpoint : null;
  }
  return s.indexPoint(id);
}

/** A way of showing that a segment is perpendicular to a line. */
type Perpendicular = (s: MetricSpine, first: LineRef, second: LineRef) => boolean;

/**
 * The slant `vertex`-H of the theorem of three perpendiculars: `below` is the foot of the vertex on the plane through `side`
 * and `below`, H the foot of `below` on the side (a constructed point), and the slant's length comes from the right triangle
 * vertex-below-H. Returns H, with every theorem it needs demanded; null when some step is not derivable.
 */
export function appendSlantHeight(s: MetricSpine, vertex: string, side: LineRef, below: string): string | null {
  return s.commitValue((t) => appendSlantHeightAttempt(t, vertex, side, below), { supported: true });
}
function appendSlantHeightAttempt(s: MetricSpine, vertex: string, side: LineRef, below: string): string | null {
  const foot = s.indexPoint(below);
  if (!foot || foot === vertex || side.includes(foot)) return null;
  // Name a native carrier by its own vertices whenever the side and the foot
  // lie in it, so its stated normal remains the premise of the projection.
  const carrier = namedTriple(s, s.index.pointsIn([side[0], side[1], foot]));
  const plane = s.carrier(carrier ?? ([side[0], side[1], foot] as Triple));
  const face = s.structure.faces.find((cycle) => carrier?.every((point) => cycle.includes(point)));
  const projected = s.commit((fork) => fork.foot(vertex, plane) === foot)
    ? foot
    : face
      ? appendNativeProjection(s, vertex, plane, face)
      : null;
  if (projected !== foot) return null;
  let altitude = planarAltitude(s, foot, side);
  if (!altitude) {
    const h = s.addAux({ kind: 'foot-line', point: foot, line: side }, 'H');
    if (!s.construct(h)) return null;
    const [a, b] = side;
    if (![metricLine(foot, a), metricLine(foot, b), side].every(([x, y]) => s.ensureLength(x, y))) return null;
    const footClaim: ClaimDemand = { kind: 'foot-line', point: foot, line: side, foot: h };
    if (s.orthogonal(metricLine(foot, a), metricLine(foot, b)))
      s.add({ kind: 'metric.right-triangle-altitude', at: foot, a, b, foot: h }, [
        orthogonalDemand([foot, a], [foot, b]),
        lengthDemand(foot, a),
        lengthDemand(foot, b),
        lengthDemand(a, b),
        footClaim,
      ]);
    else
      s.add({ kind: 'metric.foot-line-lengths', point: foot, a, b, foot: h }, [
        footClaim,
        lengthDemand(a, b),
        lengthDemand(foot, a),
        lengthDemand(foot, b),
      ]);
    s.registerLength(foot, h);
    altitude = retainedPlanarAltitude(s, foot, side);
  }
  if (!altitude) return null;
  const h = altitude.foot;
  const perpendicular = metricLine(foot, h);
  // FH lies in the plane through the side, so FH ⟂ AB is a planar fact and the slant is perpendicular to AB.
  if (!containedIn(s, side, plane)) return null;
  s.add({ kind: 'incidence.point-on-contained-line', point: h, line: side, plane }, [
    on(h, side),
    { kind: 'line-in-plane', line: side, plane },
  ]);
  s.registerMembership(h, { kind: 'plane', plane });
  if (!s.contained(perpendicular, plane)) return null;
  const footClaim = altitude.projection;
  const lean = metricLine(vertex, foot);
  s.add({ kind: 'perpendicular.three', point: vertex, projection: foot, foot: h, plane, line: side }, [
    { kind: 'foot-plane', point: vertex, plane, foot },
    { kind: 'in-plane', point: foot, plane },
    { kind: 'line-in-plane', line: side, plane },
    footClaim,
  ]);
  s.add({ kind: 'perpendicular.plane-direction', normal: lean, line: perpendicular, plane }, [
    { kind: 'line-perp-plane', line: lean, plane },
    { kind: 'line-in-plane', line: perpendicular, plane },
  ]);
  if (!s.ensureLength(vertex, foot)) return null;
  s.add({ kind: 'metric.pythagoras', at: foot, a: vertex, b: h }, [
    orthogonalDemand([foot, vertex], [foot, h]),
    lengthDemand(foot, vertex),
    lengthDemand(foot, h),
  ]);
  s.registerLength(vertex, h);
  return h;
}

function* triangleRoles(triangle: Triple, index: StructuralIndex): Iterable<TriangleRole> {
  const at = (id: PointId) => index.position(id);
  if (triangle.some((id) => !at(id))) return;
  const virtual = (id: PointId | null) => (id && index.virtual.has(id) ? 1 : 0);
  const sides = triangle.map((vertex) => ({ vertex, side: metricLine(...(triangle.filter((p) => p !== vertex) as [string, string])) }));
  let right = false;
  for (const { vertex, side } of sides) {
    const [a, b] = side.map((id) => at(id)!);
    if (radIsZero(vDot(vSub(a, at(vertex)!), vSub(b, at(vertex)!)))) {
      right = true;
      yield { how: 'right', key: techniqueRoleKey('right', vertex), constructions: 0, vertex, side, foot: null, below: null };
    }
  }
  const length = (a: PointId, b: PointId) => vLenSq(vSub(at(a)!, at(b)!));
  const equilateral =
    radEq(length(triangle[0], triangle[1]), length(triangle[1], triangle[2])) &&
    radEq(length(triangle[1], triangle[2]), length(triangle[0], triangle[2]));
  if (equilateral)
    yield {
      how: 'equilateral',
      key: techniqueRoleKey('equilateral', ...triangle),
      constructions: 0,
      vertex: triangle[0],
      side: metricLine(triangle[1], triangle[2]),
      foot: null,
      below: null,
    };
  // A right or an equilateral triangle has its own argument: a height is looked for only in the rest.
  if (right || equilateral) return;
  // The median of an isosceles triangle: its foot is the midpoint of the base, built when the figure does not name it.
  for (const { vertex, side } of sides)
    if (radEq(length(vertex, side[0]), length(vertex, side[1])))
      yield {
        how: 'median',
        key: techniqueRoleKey('median', vertex),
        constructions: index.midpoint(side[0], side[1]) && !index.virtual.has(index.midpoint(side[0], side[1])!) ? 0 : 1,
        vertex,
        side,
        foot: null,
        below: null,
      };
  const altitudes: TriangleRole[] = [];
  for (const { vertex, side } of sides) {
    const foot = index.footOnLine(vertex, side);
    if (foot && foot !== vertex && !side.includes(foot))
      altitudes.push({
        how: 'altitude',
        key: techniqueRoleKey('altitude', vertex, foot),
        constructions: virtual(foot),
        vertex,
        side,
        foot,
        below: null,
      });
  }
  yield* altitudes.sort((x, y) => x.constructions - y.constructions || compare(x.key, y.key));
  for (const { vertex, side } of sides) {
    const [a, b, v] = [...side, vertex].map((id) => at(id)!);
    for (const below of index.all) {
      const f = at(below)!;
      if (below === vertex || side.includes(below)) continue;
      // F is the foot of the vertex on the plane through the side and F: VF ⟂ FA, VF ⟂ FB, and A, B, F do not lie on a line.
      const leaning = vSub(v, f);
      if (!radIsZero(vDot(leaning, vSub(a, f))) || !radIsZero(vDot(leaning, vSub(b, f)))) continue;
      if (index.onLine(side).includes(below)) continue;
      yield {
        how: 'slant',
        key: techniqueRoleKey('slant', vertex, below),
        constructions: 1 + virtual(below),
        vertex,
        side,
        foot: null,
        below,
      };
    }
  }
}

/** A square's centre is the midpoint of either diagonal; a shared half-edge then supplies a triangle midline. */
function appendSquareMidlineLength(s: MetricSpine, vertex: string, foot: string): boolean {
  const left = s.division(vertex),
    original = s.division(foot),
    half = radFromRat(rat(1n, 2n));
  if (!left || !original || !radEq(left.t, half) || !radEq(original.t, half)) return false;
  for (const ring of s.structure.rings) {
    const cycle = ring.cycle;
    if (
      !ring.square ||
      cycle.length !== 4 ||
      !s.structure.faces.some((face) => face.length === 4 && face.every((point) => cycle.includes(point)))
    )
      continue;
    const first = cycle.indexOf(original.a),
      second = cycle.indexOf(original.b);
    if (first < 0 || second < 0 || (first + 2) % 4 !== second) continue;
    const opposite = [cycle[(first + 1) % 4], cycle[(first + 3) % 4]] as const;
    const apex = opposite.find((point) => point === left.a || point === left.b);
    if (!apex) continue;
    const outside = left.a === apex ? left.b : left.a,
      other = opposite.find((point) => point !== apex)!;
    if (cycle.includes(outside) || !s.structure.faces.some((face) => face.includes(outside))) continue;
    if (
      s.commit((t) => {
        if (!t.construct(vertex) || !t.construct(foot)) return false;
        const square = cycle as Square;
        t.add({ kind: 'section.diagonal-midpoints', cycle: square, point: foot }, [{ kind: 'square', cycle: square }, original]);
        const right: ClaimDemand = { kind: 'division', point: foot, a: opposite[0], b: opposite[1], t: half };
        const plane = t.carrier([cycle[0], cycle[1], cycle[2]]);
        t.add({ kind: 'section.native-face', cycle, plane });
        t.add({ kind: 'position.native-outside', point: outside, plane, face: cycle });
        const triangle: Triple = [apex, outside, other];
        t.add({ kind: 'incidence.noncollinear-plane', triangle: [apex, other, outside], plane }, [
          { kind: 'in-plane', point: apex, plane },
          { kind: 'in-plane', point: other, plane },
          { kind: 'not-in-plane', point: outside, plane },
        ]);
        const first: LineRef = [outside, other],
          second: LineRef = [vertex, foot];
        t.add({ kind: 'section.thales-converse', apex, first, second }, [{ kind: 'noncollinear', triangle }, left, right]);
        if (!t.ensureLength(...first)) return false;
        t.add({ kind: 'section.scale-length', first: second, second: first }, [
          { kind: 'directed-scale', first: second, second: first, scale: left.a === apex ? left.t : radSub(RAD_ONE, left.t) },
          lengthDemand(...first),
        ]);
        t.registerLength(vertex, foot);
        return true;
      })
    )
      return true;
  }
  return false;
}

/** A technique of this family: the roles of one kind, justified by one way of showing the height perpendicular. */
function areaContinuation(id: string, serves: (role: TriangleRole) => boolean, perpendicular: Perpendicular | null) {
  return defineAreaRoute<TriangleRole>({
    id,
    goals: ['triangle-area'],
    argument: 'geometry',
    *roles(goal, index) {
      if (goal.kind !== 'triangle-area') return;
      for (const role of triangleRoles(goal.triangle, index)) if (serves(role)) yield role;
    },
    append(goal, role, s) {
      if (goal.kind !== 'triangle-area') return false;
      const triangle = registeredTriangle(s, goal.triangle);
      const { vertex, side } = role;
      if (role.how === 'right') {
        const [a, b] = side;
        if (!s.orthogonal(metricLine(vertex, a), metricLine(vertex, b)) || !s.ensureLength(vertex, a) || !s.ensureLength(vertex, b))
          return false;
        s.add({ kind: 'area.right-triangle', triangle, rightVertex: vertex }, [
          orthogonalDemand([vertex, a], [vertex, b]),
          lengthDemand(vertex, a),
          lengthDemand(vertex, b),
        ]);
        return true;
      }
      if (role.how === 'equilateral') {
        const sides = [metricLine(triangle[0], triangle[1]), metricLine(triangle[1], triangle[2]), metricLine(triangle[0], triangle[2])];
        if (!sides.every(([a, b]) => s.ensureLength(a, b))) return false;
        s.add(
          { kind: 'area.equilateral', triangle },
          sides.map(([a, b]) => lengthDemand(a, b)),
        );
        return true;
      }
      let foot: string | null;
      if (role.how === 'slant') foot = appendSlantHeight(s, vertex, side, role.below!);
      else if (role.how === 'median') {
        foot = planarAltitude(s, vertex, side)?.foot ?? null;
      } else {
        foot = pointOnSide(s, role.foot!, side);
        if (!foot || !ensureOnLine(s, foot, side) || !perpendicular!(s, metricLine(vertex, foot), side)) return false;
      }
      if (!foot || !s.ensureLength(...side) || (!appendSquareMidlineLength(s, vertex, foot) && !s.ensureLength(vertex, foot))) return false;
      s.add({ kind: 'area.base-altitude', triangle, vertex, foot }, [
        on(foot, side),
        orthogonalDemand([vertex, foot], side),
        lengthDemand(...side),
        lengthDemand(vertex, foot),
      ]);
      return true;
    },
  });
}

/** S = ½·a·b at a right angle. */
const triangleAreaRightLegs = areaContinuation('area.triangle.right-legs', (role) => role.how === 'right', null);
/** S = a²√3/4 when the three sides are equal. */
const triangleAreaEquilateral = areaContinuation('area.triangle.equilateral', (role) => role.how === 'equilateral', null);
/** The median of an isosceles triangle is its altitude. */
const triangleAreaIsoscelesMedian = areaContinuation('area.triangle.isosceles-median', (role) => role.how === 'median', null);
/** The altitude lies in a plane through one line that the other line is perpendicular to. */
export const triangleAreaPlaneAltitude = areaContinuation(
  'area.triangle.plane-altitude',
  (role) => role.how === 'altitude',
  (s, first, second) => s.claiming(first, second, () => perpendicularByPlane(s, first, second)),
);
/** The theorem of three perpendiculars: a vertex with a known foot, and the foot of that foot on the side. */
export const triangleAreaThreePerpendiculars = areaContinuation(
  'area.triangle.three-perpendiculars',
  (role) => role.how === 'slant' || role.how === 'altitude',
  (s, first, second) => s.claiming(first, second, () => threePerpendiculars(s, first, second)),
);
/** The altitude is perpendicular to the side by whatever the figure's own derivations show. */
const triangleAreaAltitude = areaContinuation(
  'area.triangle.altitude',
  (role) => role.how === 'altitude',
  (s, first, second) => s.orthogonal(first, second),
);

/** The area techniques, in the order a board prefers them. */
export const IMPERATIVE_AREA_ROUTES = [
  triangleAreaRightLegs,
  triangleAreaEquilateral,
  triangleAreaIsoscelesMedian,
  triangleAreaPlaneAltitude,
  triangleAreaThreePerpendiculars,
  triangleAreaAltitude,
];

type AreaTechnique = (typeof IMPERATIVE_AREA_ROUTES)[number];
interface Chosen {
  readonly technique: AreaTechnique;
  readonly role: TriangleRole;
  readonly cost: number;
}
/** The role of one technique that needs the fewest demands on `s`, or null where the technique does not apply. */
function cheapestRole(s: MetricSpine, technique: AreaTechnique, triangle: Triple): Chosen | null {
  const goal = { kind: 'triangle-area' as const, triangle };
  let best: Chosen | null = null;
  let read = 0;
  for (const role of technique.roles(goal, s.index) as Iterable<TriangleRole>) {
    if (read++ >= ROLES_PER_TECHNIQUE) break;
    const { value, cost } = s.probe((fork) => fork.guarded((t) => technique.append(goal, role, t)));
    if (value && (!best || cost < best.cost)) best = { technique, role, cost };
  }
  return best;
}
const buildChosen = (s: MetricSpine, triangle: Triple, { technique, role }: Chosen) =>
  s.guarded((t) => technique.append({ kind: 'triangle-area', triangle }, role, t));
/**
 * Appends the area of a triangle as half of a side times its height by the cheapest of the area techniques. A family whose
 * measure is a sum of triangle areas uses this for the triangles it cannot take at once.
 */
export function appendTriangleArea(s: MetricSpine, triangle: Triple): boolean {
  // A right or an equilateral triangle has its own short argument: the heights are looked for only when it does not apply.
  for (const group of [IMPERATIVE_AREA_ROUTES.slice(0, 2), IMPERATIVE_AREA_ROUTES.slice(2)]) {
    let best: Chosen | null = null;
    for (const technique of group) {
      const found = cheapestRole(s, technique, triangle);
      if (found && (!best || found.cost < best.cost)) best = found;
    }
    if (best && buildChosen(s, triangle, best)) return true;
  }
  return false;
}
const ROLES_PER_TECHNIQUE = 4;
