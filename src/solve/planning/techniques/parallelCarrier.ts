/**
 * `angle.lines.parallel-carrier`: the angle between two lines read at a vertex of a triangle. Each line is carried to a
 * parallel line through the vertex (a side of the polygon, a midline through two midpoints, or the line itself) and the angle
 * is read in a triangle whose sides the prover can measure (a right triangle, else the law of cosines). Roles come from the
 * structural index: a vertex, and a far point on each carrier, ranked by how few points are built and how simple the
 * triangle is (right, then isosceles).
 */
import { RAD_ONE, radEq, radIsZero, radSign, radSub } from '../../../math/rad';
import { vDot, vLenSq, vSub } from '../../../math/vec3';
import { compare, stableKey } from '../../claim/identity';
import type { LineRef, PointId } from '../../claim/types';
import { angleInTriangle } from '../angleInTriangle';
import type { ClaimDemand } from '../demandTypes';
import { metricLine, type MetricSpine } from '../metricDemands';
import { appendParallelDirections, parallelDemand } from '../schoolConstructions';
import type { StructuralIndex } from '../structure/types';
import { defineTechnique, techniqueRoleKey, type TechniqueRole } from './types';

/** A ray of the angle: the question's line, the parallel carrier it moves to, and the far end of the ray on that carrier. */
interface Ray {
  readonly line: LineRef;
  readonly carrier: LineRef;
  readonly far: PointId;
}
interface CarrierRole extends TechniqueRole {
  readonly at: PointId;
  readonly rays: readonly [Ray, Ray];
}

const sameLine = (a: LineRef, b: LineRef) => stableKey(metricLine(...a)) === stableKey(metricLine(...b));

/** The line itself, then the index lines of its direction, fewest built points first. */
function carriers(index: StructuralIndex, line: LineRef): LineRef[] {
  const found: LineRef[] = [line];
  for (const other of index.parallels(line)) if (!found.some((seen) => sameLine(seen, other))) found.push(metricLine(...other));
  return found;
}

/** 0: a right triangle; 1: isosceles; 2: any other. Exact positions of the index. */
function shape(index: StructuralIndex, at: PointId, a: PointId, b: PointId): number {
  const [p, q, r] = [at, a, b].map((id) => index.position(id));
  if (!p || !q || !r) return 2;
  const vertices = [
    [p, q, r],
    [q, p, r],
    [r, p, q],
  ];
  if (vertices.some(([v, u, w]) => radIsZero(vDot(vSub(u, v), vSub(w, v))))) return 0;
  const sides = [vLenSq(vSub(p, q)), vLenSq(vSub(p, r)), vLenSq(vSub(q, r))];
  return radEq(sides[0], sides[1]) || radEq(sides[0], sides[2]) || radEq(sides[1], sides[2]) ? 1 : 2;
}

function* carrierRoles(index: StructuralIndex, first: LineRef, second: LineRef): Iterable<CarrierRole> {
  const lines = [metricLine(...first), metricLine(...second)].sort((a, b) => compare(stableKey(a), stableKey(b))) as [LineRef, LineRef];
  if (!lines.every((line) => line.every((id) => index.position(id)))) return;
  // Lines that already meet in an index point are read at that point by the generic angle planners.
  const met = new Set(index.onLine(lines[0]));
  if (index.onLine(lines[1]).some((id) => met.has(id))) return;
  const found: (CarrierRole & { readonly rank: readonly number[] })[] = [];
  const virtual = (id: PointId) => (index.virtual.has(id) ? 1 : 0);
  for (const c1 of carriers(index, lines[0]))
    for (const c2 of carriers(index, lines[1])) {
      const second = new Set(index.onLine(c2));
      const common = index.onLine(c1).filter((id) => second.has(id));
      // Parallel carriers never meet; the same line makes the angle zero and is not a triangle.
      if (common.length !== 1) continue;
      const at = common[0];
      for (const a of index.onLine(c1))
        for (const b of index.onLine(c2)) {
          if (a === at || b === at || ![at, a, b].every((id) => index.inside(id))) continue;
          // An obtuse angle between the rays is read through its supplement: the board takes the acute angle of the two lines.
          const [p, q, r] = [at, a, b].map((id) => index.position(id)!);
          if (radSign(vDot(vSub(q, p), vSub(r, p))) < 0) continue;
          const built = new Set([at, a, b, ...c1, ...c2].filter((id) => index.virtual.has(id)));
          const moved = (sameLine(c1, lines[0]) ? 0 : 1) + (sameLine(c2, lines[1]) ? 0 : 1);
          // Rays on the lines themselves are the generic reading of two lines through a point; a carrier is what this technique adds.
          if (!moved) continue;
          const rays: [Ray, Ray] = [
            { line: lines[0], carrier: c1, far: a },
            { line: lines[1], carrier: c2, far: b },
          ];
          found.push({
            key: techniqueRoleKey(at, a, b, ...c1, ...c2),
            constructions: built.size,
            at,
            rays,
            rank: [built.size, moved, shape(index, at, a, b), virtual(at) + virtual(a) + virtual(b)],
          });
        }
    }
  found.sort((p, q) => {
    for (let i = 0; i < p.rank.length; i++) if (p.rank[i] !== q.rank[i]) return p.rank[i] - q.rank[i];
    return compare(p.key, q.key);
  });
  yield* found;
}

/** The segment through shares of two sides of a native face triangle is parallel to the third side. */
function midline(s: MetricSpine, line: LineRef, carrier: LineRef): boolean {
  for (const [x, y] of [line, [line[1], line[0]] as LineRef])
    for (const [m, n] of [carrier, [carrier[1], carrier[0]] as LineRef]) {
      const left = s.division(m),
        right = s.division(n);
      if (!left || !right) continue;
      for (const apex of [left.a, left.b]) {
        if (![right.a, right.b].includes(apex)) continue;
        if ((left.a === apex ? left.b : left.a) !== x || (right.a === apex ? right.b : right.a) !== y) continue;
        const share = (d: NonNullable<typeof left>) => (d.a === apex ? d.t : radSub(RAD_ONE, d.t));
        if (!radEq(share(left), share(right))) continue;
        if (!s.construct(m) || !s.construct(n) || !s.noncollinear(apex, x, y)) continue;
        if (s.thalesConverse(apex, [x, y], [m, n], left, right)) return true;
      }
    }
  return false;
}

/** The question's line is parallel to its carrier: a sub-line, a native direction, or a midline. */
export function carried(s: MetricSpine, line: LineRef, carrier: LineRef): boolean {
  if (sameLine(line, carrier)) return true;
  return (
    s.commit((t) => line.every((point) => t.onLine(point, carrier)) && t.parallelOnLine(line, carrier)) ||
    s.commit((t) => appendParallelDirections(t, line, carrier)) ||
    s.commit((t) => midline(t, line, carrier))
  );
}

export const parallelCarrier = defineTechnique<CarrierRole>({
  id: 'angle.lines.parallel-carrier',
  goals: ['angle'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind === 'angle' && goal.target.kind === 'lines') yield* carrierRoles(index, goal.target.first, goal.target.second);
  },
  build(goal, role, s) {
    if (goal.kind !== 'angle' || goal.target.kind !== 'lines') return false;
    const name = (id: PointId) => s.indexPoint(id);
    const at = name(role.at);
    if (!at) return false;
    const rays: { line: LineRef; far: PointId; evidence: ClaimDemand[] }[] = [];
    for (const ray of role.rays) {
      const far = name(ray.far),
        ends = ray.carrier.map(name);
      if (!far || ends.some((id) => !id)) return false;
      const carrier = metricLine(ends[0]!, ends[1]!);
      const line = ray.line.map(name);
      if (line.some((id) => !id)) return false;
      const target = metricLine(line[0]!, line[1]!);
      if (sameLine(target, [at, far])) {
        rays.push({ line: target, far, evidence: [] });
        continue;
      }
      if (!carried(s, target, carrier)) return false;
      const evidence: ClaimDemand[] = sameLine(target, carrier) ? [] : [parallelDemand(target, carrier)];
      for (const point of [at, far]) {
        if (!s.membership(point, { kind: 'line', line: carrier })) return false;
        evidence.push({ kind: 'on-line', point, line: carrier });
      }
      rays.push({ line: target, far, evidence });
    }
    const [one, two] = rays.sort((p, q) => compare(p.far, q.far));
    if (one.far === two.far || !angleInTriangle(s, at, one.far, two.far)) return false;
    s.add({ kind: 'angle.lines', first: one.line, second: two.line, at, a: one.far, b: two.far }, [
      ...one.evidence,
      ...two.evidence,
      { kind: 'angle', target: { kind: 'rays', at, first: one.far, second: two.far } },
    ]);
    return true;
  },
});
