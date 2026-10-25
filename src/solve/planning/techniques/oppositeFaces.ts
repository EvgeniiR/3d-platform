/**
 * `angle.planes.opposite-faces`: the angle between two planes that meet in one point S of the figure and hold parallel sides
 * AB and DC whose ends are equally far from S (opposite lateral faces of a regular pyramid). The edge of the angle is the line
 * through S parallel to the sides: S moved by the vector AB is a point T of both planes (the second by
 * `incidence.translation-direction`). The medians SM and SK of the two isosceles faces are perpendicular to AB, hence to ST,
 * and the angle MSK of the triangle SMK is the linear angle.
 */
import { radEq } from '../../../math/rad';
import { vLenSq, vSub } from '../../../math/vec3';
import { compare } from '../../claim/identity';
import type { LineRef, PointId } from '../../claim/types';
import { angleInTriangle } from '../angleInTriangle';
import type { ClaimDemand } from '../demandTypes';
import { metricLine, orthogonalDemand } from '../metricDemands';
import { triangleFoot } from '../planeProjection';
import { appendParallelDirections, ensureMember, parallelDemand } from '../schoolConstructions';
import type { StructuralIndex } from '../structure/types';
import { inPlane, on } from './footPerpendicular';
import { defineTechnique, techniqueRoleKey, type TechniqueRole } from './types';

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

export const oppositeFaces = defineTechnique<OppositeRole>({
  id: 'angle.planes.opposite-faces',
  goals: ['angle'],
  argument: 'geometry',
  auxiliaryAllowance: 4,
  proposalAllowance: 24576,
  *roles(goal, index) {
    if (goal.kind === 'angle' && goal.target.kind === 'planes') yield* oppositeRoles(index, goal.target);
  },
  build(goal, role, s) {
    if (goal.kind !== 'angle' || goal.target.kind !== 'planes') return false;
    const { first: firstPlane, second: secondPlane } = goal.target;
    const name = (id: PointId) => s.indexPoint(id);
    const apex = name(role.apex);
    const one = role.first.map(name),
      two = role.second.map(name);
    if (!apex || one.some((id) => !id) || two.some((id) => !id)) return false;
    const sideOne = metricLine(one[0]!, one[1]!),
      sideTwo = metricLine(two[0]!, two[1]!);
    for (const [plane, side] of [
      [firstPlane, sideOne],
      [secondPlane, sideTwo],
    ] as const)
      for (const point of [apex, ...side]) if (!ensureMember(s, point, plane)) return false;
    // The medians of the isosceles faces, perpendicular to their bases.
    const first = triangleFoot(s, apex, sideOne),
      second = triangleFoot(s, apex, sideTwo);
    if (!first || !second) return false;
    // The edge: S moved by the vector AB lies in both planes.
    const along = s.addAux({ kind: 'translation', origin: apex, from: sideOne[0], to: sideOne[1] }, 'T');
    if (!s.construct(along)) return false;
    const moved: ClaimDemand = { kind: 'equal-directed-segments', first: [apex, along], second: sideOne };
    s.add({ kind: 'incidence.translation', point: along, origin: apex, from: sideOne[0], to: sideOne[1], plane: firstPlane }, [
      moved,
      inPlane(apex, firstPlane),
      ...sideOne.map((end) => inPlane(end, firstPlane)),
    ]);
    s.registerMembership(along, { kind: 'plane', plane: firstPlane });
    s.add(
      {
        kind: 'incidence.translation-direction',
        point: along,
        origin: apex,
        from: sideOne[0],
        to: sideOne[1],
        along: sideTwo,
        plane: secondPlane,
      },
      [moved, parallelDemand(sideOne, sideTwo), inPlane(apex, secondPlane), ...sideTwo.map((end) => inPlane(end, secondPlane))],
    );
    s.registerMembership(along, { kind: 'plane', plane: secondPlane });
    const edge = metricLine(apex, along);
    // The edge is parallel to both sides, so the medians, perpendicular to the sides, are perpendicular to it.
    for (const [median, side] of [
      [first, sideOne],
      [second, sideTwo],
    ] as const) {
      const normal = metricLine(apex, median);
      if (!s.commit((t) => appendParallelDirections(t, side, edge)) || !s.orthogonal(normal, side)) return false;
      s.add({ kind: 'parallel.perpendicular-transfer', first: side, second: edge, normal }, [
        parallelDemand(side, edge),
        orthogonalDemand(side, normal),
      ]);
    }
    if (!ensureMember(s, first, firstPlane) || !ensureMember(s, second, secondPlane)) return false;
    if (!s.ensureLength(first, second) || !angleInTriangle(s, apex, first, second)) return false;
    s.add({ kind: 'angle.linear-dihedral', edge, first, second, firstFoot: apex, secondFoot: apex, translated: second }, [
      on(apex, edge),
      orthogonalDemand([apex, first], edge),
      orthogonalDemand([apex, second], edge),
      { kind: 'angle', target: { kind: 'rays', at: apex, first, second } },
    ]);
    s.add({ kind: 'angle.planes', first: firstPlane, second: secondPlane, edge, firstSide: first, secondSide: second }, [
      ...edge.map((end) => inPlane(end, firstPlane)),
      ...edge.map((end) => inPlane(end, secondPlane)),
      inPlane(first, firstPlane),
      inPlane(second, secondPlane),
      { kind: 'angle', target: { kind: 'dihedral', edge, first, second } },
    ]);
    return true;
  },
});
