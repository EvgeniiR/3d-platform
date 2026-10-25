/**
 * `angle.planes.lateral-faces`: the angle between two planes that share an edge, where the planes' own points A and C are
 * equally far from both ends of the edge (the lateral faces of a regular pyramid). The foot H of A on the edge is built; C has
 * the same foot (`projection.common-foot`), so AH and CH are perpendicular to the edge and the angle AHC of the triangle ACH
 * is the linear angle. Roles come from the structural index; the prover justifies each one.
 */
import { radEq } from '../../../math/rad';
import { vLenSq, vSub } from '../../../math/vec3';
import { compare } from '../../claim/identity';
import type { LineRef, PlaneId, PointId } from '../../claim/types';
import { angleInTriangle } from '../angleInTriangle';
import { lengthDemand, metricLine, orthogonalDemand } from '../metricDemands';
import { ensureMember } from '../schoolConstructions';
import type { PlaneInput, StructuralIndex } from '../structure/types';
import { dihedral, footLineLengths, inPlane, on, type Dihedral } from './footPerpendicular';
import { defineTechnique, techniqueRoleKey, type TechniqueRole } from './types';

interface FaceRole extends TechniqueRole {
  readonly planes: readonly [PlaneInput, PlaneInput];
  readonly edge: LineRef;
  readonly first: PointId;
  readonly second: PointId;
}

function* faceRoles(index: StructuralIndex, line: Dihedral, target: { readonly kind: string }): Iterable<FaceRole> {
  const onEdge = new Set(index.onLine(line.edge));
  const ends = line.edge.map((id) => index.position(id));
  if (ends.some((end) => !end)) return;
  const named = target as { kind: string; first: PointId; second: PointId };
  const virtual = (id: PointId) => (index.virtual.has(id) ? 1 : 0);
  const reach = (id: PointId) => {
    const position = index.position(id);
    return position ? ends.map((end) => vLenSq(vSub(position, end!))) : null;
  };
  const found: (FaceRole & { readonly rank: readonly number[] })[] = [];
  for (const first of index.pointsIn(line.planes[0])) {
    if (onEdge.has(first) || !index.inside(first)) continue;
    const firstReach = reach(first);
    if (!firstReach || index.footOnLine(first, line.edge) !== null) continue;
    for (const second of index.pointsIn(line.planes[1])) {
      if (onEdge.has(second) || !index.inside(second) || first === second) continue;
      if (named.kind === 'dihedral' && (first !== named.first || second !== named.second)) continue;
      const secondReach = reach(second);
      if (!secondReach || !secondReach.every((value, at) => radEq(value, firstReach[at]))) continue;
      found.push({
        key: techniqueRoleKey(first, second, ...line.edge),
        constructions: 1 + virtual(first) + virtual(second) + virtual(line.edge[0]) + virtual(line.edge[1]),
        planes: line.planes,
        edge: line.edge,
        first,
        second,
        rank: [virtual(first) + virtual(second)],
      });
    }
  }
  found.sort((a, b) => a.rank[0] - b.rank[0] || compare(a.key, b.key));
  yield* found;
}

export const lateralFaces = defineTechnique<FaceRole>({
  id: 'angle.planes.lateral-faces',
  goals: ['angle'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'angle' || (goal.target.kind !== 'planes' && goal.target.kind !== 'dihedral')) return;
    const line = dihedral(goal.target, index);
    if (line) yield* faceRoles(index, line, goal.target);
  },
  build(goal, role, s) {
    if (goal.kind !== 'angle') return false;
    const target = goal.target;
    if (target.kind !== 'planes' && target.kind !== 'dihedral') return false;
    const ends = role.edge.map((id) => s.indexPoint(id));
    const first = s.indexPoint(role.first),
      second = s.indexPoint(role.second);
    if (ends.some((id) => !id) || !first || !second) return false;
    const edge = metricLine(ends[0]!, ends[1]!);
    const at = s.addAux({ kind: 'foot-line', point: first, line: edge }, 'H');
    if (!s.construct(at) || !footLineLengths(s, first, edge, at)) return false;
    if (!s.membership(at, { kind: 'line', line: edge })) return false;
    // The second point has the same distances to the ends of the edge, hence the same foot.
    if (!edge.every((end) => s.ensureLength(end, first) && s.ensureLength(end, second))) return false;
    if (!s.ensureLength(first, at)) return false;
    s.add({ kind: 'projection.common-foot', point: second, other: first, line: edge, foot: at }, [
      { kind: 'foot-line', point: first, line: edge, foot: at },
      ...edge.flatMap((end) => [lengthDemand(end, first), lengthDemand(end, second)]),
      lengthDemand(first, at),
    ]);
    s.registerLength(second, at);
    if (!s.ensureLength(second, at) || !angleInTriangle(s, at, first, second)) return false;
    const linear = [
      on(at, edge),
      orthogonalDemand([at, first], edge),
      orthogonalDemand([at, second], edge),
      { kind: 'angle' as const, target: { kind: 'rays' as const, at, first, second } },
    ];
    if (target.kind === 'dihedral') {
      if (target.first !== first || target.second !== second) return false;
      s.add({ kind: 'angle.linear-dihedral', edge, first, second, firstFoot: at, secondFoot: at, translated: second }, linear);
      return true;
    }
    const [firstPlane, secondPlane] = [target.first as PlaneId, target.second as PlaneId];
    for (const plane of [firstPlane, secondPlane]) for (const end of edge) if (!ensureMember(s, end, plane)) return false;
    if (!ensureMember(s, first, firstPlane) || !ensureMember(s, second, secondPlane)) return false;
    s.add({ kind: 'angle.linear-dihedral', edge, first, second, firstFoot: at, secondFoot: at, translated: second }, linear);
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
