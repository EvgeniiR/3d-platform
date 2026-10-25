/** Helpers the distance techniques share: index points as spine points with a provable incidence, and feet built on them. */
import { planeTriple } from '../../claim/planes';
import { resolvePoint } from '../../claim/truth';
import { radEq, radFromRat, radIsZero } from '../../../math/rad';
import { rat } from '../../../math/rational';
import { vCross, vDot, vIsZero, vSub } from '../../../math/vec3';
import { stableKey } from '../../claim/identity';
import type { Carrier, LineRef, PointId, Square, Triple } from '../../claim/types';
import type { StructuralIndex } from '../structure/types';
import { lengthDemand, metricLine, orthogonalDemand, type MetricSpine } from '../metricDemands';
import type { ClaimDemand } from '../demandTypes';
import { appendParallelDirections, containedIn, ensureMember } from '../schoolConstructions';
import { DistanceComposition } from '../distanceComposition';
import { triangleFoot } from '../planeProjection';

const HALF = radFromRat(rat(1, 2));

/**
 * The centre of a parallelogram face lies in a plane through its other diagonal: the diagonals bisect each other
 * (`section.diagonal-midpoints`), so the point is also the midpoint of two points of the plane (`incidence.affine`).
 */
function centreOnOtherDiagonal(s: MetricSpine, point: PointId, target: Carrier): boolean {
  const division = s.division(point);
  if (!division || !radEq(division.t, HALF)) return false;
  const stated = new Set(s.structure.rings.filter((ring) => ring.stated && ring.square).map((ring) => ring.cycle.join()));
  const cycles = [...s.structure.faces, ...s.structure.rings.map((ring) => ring.cycle)].filter((cycle) => cycle.length === 4);
  for (const cycle of cycles) {
    const at = cycle.indexOf(division.a);
    if (at < 0 || cycle[(at + 2) % 4] !== division.b) continue;
    const [c, d] = [cycle[(at + 1) % 4], cycle[(at + 3) % 4]];
    if (target.kind === 'line' && stableKey(metricLine(c, d)) !== stableKey(metricLine(...target.line))) continue;
    const attempt = (t: MetricSpine) => {
      if (target.kind === 'plane' && (!ensureMember(t, c, target.plane) || !ensureMember(t, d, target.plane))) return false;
      let shape: ClaimDemand;
      if (stated.has(cycle.join())) shape = { kind: 'square', cycle: cycle as unknown as Square };
      else {
        const face = t.carrier([cycle[0], cycle[1], cycle[2]]),
          sides = [0, 1].map((i) => [metricLine(cycle[i], cycle[i + 1]), metricLine(cycle[(i + 3) % 4], cycle[(i + 2) % 4])] as const);
        if (!sides.every(([x, y]) => appendParallelDirections(t, x, y))) return false;
        t.add({ kind: 'section.native-face', cycle, plane: face });
        shape = { kind: 'shape', cycle, property: 'parallelogram' };
        t.add({ kind: 'section.shape', cycle, property: 'parallelogram' }, [
          { kind: 'convex-polygon', cycle },
          ...sides.map(([x, y]): ClaimDemand => ({ kind: 'parallel-directions', first: x, second: y })),
        ]);
      }
      t.add({ kind: 'section.diagonal-midpoints', cycle: cycle as unknown as Square, point }, [shape, division]);
      const across = metricLine(c, d);
      for (const carrier of target.kind === 'plane' ? [{ kind: 'line' as const, line: across }, target] : [target]) {
        t.add({ kind: 'incidence.affine', point, carrier }, [
          { kind: 'division', point, a: c, b: d, t: HALF },
          ...[c, d].map((end): ClaimDemand => (carrier.kind === 'line' ? { kind: 'on-line', point: end, line: across } : { kind: 'in-plane', point: end, plane: carrier.plane })),
        ]);
        t.registerMembership(point, carrier);
      }
      return true;
    };
    if (s.commit(attempt)) return true;
  }
  return false;
}

/** The index point `id` as a point of the spine that is provably in `plane` (a centre lies on the diagonals of its face). */
export function pointInPlane(s: MetricSpine, id: PointId, plane: string): PointId | null {
  const point = s.indexPoint(id);
  return point && (s.guarded((t) => ensureMember(t, point, plane)) || s.guarded((t) => centreOnOtherDiagonal(t, point, { kind: 'plane', plane }))) ? point : null;
}

/** The spine point of the index point `id` that is provably on `line` (a centre lies on both diagonals of its face). */
export function pointOnLine(s: MetricSpine, id: PointId, line: LineRef): PointId | null {
  const point = s.indexPoint(id),
    carrier = { kind: 'line' as const, line: metricLine(...line) };
  return point && (s.guarded((t) => t.membership(point, carrier)) || s.guarded((t) => centreOnOtherDiagonal(t, point, carrier))) ? point : null;
}

/** Probes (forked attempts) spent looking for the two lines of a plane that a line must be perpendicular to. */
const DIRECTION_PROBES = 12;

/**
 * A line from a point to a point of the plane that no line of two given points carries is perpendicular to the plane because
 * it is perpendicular to two lines of the plane through its foot (`perpendicular.two-directions`).
 */
function normalByDirections(s: MetricSpine, point: PointId, foot: PointId, plane: string): boolean {
  const triple = planeTriple(s, plane);
  if (!triple) return false;
  const { index } = s,
    target = metricLine(point, foot),
    members = [...index.pointsIn(triple)].sort(byNaturalOrder(index)),
    seen = new Set<string>(),
    proved: (readonly [LineRef, readonly PointId[]])[] = [];
  const holds = (t: MetricSpine, carrier: LineRef) => t.orthogonal(target, carrier) && containedIn(t, carrier, plane);
  let probes = 0;
  for (let i = 0; i < members.length; i++)
    for (let j = i + 1; j < members.length; j++) {
      const along = index.onLine(metricLine(members[i], members[j])),
        signature = [...along].sort().join();
      if (seen.has(signature) || probes >= DIRECTION_PROBES) continue;
      seen.add(signature);
      // A line is named by two given points when it has them: the facts about it are then facts about the figure's own lines.
      const given = along.filter((id) => s.base.points[id]),
        names = given.length >= 2 ? [given[0], given[1]] : [members[i], members[j]],
        ends = names.map((id) => s.indexPoint(id));
      if (ends.some((id) => !id) || ends.includes(point)) continue;
      const carrier = metricLine(ends[0]!, ends[1]!);
      probes += 1;
      if (!s.probe((fork) => fork.guarded((t) => holds(t, carrier))).value) continue;
      const crossing = proved.find(([, other]) => other.some((id) => along.includes(id) && index.domain.includes(id)));
      if (!crossing) {
        proved.push([carrier, along]);
        continue;
      }
      const meet = crossing[1].find((id) => along.includes(id) && index.domain.includes(id))!;
      const lines = [crossing[0], carrier];
      if (!lines.every((line) => s.guarded((t) => holds(t, line) && t.membership(meet, { kind: 'line', line })))) return false;
      for (const [one, two] of [lines, [lines[1], lines[0]]] as const)
        s.add({ kind: 'perpendicular.two-directions', line: target, first: one, second: two, plane, intersection: meet }, [
          orthogonalDemand(target, one),
          orthogonalDemand(target, two),
          { kind: 'line-in-plane', line: one, plane },
          { kind: 'line-in-plane', line: two, plane },
          { kind: 'on-line', point: meet, line: one },
          { kind: 'on-line', point: meet, line: two },
        ]);
      return true;
    }
  return false;
}

/**
 * A line from a given point to an index point is perpendicular to the plane. The claim is proved on the line of two given
 * points that carries it (`appendTwoDirectionsNormal` reasons about given points), then transferred to the part of the line
 * (`parallel.on-line`, `perpendicular.parallel-normal`).
 */
function normalToPart(s: MetricSpine, point: PointId, other: PointId, plane: string): boolean {
  const part = metricLine(point, other);
  if (part.every((id) => s.base.points[id]) || s.definedNormal(part, plane)) return s.normal(part, plane);
  const given = s.index.onLine(part).filter((id) => s.base.points[id]);
  if (given.length < 2 || !given.includes(point)) return normalByDirections(s, point, other, plane);
  const whole = metricLine(point, given.find((id) => id !== point)!);
  if (!s.normal(whole, plane) || !part.every((id) => s.membership(id, { kind: 'line', line: whole }))) return false;
  s.add({ kind: 'parallel.on-line', first: part, second: whole }, part.map((id): ClaimDemand => ({ kind: 'on-line', point: id, line: whole })));
  s.add({ kind: 'perpendicular.parallel-normal', line: part, normal: whole, plane }, [
    { kind: 'parallel-directions', first: part, second: whole },
    { kind: 'line-perp-plane', line: whole, plane },
  ]);
  return true;
}

/** The foot of the perpendicular from `point` to `plane` when it is an index point, with the demands that make it the foot. */
export function footOnPlane(s: MetricSpine, point: PointId, plane: string): PointId | null {
  const triple = planeTriple(s, plane),
    at = triple ? s.index.foot(point, triple) : null,
    foot = at ? pointInPlane(s, at, plane) : null;
  if (!foot) return null;
  if (foot === point) return foot;
  if (!normalToPart(s, point, foot, plane)) return null;
  s.add({ kind: 'projection.foot-plane', point, plane, foot }, [
    { kind: 'in-plane', point: foot, plane },
    { kind: 'line-perp-plane', line: metricLine(point, foot), plane },
  ]);
  return foot;
}

/** Board order of index points: given points, then edge midpoints, then centres. */
export function naturalRank(index: StructuralIndex, id: PointId): number {
  const definition = index.virtual.get(index.canonical(id));
  return definition ? (definition.kind === 'midpoint' ? 1 : 2) : 0;
}
export const byNaturalOrder = (index: StructuralIndex) => (a: PointId, b: PointId) =>
  naturalRank(index, a) - naturalRank(index, b) || index.all.indexOf(a) - index.all.indexOf(b);

/** Exactly: the three index points are not collinear. */
export function spanning(index: StructuralIndex, a: PointId, b: PointId, c: PointId): boolean {
  const [p, q, r] = [a, b, c].map((id) => index.position(id));
  return !!p && !!q && !!r && !vIsZero(vCross(vSub(q, p), vSub(r, p)));
}

/** Index points that lie at right angles to `direction` as seen from `origin` (the plane through `origin` perpendicular to it). */
export function pointsAtRight(index: StructuralIndex, origin: PointId, direction: LineRef): PointId[] {
  const [o, a, b] = [origin, ...direction].map((id) => index.position(id));
  if (!o || !a || !b) return [];
  const d = vSub(b, a);
  return index.all.filter((id) => {
    const at = index.position(id);
    return !!at && radIsZero(vDot(vSub(at, o), d));
  });
}

/** Exactly: the three points of the spine lie on one line. */
function collinear(plan: DistanceComposition, a: PointId, b: PointId, c: PointId): boolean {
  const [p, q, r] = [a, b, c].map((id) => resolvePoint(plan.snapshot, id));
  return !!p && !!q && !!r && vIsZero(vCross(vSub(q, p), vSub(r, p)));
}

/**
 * A point on the leg of a right triangle: its distance to the hypotenuse follows from the similar right triangles
 * (`metric.right-triangle-offset-altitude`). The right vertex is a point whose two sides to the leg's far end and to the hypotenuse's
 * far end are perpendicular.
 */
function offsetAltitude(plan: DistanceComposition, point: PointId, ends: LineRef): PointId | null {
  const s = plan.metric,
    { index } = s;
  for (const [a, b] of [ends, [ends[1], ends[0]] as const]) {
    for (const right of [...index.all].sort(byNaturalOrder(index))) {
      if (right === point || right === a || right === b || !s.base.points[right]) continue;
      if (!collinear(plan, point, a, right) || !plan.isRight([right, a], [right, b])) continue;
      const attempt = (t: MetricSpine) => {
        const step = new DistanceComposition(t.base, t);
        if (!t.noncollinear(right, a, b) || !t.membership(point, { kind: 'line', line: metricLine(a, right) }) || !step.right(right, a, b)) return false;
        for (const [x, y] of [[point, a], [right, a], [right, b], [a, b]] as const) if (!t.ensureLength(x, y)) return false;
        // The positive area of the right triangle proves that its vertices are not collinear.
        const triangle: Triple = [right, a, b];
        t.add({ kind: 'area.right-triangle', triangle, rightVertex: right }, [orthogonalDemand([right, a], [right, b]), lengthDemand(right, a), lengthDemand(right, b)]);
        t.add({ kind: 'section.noncollinear-area', triangle }, [{ kind: 'triangle-area-sq', triangle }]);
        return true;
      };
      if (!s.guarded(attempt)) continue;
      const line = metricLine(a, b),
        foot = s.addAux({ kind: 'foot-line', point, line }, 'H');
      if (!s.construct(foot)) return null;
      s.add({ kind: 'metric.right-triangle-offset-altitude', point, a, b, right, foot }, [
        { kind: 'noncollinear', triangle: [right, a, b] },
        { kind: 'on-line', point, line: metricLine(a, right) },
        orthogonalDemand([right, a], [right, b]),
        { kind: 'foot-line', point, line, foot },
        lengthDemand(point, a),
        lengthDemand(right, b),
        lengthDemand(a, b),
      ]);
      s.registerLength(point, foot);
      return foot;
    }
  }
  return null;
}

/**
 * The foot of the perpendicular from `point` to the line `ends` in their plane, with the demands that prove it and its length:
 * the altitude of a right triangle, the similar triangle of a point on its leg, the median of an isosceles one, else the general
 * foot with the lengths of the sides. `offset` allows the second, for a family whose rules include it.
 */
export function altitudeFoot(plan: DistanceComposition, point: PointId, ends: LineRef, offset = false): PointId | null {
  const [a, b] = ends,
    s = plan.metric;
  if (plan.isRight([point, a], [point, b])) return plan.right(point, a, b) ? plan.rightAltitude(point, a, b) : null;
  return (offset ? offsetAltitude(plan, point, ends) : null) ?? triangleFoot(s, point, metricLine(a, b)) ?? plan.measuredFoot(point, metricLine(a, b));
}
