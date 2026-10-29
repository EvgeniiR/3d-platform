/**
 * `angle.lines.parallel-carrier`: the angle between two lines read at a vertex of a triangle. Each line is carried to a
 * parallel line through the vertex (a side of the polygon, a midline through two midpoints, or the line itself) and the angle
 * is read in a triangle whose sides the prover can measure (a right triangle, else the law of cosines). Roles come from the
 * structural index: a vertex, and a far point on each carrier, ranked by how few points are built and how simple the
 * triangle is (right, then isosceles).
 */
import { radEq, radIsZero, radSign } from '../../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../../math/vec3';
import { compare, stableKey } from '../../claim/identity';
import type { LineRef, PointId } from '../../claim/types';
import type { ClaimPattern } from '../../claim/types';
import { definitionParents } from '../../claim/truth';
import { planeId } from '../../claim/identity';
import { canonicalLine } from '../../claim/identity';
import type { StructuralIndex } from '../structure/types';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole } from './types';

const metricLine = (...points: [string, string]) => canonicalLine(points);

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

export const parallelCarrier = defineGoalTechnique<CarrierRole>({
  language: 'goal-graph',
  id: 'angle.lines.parallel-carrier',
  goals: ['angle'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind === 'angle' && goal.target.kind === 'lines') yield* carrierRoles(index, goal.target.first, goal.target.second);
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'angle' || goal.target.kind !== 'lines') return null;
    const auxiliaries: Record<string, import('./types').TechniqueProposal['auxiliaries'][string]> = {};
    const admit = (id: string): void => {
      if (index.base.points[id] || auxiliaries[id]) return;
      const definition = index.virtual.get(id);
      if (!definition) throw Error('Technique role leaves its structural definition domain');
      for (const parent of definitionParents(definition)) admit(parent);
      auxiliaries[id] = { origin: 'auxiliary', preferredName: 'M', definition };
    };
    const rays = [...role.rays].sort((a, b) => compare(a.far, b.far));
    for (const point of [role.at, ...rays.flatMap((ray) => [...ray.line, ...ray.carrier, ray.far])]) admit(point);
    const premises: ClaimPattern[] = [];
    for (const ray of rays) {
      if (sameLine(ray.line, [role.at, ray.far])) continue;
      if (!sameLine(ray.line, ray.carrier)) premises.push({ kind: 'parallel-directions', first: ray.line, second: ray.carrier });
      if (!sameLine(ray.carrier, [role.at, ray.far]))
        for (const point of [role.at, ray.far]) premises.push({ kind: 'on-line', point, line: ray.carrier });
    }
    premises.push({ kind: 'angle', target: { kind: 'rays', at: role.at, first: rays[0].far, second: rays[1].far } });
    const planes: Record<string, import('../../claim/types').PlaneRecord> = {};
    const normalGoals: Extract<ClaimPattern, { kind: 'line-perp-plane' }>[] = [];
    const triangle = [role.at, ...rays.map((ray) => ray.far)];
    const frame = [
      ...new Set([...triangle, ...index.structure.laterals.filter((line) => line.some((point) => triangle.includes(point))).flat()]),
    ];
    for (const at of triangle) {
      const [a, b] = triangle.filter((point) => point !== at);
      for (const [normal, line] of [
        [
          [at, a],
          [at, b],
        ],
        [
          [at, b],
          [at, a],
        ],
      ] as [LineRef, LineRef][])
        for (const third of frame) {
          if (!work.spend()) return null;
          if (line.includes(third)) continue;
          const p = index.position(line[0])!,
            q = index.position(line[1])!,
            r = index.position(third)!;
          const n0 = index.position(normal[0])!,
            n1 = index.position(normal[1])!;
          if (
            radIsZero(vLenSq(vCross(vSub(q, p), vSub(r, p)))) ||
            !radIsZero(vDot(vSub(n1, n0), vSub(q, p))) ||
            !radIsZero(vDot(vSub(n1, n0), vSub(r, p)))
          )
            continue;
          const triple = [line[0], line[1], third] as const;
          const plane = planeId(triple);
          planes[plane] = { triple };
          normalGoals.push({ kind: 'line-perp-plane', line: metricLine(...normal), plane });
        }
    }
    const root: ClaimPattern = { kind: 'angle', target: goal.target };
    return {
      root,
      auxiliaries,
      planes,
      normalGoals,
      rows: [
        {
          target: root,
          obligation: {
            binding: { kind: 'angle.lines', first: rays[0].line, second: rays[1].line, at: role.at, a: rays[0].far, b: rays[1].far },
            premises,
            conditions: [],
          },
        },
      ],
    };
  },
});
