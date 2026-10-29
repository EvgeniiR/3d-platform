/** Opposite lateral faces: open medians, checked translation and a signed linear-angle conclusion. */
import { radEq, radFromRat } from '../../../math/rad';
import { rat } from '../../../math/rational';
import { vLenSq, vSub } from '../../../math/vec3';
import { compare, canonicalLine } from '../../claim/identity';
import type { ClaimPattern, LineRef, PointId } from '../../claim/types';
import type { StructuralIndex } from '../structure/types';
import { inPlane, length, orthogonal, dihedralConclusionRows } from './dihedralScheme';
import { techniqueObjects, techniqueMetricFrame } from './objects';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole, type TechniqueProposal } from './types';
const metricLine = (...points: [string, string]) => canonicalLine(points);
const HALF = radFromRat(rat(1n, 2n));
const parallel = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'parallel-directions', first, second });
interface OppositeRole extends TechniqueRole {
  readonly apex: PointId;
  /** The side of the first plane and the parallel side of the second. */
  readonly first: LineRef;
  readonly second: LineRef;
}

function* oppositeRoles(index: StructuralIndex, target: { readonly first: string; readonly second: string }): Iterable<OppositeRole> {
  const inSecond = new Set(index.pointsIn(target.second));
  const common = index.pointsIn(target.first).filter((point) => inSecond.has(point));
  if (common.length !== 1) return;
  const apex = common[0];
  const origin = index.position(apex);
  if (!origin) return;
  const virtual = (id: PointId) => (index.virtual.has(id) ? 1 : 0);
  const isosceles = (line: LineRef) => {
    const [a, b] = line.map((id) => index.position(id));
    return !!a && !!b && radEq(vLenSq(vSub(a, origin)), vLenSq(vSub(b, origin)));
  };
  const sides = (plane: string) => {
    const points = index.pointsIn(plane).filter((point) => point !== apex && index.inside(point));
    const lines: LineRef[] = [];
    for (const a of points)
      for (const b of points)
        if (compare(a, b) < 0 && !index.onLine(metricLine(a, b)).includes(apex) && isosceles(metricLine(a, b)))
          lines.push(metricLine(a, b));
    return lines;
  };
  const second = sides(target.second);
  const found: (OppositeRole & { readonly rank: readonly number[] })[] = [];
  for (const first of sides(target.first)) {
    const parallels = new Set(index.parallels(first).map((line) => JSON.stringify(metricLine(...line))));
    for (const other of second) {
      if (!parallels.has(JSON.stringify(other))) continue;
      const built = [...first, ...other].reduce((sum, id) => sum + virtual(id), 0);
      found.push({
        key: techniqueRoleKey(apex, ...first, ...other),
        constructions: 4 + built,
        apex,
        first,
        second: other,
        rank: [built],
      });
    }
  }
  found.sort((a, b) => a.rank[0] - b.rank[0] || compare(a.key, b.key));
  yield* found;
}

export const oppositeFaces = defineGoalTechnique<OppositeRole>({
  language: 'goal-graph',
  id: 'angle.planes.opposite-faces',
  goals: ['angle'],
  argument: 'geometry',
  auxiliaryAllowance: 4,
  proposalAllowance: 24576,
  *roles(goal, index) {
    if (goal.kind === 'angle' && goal.target.kind === 'planes') yield* oppositeRoles(index, goal.target);
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'angle' || goal.target.kind !== 'planes') return null;
    const target = goal.target,
      objects = techniqueObjects(index),
      apex = objects.point(role.apex);
    const one = role.first.map((p) => objects.point(p)) as unknown as LineRef;
    const two = role.second.map((p) => objects.point(p)) as unknown as LineRef;
    const first = objects.construct({ kind: 'midpoint', a: one[0], b: one[1] }, 'M');
    const second = objects.construct({ kind: 'midpoint', a: two[0], b: two[1] }, 'K');
    const along = objects.construct({ kind: 'translation', origin: apex, from: one[0], to: one[1] }, 'T');
    const edge = metricLine(apex, along),
      moved: ClaimPattern = { kind: 'equal-directed-segments', first: [apex, along], second: one };
    const rows: TechniqueProposal['rows'][number][] = [
      {
        target: inPlane(along, target.first),
        obligation: {
          binding: { kind: 'incidence.translation', point: along, origin: apex, from: one[0], to: one[1], plane: target.first },
          premises: [moved, inPlane(apex, target.first), ...one.map((p) => inPlane(p, target.first))],
          conditions: [],
        },
      },
      {
        target: inPlane(along, target.second),
        obligation: {
          binding: {
            kind: 'incidence.translation-direction',
            point: along,
            origin: apex,
            from: one[0],
            to: one[1],
            along: two,
            plane: target.second,
          },
          premises: [moved, parallel(one, two), inPlane(apex, target.second), ...two.map((p) => inPlane(p, target.second))],
          conditions: [],
        },
      },
      {
        target: parallel(two, edge),
        obligation: {
          binding: { kind: 'parallel.transitive', first: two, via: one, second: edge },
          premises: [parallel(two, one), parallel(one, edge)],
          conditions: [],
        },
      },
    ];
    for (const [side, midpoint] of [
      [one, first],
      [two, second],
    ] as const) {
      const median = metricLine(apex, midpoint);
      const obligation = {
        binding: { kind: 'metric.isosceles-altitude' as const, vertex: apex, a: side[0], b: side[1], midpoint },
        premises: [
          { kind: 'division' as const, point: midpoint, a: side[0], b: side[1], t: HALF },
          length(apex, side[0]),
          length(apex, side[1]),
          length(...side),
        ],
        conditions: [],
      };
      rows.push(...[orthogonal(median, side), length(apex, midpoint)].map((target) => ({ target, obligation })));
      rows.push({
        target: orthogonal(median, edge),
        obligation: {
          binding: { kind: 'parallel.perpendicular-transfer', first: side, second: edge, normal: median },
          premises: [parallel(side, edge), orthogonal(side, median)],
          conditions: [],
        },
      });
    }
    rows.push(...dihedralConclusionRows(target, edge, first, second, apex));
    return {
      root: { kind: 'angle', target },
      auxiliaries: objects.auxiliaries,
      planes: objects.planes,
      metricFrame: techniqueMetricFrame(
        index,
        objects,
        [
          [apex, one[0]],
          [apex, one[1]],
          [apex, two[0]],
          [apex, two[1]],
          [first, second],
        ],
        [first, second],
        work,
      ),
      rows,
    };
  },
});
