/**
 * `angle.planes.foot-perpendicular`: the angle between two planes read at the foot of a known perpendicular. A point P of one
 * plane has a foot F on the other; FH is dropped to the common line from F where FH ⟂ line is a planar fact; PH ⟂ line by the
 * theorem of three perpendiculars, and the angle PHF of the right triangle PFH is the linear angle. Roles come from the
 * structural index (points of a plane with a foot in the other, the foot of F on the line); the prover justifies each one.
 */
import { radDiv, radFromRat } from '../../../math/rad';
import { rat } from '../../../math/rational';
import { vDivide, vDot, vEq, vMid, vSub } from '../../../math/vec3';
import { compare } from '../../claim/identity';
import { resolvePoint } from '../../claim/truth';
import type { LineRef, PlaneId, PointId, Triple } from '../../claim/types';
import { readsByTangent } from '../../rules/angleMetric';
import type { ClaimDemand } from '../demandTypes';
import { lengthDemand, metricLine, orthogonalDemand, type MetricSpine } from '../metricDemands';
import { containedIn, ensureMember } from '../schoolConstructions';
import type { PlaneInput, StructuralIndex } from '../structure/types';
import { defineTechnique, techniqueRoleKey, type TechniqueRole } from './types';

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

export const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
export const inPlane = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });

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

/** A foot-line point is a division of the edge once the lengths of the right triangle PAB give its share. */
export function footLineLengths(s: MetricSpine, side: string, edge: LineRef, foot: string): boolean {
  if (!s.ensureLength(...edge) || !edge.every((end) => s.ensureLength(side, end))) return false;
  s.add({ kind: 'metric.foot-line-lengths', point: side, a: edge[0], b: edge[1], foot }, [
    { kind: 'foot-line', point: side, line: edge, foot },
    lengthDemand(...edge),
    ...edge.map((end) => lengthDemand(side, end)),
  ]);
  // The right angle at F makes H the foot of the altitude of a right triangle, which the board writes shorter.
  if (s.orthogonal(metricLine(side, edge[0]), metricLine(side, edge[1])))
    s.add({ kind: 'metric.right-triangle-altitude', at: side, a: edge[0], b: edge[1], foot }, [
      orthogonalDemand([side, edge[0]], [side, edge[1]]),
      lengthDemand(...edge),
      ...edge.map((end) => lengthDemand(side, end)),
      { kind: 'foot-line', point: side, line: edge, foot },
    ]);
  const p = resolvePoint(s.snapshot, foot),
    a = resolvePoint(s.snapshot, edge[0]),
    b = resolvePoint(s.snapshot, edge[1]);
  if (!p || !a || !b) return false;
  const direction = vSub(b, a),
    t = radDiv(vDot(vSub(p, a), direction), vDot(direction, direction));
  if (!t) return false;
  s.registerDivision(foot, edge[0], edge[1], t);
  return true;
}

/** The index point on the edge, named by the edge when it is the midpoint of its ends (the centre of a square is the midpoint of either diagonal). */
function pointOnEdge(s: MetricSpine, id: PointId, edge: LineRef): string | null {
  const position = s.index.position(id),
    [a, b] = edge.map((end) => s.index.position(end));
  if (position && a && b && vEq(position, vMid(a, b))) {
    const midpoint = s.addAux({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'H');
    return s.construct(midpoint) ? midpoint : null;
  }
  return s.indexPoint(id);
}

/** The centroid F of a triangle, named from the midpoint H of one side: F lies two thirds along the median from the opposite vertex. */
function centroidThrough(s: MetricSpine, foot: PointId, at: string): string | null {
  const [f, h] = [s.index.position(foot), s.index.position(at)];
  if (!f || !h || s.division(at)?.t === undefined) return null;
  for (const vertex of s.index.domain) {
    const position = s.index.position(vertex);
    if (!position || !vEq(vDivide(position, h, rat(2n, 1n), rat(1n, 1n)), f)) continue;
    const centre = s.addAux({ kind: 'division', a: vertex, b: at, t: radFromRat(rat(2n, 3n)) }, 'O');
    return s.construct(centre) ? centre : null;
  }
  return null;
}

export const footPerpendicular = defineTechnique<FootRole>({
  id: 'angle.planes.foot-perpendicular',
  goals: ['angle'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'angle') return;
    const line = dihedral(goal.target, index);
    if (line) yield* footRoles(index, line, goal.target);
  },
  build(goal, role, s) {
    if (goal.kind !== 'angle') return false;
    const target = goal.target;
    if (target.kind !== 'planes' && target.kind !== 'dihedral') return false;
    const edgePoints = role.edge.map((id) => s.indexPoint(id));
    if (edgePoints.some((id) => !id)) return false;
    const edge = metricLine(edgePoints[0]!, edgePoints[1]!);
    const planeOf = (input: PlaneInput) =>
      typeof input === 'string' ? input : s.carrier(input.map((id) => s.indexPoint(id)!) as unknown as Triple);
    const slanted = planeOf(role.slanted),
      ground = planeOf(role.ground);
    const point = s.indexPoint(role.point);
    if (!point) return false;
    // The foot H of F on the edge comes first when the index names it, so that a triangle's centre can be built from it.
    let at: string | null = role.at ? pointOnEdge(s, role.at, edge) : null;
    if (role.at && !at) return false;
    // The perpendicular PF to the ground plane.
    const foot = s.foot(point, ground, at ? (centroidThrough(s, role.foot, at) ?? undefined) : undefined);
    if (!foot || foot === point) return false;
    if (!at) {
      at = s.addAux({ kind: 'foot-line', point: foot, line: edge }, 'H');
      if (!s.construct(at) || !footLineLengths(s, foot, edge, at)) return false;
    }
    if (!at || at === foot) return false;
    if (!s.membership(at, { kind: 'line', line: edge }) || !containedIn(s, edge, ground) || !containedIn(s, metricLine(at, foot), ground))
      return false;
    if (role.at && !s.orthogonal([foot, at], edge)) return false;
    s.add({ kind: 'projection.foot-line', point: foot, foot: at, line: edge }, [on(at, edge), orthogonalDemand([at, foot], edge)]);
    // PH ⟂ edge by the theorem of three perpendiculars.
    s.add({ kind: 'perpendicular.three', point, projection: foot, foot: at, plane: ground, line: edge }, [
      { kind: 'foot-plane', point, plane: ground, foot },
      inPlane(foot, ground),
      { kind: 'line-in-plane', line: edge, plane: ground },
      { kind: 'foot-line', point: foot, line: edge, foot: at },
    ]);
    s.add({ kind: 'perpendicular.plane-direction', normal: metricLine(point, foot), line: metricLine(at, foot), plane: ground }, [
      { kind: 'line-perp-plane', line: metricLine(point, foot), plane: ground },
      { kind: 'line-in-plane', line: metricLine(at, foot), plane: ground },
    ]);
    // The right triangle PFH gives the angle PHF.
    if (!s.ensureLength(foot, at) || !s.ensureLength(foot, point)) return false;
    for (const [a, b] of [
      [foot, point],
      [point, foot],
    ])
      s.add({ kind: readsByTangent(s.snapshot, at, a, b, foot) ? 'angle.right-tangent' : 'angle.right-ratio', at, a, b, right: foot }, [
        orthogonalDemand([foot, at], [foot, point]),
        lengthDemand(foot, at),
        lengthDemand(foot, point),
      ]);
    if (target.kind === 'planes') {
      const [firstPlane, secondPlane] = [target.first, target.second];
      const slantedFirst = slanted === firstPlane;
      const firstSide = slantedFirst ? point : foot,
        secondSide = slantedFirst ? foot : point;
      for (const plane of [firstPlane, secondPlane]) for (const end of edge) if (!ensureMember(s, end, plane)) return false;
      if (!ensureMember(s, point, slanted) || !ensureMember(s, foot, ground)) return false;
      s.add(
        {
          kind: 'angle.linear-dihedral',
          edge,
          first: firstSide,
          second: secondSide,
          firstFoot: at,
          secondFoot: at,
          translated: secondSide,
        },
        [
          on(at, edge),
          orthogonalDemand([at, firstSide], edge),
          orthogonalDemand([at, secondSide], edge),
          { kind: 'angle', target: { kind: 'rays', at, first: firstSide, second: secondSide } },
        ],
      );
      s.add({ kind: 'angle.planes', first: firstPlane, second: secondPlane, edge, firstSide, secondSide }, [
        ...edge.map((end) => inPlane(end, firstPlane)),
        ...edge.map((end) => inPlane(end, secondPlane)),
        inPlane(firstSide, firstPlane),
        inPlane(secondSide, secondPlane),
        { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSide, second: secondSide } },
      ]);
      return true;
    }
    const { first, second } = target;
    if (first !== point && second !== point) return false;
    s.add({ kind: 'angle.linear-dihedral', edge, first, second, firstFoot: at, secondFoot: at, translated: second }, [
      on(at, edge),
      orthogonalDemand([at, first], edge),
      orthogonalDemand([at, second], edge),
      { kind: 'angle', target: { kind: 'rays', at, first, second } },
    ]);
    return true;
  },
});
