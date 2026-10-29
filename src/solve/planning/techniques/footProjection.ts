import { constructionCandidates, type ConstructionRequest } from '../constructionRequests';
import { normalWitnesses } from './normalWitnesses';
/**
 * `angle.line-plane.foot-projection`: the angle between a line and a plane read in the right triangle of a point P of the
 * line, its foot F on the plane and the point A where the line meets the plane. The line is the question's own, or a
 * parallel of it through two index points. Roles come from the structural index (a point of the plane on a carrier, another
 * point of the carrier whose foot is present or requested on a carrier of the plane); the prover justifies each one.
 */
import { compare, stableKey } from '../../claim/identity';
import type { LineRef, PointId } from '../../claim/types';
import type { ClaimPattern } from '../../claim/types';
import { canonicalLine } from '../../claim/identity';
const metricLine = (...points: [string, string]) => canonicalLine(points);
import type { StructuralIndex } from '../structure/types';
import { techniqueMetricFrame, techniqueObjects } from './objects';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole } from './types';

interface ProjectionRole extends TechniqueRole {
  /** The point where the carrier meets the plane, the point above it and the foot of that point. */
  readonly at: PointId;
  readonly far: PointId;
  readonly foot: PointId;
  readonly request?: ConstructionRequest;
}

const sameLine = (a: LineRef, b: LineRef) => stableKey(metricLine(...a)) === stableKey(metricLine(...b));

function* projectionRoles(
  index: StructuralIndex,
  question: LineRef,
  plane: string,
  work?: Pick<import('./types').TechniqueProposalWork, 'spend'>,
): Iterable<ProjectionRole> {
  const target = metricLine(...question);
  if (!target.every((id) => index.position(id))) return;
  const inPlane = new Set(index.pointsIn(plane));
  const virtual = (id: PointId) => (index.virtual.has(id) ? 1 : 0);
  const found: (ProjectionRole & { readonly rank: readonly number[] })[] = [];
  const carriers: LineRef[] = [target];
  for (const other of index.parallels(target)) carriers.push(metricLine(...other));
  for (const carrier of carriers) {
    const points = index.onLine(carrier);
    // A carrier inside the plane makes the angle zero; the perpendicular case has its own reading.
    if (points.filter((id) => inPlane.has(id)).length !== 1) continue;
    const at = points.find((id) => inPlane.has(id))!;
    for (const far of points) {
      if (far === at || inPlane.has(far) || !index.inside(far)) continue;
      const existing = index.foot(far, plane);
      const objects = techniqueObjects(index);
      objects.point(at);
      objects.point(far);
      const feet = existing
        ? [{ point: existing, definition: undefined }]
        : [...constructionCandidates(objects.snapshot(), { kind: 'plane-projection', point: far, plane }, work)];
      for (const candidate of feet) {
        const foot = candidate.point;
        const position = candidate.definition
          ? (() => {
              objects.construct(candidate.definition, 'F');
              return objects.position(foot);
            })()
          : index.position(foot);
        if (foot === far || foot === at || !position || !index.inside(position)) continue;
        const moved = sameLine(carrier, target) ? 0 : 1;
        const constructions = virtual(at) + virtual(far) + (candidate.definition ? 1 : virtual(foot));
        if (!moved && !constructions) continue;
        found.push({
          key: techniqueRoleKey(at, far, foot),
          constructions,
          at,
          far,
          foot,
          ...(candidate.definition?.kind === 'foot-line'
            ? {
                request: {
                  kind: 'plane-projection' as const,
                  point: far,
                  plane,
                  carriers: [candidate.definition.line],
                  preferredName: 'F',
                },
              }
            : {}),
          rank: [constructions, moved, candidate.definition ? 1 : virtual(foot), virtual(far)],
        });
      }
    }
  }
  found.sort((p, q) => {
    for (let i = 0; i < p.rank.length; i++) if (p.rank[i] !== q.rank[i]) return p.rank[i] - q.rank[i];
    return compare(p.key, q.key);
  });
  yield* found;
}

export const footProjection = defineGoalTechnique<ProjectionRole>({
  language: 'goal-graph',
  id: 'angle.line-plane.foot-projection',
  goals: ['angle'],
  argument: 'geometry',
  *roles(goal, index, work) {
    if (goal.kind === 'angle' && goal.target.kind === 'line-plane')
      yield* projectionRoles(index, goal.target.line, goal.target.plane, work);
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'angle' || goal.target.kind !== 'line-plane') return null;
    const objects = techniqueObjects(index);
    const at = objects.point(role.at),
      far = objects.point(role.far),
      foot = role.request ? objects.request(role.request, work) : objects.point(role.foot, 'F');
    if (!foot) return null;
    const { plane } = goal.target;
    const question = metricLine(...goal.target.line),
      sight = metricLine(at, far);
    const realized: ClaimPattern[] = [at, far].every((point) => index.onLine(question).includes(point))
      ? [at, far].map((point) => ({ kind: 'on-line', point, line: question }))
      : [{ kind: 'parallel-directions', first: question, second: sight }];
    const member: ClaimPattern = { kind: 'in-plane', point: at, plane };
    const root: ClaimPattern = { kind: 'angle', target: goal.target };
    const normal = { kind: 'line-perp-plane' as const, line: metricLine(far, foot), plane };
    const distance = { kind: 'distance-sq' as const, point: far, plane };
    const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: metricLine(a, b) });
    return {
      root,
      auxiliaries: objects.auxiliaries,
      planes: objects.planes,
      metricFrame: techniqueMetricFrame(
        index,
        objects,
        [
          [at, far],
          [at, foot],
          [far, foot],
        ],
        [foot],
        work,
      ),
      normalGoals: [normal],
      rows: [
        ...normalWitnesses(index, objects, normal.line, plane, work),
        {
          target: root,
          obligation: {
            binding: { kind: 'angle.line-plane-distance', line: question, plane, at, far },
            premises: [member, ...realized, distance, length(at, far)],
            conditions: [],
          },
        },
        {
          target: root,
          obligation: {
            binding: { kind: 'angle.line-plane-projection', line: question, plane, at, far, foot },
            premises: [
              member,
              ...realized,
              { kind: 'foot-plane', point: far, plane, foot },
              { kind: 'angle', target: { kind: 'rays', at, first: far, second: foot } },
            ],
            conditions: [],
          },
        },
        {
          target: distance,
          obligation: {
            binding: { kind: 'distance.perpendicular', point: far, plane, foot },
            premises: [{ kind: 'in-plane', point: foot, plane }, normal, length(far, foot)],
            conditions: [],
          },
        },
      ],
    };
  },
});
