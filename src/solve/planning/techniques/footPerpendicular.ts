/** A checked three-perpendiculars scheme with open incidence, normal and metric prerequisites. */
import { radFromRat } from '../../../math/rad';
import { rat } from '../../../math/rational';
import { vDivide, vEq, vMid } from '../../../math/vec3';
import { compare, canonicalLine } from '../../claim/identity';
import type { ClaimPattern, LineRef, PlaneId, PointId, Square, Triple } from '../../claim/types';
import type { PlaneInput, StructuralIndex } from '../structure/types';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole, type TechniqueProposal } from './types';
import { techniqueMetricFrame, techniqueObjects } from './objects';
import { normalWitnesses } from './normalWitnesses';
import { dihedralConclusionRows, inPlane, length, orthogonal } from './dihedralScheme';
export { on, inPlane } from './dihedralScheme';
const metricLine = (...points: [string, string]) => canonicalLine(points);
const HALF = radFromRat(rat(1n, 2n));
/** The two planes of a question and the line they share, as the index sees them. */
export interface Dihedral {
  readonly planes: readonly [PlaneInput, PlaneInput];
  readonly edge: LineRef;
}
interface FootRole extends TechniqueRole {
  /** The slanted plane (holding P) and the plane P has a foot on. */
  readonly slanted: PlaneInput;
  readonly ground: PlaneInput;
  readonly edge: LineRef;
  readonly point: PointId;
  readonly foot: PointId;
  /** The foot of F on the edge when it is a point of the index; null: a foot-line point is constructed. */
  readonly at: PointId | null;
}

/** The planes and edge named by an angle question, as plane inputs the index understands. */
export function dihedral(goalTarget: { readonly kind: string }, index: StructuralIndex): Dihedral | null {
  const target = goalTarget as
    { kind: 'planes'; first: PlaneId; second: PlaneId } | { kind: 'dihedral'; edge: LineRef; first: PointId; second: PointId };
  if (target.kind === 'dihedral') {
    const edge = metricLine(...target.edge);
    return {
      planes: [[edge[0], edge[1], target.first] as unknown as Triple, [edge[0], edge[1], target.second] as unknown as Triple],
      edge,
    };
  }
  if (target.kind !== 'planes') return null;
  const second = new Set(index.pointsIn(target.second));
  const common = index.pointsIn(target.first).filter((point) => second.has(point));
  return common.length >= 2 ? { planes: [target.first, target.second], edge: metricLine(common[0], common[1]) } : null;
}

function* footRoles(index: StructuralIndex, line: Dihedral, target: { readonly kind: string }): Iterable<FootRole> {
  const onEdge = new Set(index.onLine(line.edge));
  const found: (FootRole & { readonly rank: readonly number[] })[] = [];
  const dihedralTarget = target as { kind: string; first?: PointId; second?: PointId };
  const virtual = (id: PointId) => (index.virtual.has(id) ? 1 : 0);
  for (const [slanted, ground] of [line.planes, [line.planes[1], line.planes[0]]] as const) {
    for (const point of index.pointsIn(slanted)) {
      if (onEdge.has(point)) continue;
      const foot = index.foot(point, ground);
      if (!foot || foot === point || onEdge.has(foot)) continue;
      // A question that names the half-planes by points is answered by the angle at their own points.
      if (dihedralTarget.kind === 'dihedral') {
        const sides = [dihedralTarget.first, dihedralTarget.second];
        if (!(sides.includes(point) && sides.includes(foot) && point !== foot)) continue;
      }
      const at = index.footOnLine(foot, line.edge);
      if (at === foot) continue;
      const constructions =
        virtual(point) + virtual(foot) + (at === null ? 1 : virtual(at)) + virtual(line.edge[0]) + virtual(line.edge[1]);
      // An existing foot on the edge, then a midpoint, then a constructed foot; a given point before a built one.
      const hRank = at === null ? 3 : !index.virtual.has(at) ? 0 : index.virtual.get(at)!.kind === 'midpoint' ? 1 : 2;
      found.push({
        key: techniqueRoleKey(point, foot, at ?? 'foot-line', ...line.edge),
        constructions,
        slanted,
        ground,
        edge: line.edge,
        point,
        foot,
        at,
        rank: [constructions, hRank, virtual(point)],
      });
    }
  }
  found.sort((a, b) => a.rank.reduce((diff, value, at) => diff || value - b.rank[at], 0) || compare(a.key, b.key));
  yield* found;
}

export const footPerpendicular = defineGoalTechnique<FootRole>({
  language: 'goal-graph',
  id: 'angle.planes.foot-perpendicular',
  goals: ['angle'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'angle') return;
    const line = dihedral(goal.target, index);
    if (line) yield* footRoles(index, line, goal.target);
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'angle' || (goal.target.kind !== 'planes' && goal.target.kind !== 'dihedral')) return null;
    const target = goal.target,
      objects = techniqueObjects(index);
    const edge = metricLine(objects.point(role.edge[0]), objects.point(role.edge[1]));
    const point = objects.point(role.point),
      ground = objects.plane(role.ground),
      slanted = objects.plane(role.slanted);
    let at: string | null = null;
    if (role.at) {
      const h = index.position(role.at),
        a = index.position(edge[0]),
        b = index.position(edge[1]);
      at =
        h && a && b && vEq(h, vMid(a, b))
          ? objects.construct({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'H')
          : objects.point(role.at, 'H');
    }
    let foot: string | null = null;
    // A virtual centroid may use the same admitted side midpoint as the linear angle.
    // This chooses a definition, never equates two points by their coordinate realization.
    if (at && !index.base.points[role.foot] && target.kind === 'planes') {
      const f = index.position(role.foot),
        h = role.at && index.position(role.at);
      for (const ring of index.structure.rings) {
        if (!work.spend()) return null;
        if (!ring.regular || ring.cycle.length !== 3 || !edge.every((p) => ring.cycle.includes(p))) continue;
        const vertex = ring.cycle.find((p) => !edge.includes(p))!,
          v = index.position(vertex);
        if (f && h && v && vEq(vDivide(v, h, rat(2n, 1n), rat(1n, 1n)), f))
          foot = objects.construct({ kind: 'division', a: vertex, b: at, t: radFromRat(rat(2n, 3n)) }, 'O');
      }
    }
    foot ??= objects.point(role.foot, 'O');
    at ??= objects.construct({ kind: 'foot-line', point: foot, line: edge }, 'H');
    if (foot === point || at === foot) return null;
    const normal = { kind: 'line-perp-plane' as const, line: metricLine(point, foot), plane: ground };
    const rows: TechniqueProposal['rows'][number][] = [
      ...normalWitnesses(index, objects, normal.line, ground, work),
      {
        target: orthogonal([point, at], edge),
        obligation: {
          binding: { kind: 'perpendicular.three', point, projection: foot, foot: at, plane: ground, line: edge },
          premises: [
            { kind: 'foot-plane', point, plane: ground, foot },
            inPlane(foot, ground),
            { kind: 'line-in-plane', line: edge, plane: ground },
            { kind: 'foot-line', point: foot, line: edge, foot: at },
          ],
          conditions: [],
        },
      },
      {
        target: orthogonal([point, foot], [at, foot]),
        obligation: {
          binding: { kind: 'perpendicular.plane-direction', normal: normal.line, line: metricLine(at, foot), plane: ground },
          premises: [normal, { kind: 'line-in-plane', line: metricLine(at, foot), plane: ground }],
          conditions: [],
        },
      },
    ];
    for (const ring of index.structure.rings) {
      if (!work.spend()) return null;
      if (!edge.every((p) => ring.cycle.includes(p))) continue;
      if (ring.square) {
        for (let start = 0; start < 4; start++)
          for (const direction of [1, -1]) {
            if (!work.spend()) return null;
            const square = [0, 1, 2, 3].map((i) => ring.cycle[(start + direction * i + 4) % 4]) as unknown as Square;
            if (square[0] !== edge[0] || square[1] !== edge[1]) continue;
            const centre: ClaimPattern = { kind: 'centre', point: foot, square };
            for (const [a, b] of [
              [square[0], square[2]],
              [square[1], square[3]],
            ])
              rows.push({
                target: centre,
                obligation: {
                  binding: { kind: 'square.centre', square, centre: foot },
                  premises: [
                    { kind: 'square', cycle: square },
                    { kind: 'division', point: foot, a, b, t: HALF },
                  ],
                  conditions: [],
                },
              });
            const obligation = {
              binding: { kind: 'square.midpoint-radius' as const, square, centre: foot, midpoint: at },
              premises: [
                { kind: 'square' as const, cycle: square },
                centre,
                { kind: 'division' as const, point: at, a: edge[0], b: edge[1], t: HALF },
                length(...edge),
              ],
              conditions: [],
            };
            rows.push(...[orthogonal([foot, at], edge), length(foot, at)].map((target) => ({ target, obligation })));
          }
      }
      if (ring.regular && ring.cycle.length === 3) {
        const vertex = ring.cycle.find((p) => !edge.includes(p))!;
        const obligation = {
          binding: { kind: 'metric.isosceles-altitude' as const, vertex, a: edge[0], b: edge[1], midpoint: at },
          premises: [
            { kind: 'division' as const, point: at, a: edge[0], b: edge[1], t: HALF },
            length(vertex, edge[0]),
            length(vertex, edge[1]),
            length(...edge),
          ],
          conditions: [],
        };
        rows.push(...[orthogonal([vertex, at], edge), length(vertex, at)].map((target) => ({ target, obligation })));
      }
    }
    const first = target.kind === 'dihedral' ? target.first : slanted === target.first ? point : foot;
    const second = target.kind === 'dihedral' ? target.second : slanted === target.first ? foot : point;
    const ray: ClaimPattern = { kind: 'angle', target: { kind: 'rays', at, first, second } };
    const [u, v] = [at, point].sort(compare);
    for (const kind of ['angle.right-ratio', 'angle.right-tangent'] as const)
      rows.push({
        target: ray,
        obligation: {
          binding: { kind, at, a: first, b: second, right: foot },
          premises: [orthogonal([foot, u], [foot, v]), length(foot, u), length(foot, v)],
          conditions: [],
        },
      });
    rows.push(...dihedralConclusionRows(target, edge, first, second, at));
    return {
      root: { kind: 'angle', target },
      auxiliaries: objects.auxiliaries,
      planes: objects.planes,
      metricFrame: techniqueMetricFrame(
        index,
        objects,
        [
          [foot, at],
          [foot, point],
          [point, at],
        ],
        [foot, at],
        work,
      ),
      normalGoals: [normal],
      formulaTargets: [ray],
      rows,
    };
  },
});
