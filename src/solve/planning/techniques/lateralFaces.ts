/**
 * `angle.planes.lateral-faces`: the angle between two planes that share an edge, where the planes' own points A and C are
 * equally far from both ends of the edge (the lateral faces of a regular pyramid). The foot H of A on the edge is built; C has
 * the same foot (`projection.common-foot`), so AH and CH are perpendicular to the edge and the angle AHC of the triangle ACH
 * is the linear angle. Roles come from the structural index; the prover justifies each one.
 */
import { radEq } from '../../../math/rad';
import { vLenSq, vSub } from '../../../math/vec3';
import { compare } from '../../claim/identity';
import type { LineRef, PointId } from '../../claim/types';
import type { ClaimPattern } from '../../claim/types';
import { techniqueMetricFrame, techniqueObjects } from './objects';
import { dihedralConclusionRows, length, orthogonal } from './dihedralScheme';
import type { PlaneInput, StructuralIndex } from '../structure/types';
import { dihedral, type Dihedral } from './footPerpendicular';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole } from './types';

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

export const lateralFaces = defineGoalTechnique<FaceRole>({
  language: 'goal-graph',
  id: 'angle.planes.lateral-faces',
  goals: ['angle'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'angle' || (goal.target.kind !== 'planes' && goal.target.kind !== 'dihedral')) return;
    const line = dihedral(goal.target, index);
    if (line) yield* faceRoles(index, line, goal.target);
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'angle' || (goal.target.kind !== 'planes' && goal.target.kind !== 'dihedral')) return null;
    const objects = techniqueObjects(index);
    const edge = role.edge.map((point) => objects.point(point)) as unknown as LineRef;
    const first = objects.point(role.first),
      second = objects.point(role.second);
    const at = objects.construct({ kind: 'foot-line', point: first, line: edge }, 'H');
    for (const plane of role.planes) objects.plane(plane);
    const known: ClaimPattern = { kind: 'foot-line', point: first, line: edge, foot: at };
    const common = { kind: 'projection.common-foot' as const, point: second, other: first, line: edge, foot: at };
    const premises: ClaimPattern[] = [known, ...edge.flatMap((end) => [length(first, end), length(second, end)]), length(first, at)];
    const targets: ClaimPattern[] = [
      { kind: 'foot-line', point: second, line: edge, foot: at },
      orthogonal([second, at], edge),
      length(second, at),
    ];
    return {
      root: { kind: 'angle', target: goal.target },
      auxiliaries: objects.auxiliaries,
      planes: objects.planes,
      metricFrame: techniqueMetricFrame(
        index,
        objects,
        [
          edge,
          ...edge.flatMap(
            (end) =>
              [
                [first, end],
                [second, end],
              ] as LineRef[],
          ),
          [first, second],
          [first, at],
          [second, at],
        ],
        [],
        work,
      ),
      rows: [
        ...targets.map((target) => ({ target, obligation: { binding: common, premises, conditions: [] } })),
        ...dihedralConclusionRows(goal.target, edge, first, second, at),
      ],
    };
  },
});
