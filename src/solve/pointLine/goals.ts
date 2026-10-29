/** Family-owned open point-line programs, including the ordinary measured-altitude continuation. */
import { radEq, radFromRat, radIsZero } from '../../math/rad';
import { rat } from '../../math/rational';
import { vSub, vDot, vEq, vScale, vAdd } from '../../math/vec3';
import { stableKey } from '../claim/identity';
import type { ClaimPattern, LineRef, Triple, Square } from '../claim/types';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole } from '../planning/techniques/types';
import { distanceScheme, line, length, on, member, contained, orthogonal } from '../planning/techniques/distanceSchemes';
import type { StructuralIndex } from '../planning/structure/types';

interface FootRole extends TechniqueRole {
  readonly foot?: string;
  readonly midpoint?: true;
}
interface PlaneRole extends TechniqueRole {
  readonly plane: Triple;
  readonly projection: string;
}
const half = radFromRat(rat(1, 2));
const rootOf = (point: string, carrier: LineRef): ClaimPattern => ({ kind: 'distance-to-line-sq', point, line: carrier });
function finishDistance(s: ReturnType<typeof distanceScheme>, point: string, carrier: LineRef, foot: string) {
  const root = rootOf(point, carrier);
  s.add(
    root,
    { kind: 'distance.to-line', point, line: carrier, foot },
    point === foot ? [on(point, carrier)] : [{ kind: 'foot-line', point, line: carrier, foot }, length(point, foot)],
  );
  return s.finish(root);
}
function* directRoles(point: string, carrier: LineRef, index: StructuralIndex): Iterable<FootRole> {
  if (index.onLine(carrier).includes(point)) {
    yield { key: techniqueRoleKey(point), constructions: 0, foot: point };
    return;
  }
  const foot = index.footOnLine(point, carrier);
  if (foot) {
    // A positional locator may name another diagonal's midpoint; the target carrier owns its own open construction.
    const ends = carrier.map((point) => index.position(point)),
      position = index.position(foot);
    if (position && ends.every(Boolean) && vEq(position, vScale(vAdd(ends[0]!, ends[1]!), half)))
      yield { key: techniqueRoleKey('carrier-midpoint', ...carrier), constructions: 1, midpoint: true };
  }
  if (foot) yield { key: techniqueRoleKey(foot), constructions: index.virtual.has(foot) ? 1 : 0, foot };
  yield { key: techniqueRoleKey(point, ...carrier), constructions: 1 };
}
export const pointLineMetric = defineGoalTechnique<FootRole>({
  language: 'goal-graph',
  id: 'point-line.metric-foot',
  goals: ['distance-point-line'],
  argument: 'geometry',
  roles: (goal, index) => (goal.kind === 'distance-point-line' ? directRoles(goal.point, goal.line, index) : []),
  propose(goal, role, index, work) {
    if (goal.kind !== 'distance-point-line') return null;
    const s = distanceScheme(index, work),
      carrier = line(...goal.line),
      point = goal.point;
    if (role.foot === point) return finishDistance(s, point, carrier, point);
    if (!role.foot && !role.midpoint) return finishDistance(s, point, carrier, s.altitude(point, carrier));
    const foot = role.midpoint
      ? s.objects.construct({ kind: 'midpoint', a: carrier[0], b: carrier[1] }, 'H')
      : s.objects.point(role.foot!, 'H');
    s.segments.push(carrier, line(point, foot), ...carrier.map((p) => line(point, p)));
    const d = index.base.points[foot]?.definition ?? s.objects.auxiliaries[foot]?.definition;
    if (d && (d.kind === 'midpoint' || d.kind === 'division')) {
      const t = d.kind === 'midpoint' ? half : d.t;
      if (radEq(t, half)) {
        const premises: ClaimPattern[] = [
          { kind: 'division', point: foot, a: d.a, b: d.b, t },
          length(point, d.a),
          length(point, d.b),
          length(d.a, d.b),
        ];
        const binding = { kind: 'metric.isosceles-altitude' as const, vertex: point, a: d.a, b: d.b, midpoint: foot };
        s.add(length(point, foot), binding, premises);
        s.add(orthogonal(line(point, foot), carrier), binding, premises);
      }
    }
    return finishDistance(s, point, carrier, foot);
  },
});
export const pointLineAltitude = defineGoalTechnique<TechniqueRole>({
  language: 'goal-graph',
  id: 'goal.point-line-altitude',
  goals: ['distance-point-line'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind === 'distance-point-line' && !index.onLine(goal.line).includes(goal.point))
      yield { key: techniqueRoleKey(goal.point, ...goal.line), constructions: 1 };
  },
  propose(goal, _role, index, work) {
    if (goal.kind !== 'distance-point-line') return null;
    const s = distanceScheme(index, work),
      carrier = line(...goal.line);
    const foot = s.objects.construct({ kind: 'foot-line', point: goal.point, line: carrier }, 'H');
    s.segments.push(carrier, line(goal.point, carrier[0]), line(goal.point, carrier[1]));
    s.add(length(goal.point, foot), { kind: 'metric.foot-line-lengths', point: goal.point, a: carrier[0], b: carrier[1], foot }, [
      { kind: 'foot-line', point: goal.point, line: carrier, foot },
      length(...carrier),
      length(goal.point, carrier[0]),
      length(goal.point, carrier[1]),
    ]);
    return { ...finishDistance(s, goal.point, carrier, foot), declaredTargets: [length(goal.point, foot)] };
  },
});
export const pointLineThree = defineGoalTechnique<PlaneRole>({
  language: 'goal-graph',
  id: 'point-line.three-perpendiculars',
  goals: ['distance-point-line'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'distance-point-line') return;
    const cycles = [
      ...new Map(
        [...index.structure.faces, ...index.structure.rings.map((r) => r.cycle)].map((cycle) => [stableKey([...cycle].sort()), cycle]),
      ).values(),
    ];
    for (const cycle of cycles) {
      const plane = [cycle[0], cycle[1], cycle[2]] as Triple,
        members = new Set(index.pointsIn(plane));
      if (!goal.line.every((p) => members.has(p))) continue;
      const projection = index.foot(goal.point, plane);
      if (!projection || projection === goal.point) continue;
      yield { key: techniqueRoleKey(...plane, projection), constructions: index.virtual.has(projection) ? 1 : 0, plane, projection };
    }
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'distance-point-line') return null;
    const s = distanceScheme(index, work),
      point = goal.point,
      carrier = line(...goal.line);
    const projection = s.objects.point(role.projection, 'O'),
      plane = s.objects.plane(role.plane);
    const normal = s.normal(line(point, projection), role.plane);
    const foot = index.onLine(carrier).includes(projection)
      ? projection
      : s.altitude(projection, carrier, index.footOnLine(projection, carrier) ?? undefined);
    if (foot === projection) {
      s.add(
        orthogonal(line(point, foot), carrier),
        { kind: 'perpendicular.plane-direction', normal: line(point, foot), line: carrier, plane },
        [normal, contained(carrier, plane)],
      );
    } else {
      const footClaim = { kind: 'foot-line' as const, point, line: carrier, foot };
      s.add(footClaim, { kind: 'perpendicular.three', point, projection, foot, plane, line: carrier }, [
        { kind: 'foot-plane', point, plane, foot: projection },
        member(projection, plane),
        contained(carrier, plane),
        { kind: 'foot-line', point: projection, line: carrier, foot },
      ]);
      const projected = line(projection, foot);
      s.add(
        orthogonal(line(point, projection), projected),
        { kind: 'perpendicular.plane-direction', normal: line(point, projection), line: projected, plane },
        [normal, contained(projected, plane)],
      );
      s.add(length(point, foot), { kind: 'metric.pythagoras', at: projection, a: point, b: foot }, [
        orthogonal(line(point, projection), projected),
        length(point, projection),
        length(projection, foot),
      ]);
    }
    // The projected altitude is this technique's geometric witness, not merely a locator for an unrelated perpendicular.
    // Its original hypotheses remain open, while the declared isosceles producer owns its perpendicular conclusion.
    const declaredTargets: ClaimPattern[] = s.rows
      .filter(
        ({ target, obligation: { binding } }) =>
          target.kind === 'orthogonal-directions' &&
          binding.kind === 'metric.isosceles-altitude' &&
          binding.vertex === projection &&
          binding.midpoint === foot,
      )
      .map(({ target }) => target);
    for (const ring of index.structure.rings) {
      if (!ring.square || ring.cycle.length !== 4 || index.centre(ring.cycle) !== projection) continue;
      const at = ring.cycle.indexOf(carrier[0]);
      const step = [1, -1].find((step) => ring.cycle[(at + step + 4) % 4] === carrier[1]);
      if (at < 0 || !step) continue;
      const square = [0, 1, 2, 3].map((i) => ring.cycle[(at + step * i + 4) % 4]) as unknown as Square;
      const definition = index.base.points[projection]?.definition ?? s.objects.auxiliaries[projection]?.definition;
      const midpoint = index.base.points[foot]?.definition ?? s.objects.auxiliaries[foot]?.definition;
      if (
        !definition ||
        !midpoint ||
        !['midpoint', 'division'].includes(definition.kind) ||
        !['midpoint', 'division'].includes(midpoint.kind)
      )
        continue;
      const division = (p: string, d: typeof definition): ClaimPattern => {
        if (d.kind !== 'midpoint' && d.kind !== 'division') throw Error('Expected a division role');
        return { kind: 'division', point: p, a: d.a, b: d.b, t: d.kind === 'midpoint' ? half : d.t };
      };
      const squareClaim: ClaimPattern = { kind: 'square', cycle: square };
      const centre: ClaimPattern = { kind: 'centre', point: projection, square };
      s.add(centre, { kind: 'square.centre', square, centre: projection }, [squareClaim, division(projection, definition)]);
      const radius = { kind: 'square.midpoint-radius' as const, square, centre: projection, midpoint: foot };
      const premises = [squareClaim, centre, division(foot, midpoint), length(...carrier)];
      s.add(length(projection, foot), radius, premises);
      s.add(orthogonal(line(projection, foot), carrier), radius, premises);
      declaredTargets.push(normal, length(point, projection));
      s.add(normal, { kind: 'pyramid.height-direction', apex: point, centre: projection, base: plane }, [centre]);
      s.add(length(point, projection), { kind: 'pyramid.stated-height', apex: point, centre: projection, base: plane }, [centre]);
    }
    s.segments.push(line(point, projection), line(point, foot));
    return { ...finishDistance(s, point, carrier, foot), declaredTargets };
  },
});

interface EndpointRole extends TechniqueRole {
  readonly cycle: readonly string[];
  readonly projection: string;
  readonly elevated: string;
  readonly vertex: string;
}
/** A source normal lifts the endpoint altitude of a regular ring into a right triangle. */
export const pointLineEndpoint = defineGoalTechnique<EndpointRole>({
  language: 'goal-graph',
  id: 'point-line.endpoint-altitude',
  goals: ['distance-point-line'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'distance-point-line') return;
    for (const { cycle, regular } of index.structure.rings) {
      if (!regular || !cycle.includes(goal.point)) continue;
      for (const vertex of goal.line) {
        if (!cycle.includes(vertex)) continue;
        const elevated = goal.line.find((p) => p !== vertex)!;
        const projection = index.foot(elevated, [cycle[0], cycle[1], cycle[2]]);
        if (!projection || projection === elevated || !cycle.includes(projection)) continue;
        const point = index.position(goal.point)!,
          a = index.position(vertex)!,
          b = index.position(projection)!;
        const u = vSub(a, point),
          v = vSub(b, point);
        if (!radIsZero(vDot(u, v))) continue;
        yield { key: techniqueRoleKey(...cycle, vertex, projection, elevated), constructions: 1, cycle, projection, elevated, vertex };
      }
    }
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'distance-point-line') return null;
    const s = distanceScheme(index, work),
      point = goal.point,
      carrier = line(...goal.line);
    const base = [role.cycle[0], role.cycle[1], role.cycle[2]] as Triple,
      plane = s.objects.plane(base);
    const diagonal = line(point, role.vertex),
      side = line(point, role.projection);
    const normal = s.normal(line(role.elevated, role.projection), base);
    const planarFoot = { kind: 'foot-line' as const, point: role.projection, line: diagonal, foot: point };
    const premises: ClaimPattern[] = [{ kind: 'regular-polygon', cycle: role.cycle }, on(point, side), length(...side)];
    const binding = { kind: 'regular.side-altitude' as const, cycle: role.cycle, vertex: role.vertex, side, foot: point };
    s.add(orthogonal(diagonal, side), binding, premises);
    s.add(length(point, role.vertex), binding, premises);
    s.add(planarFoot, { kind: 'projection.foot-line', point: role.projection, line: diagonal, foot: point }, [
      on(point, diagonal),
      orthogonal(diagonal, side),
    ]);
    s.add(
      orthogonal(line(point, role.elevated), diagonal),
      { kind: 'perpendicular.three', point: role.elevated, projection: role.projection, foot: point, plane, line: diagonal },
      [
        { kind: 'foot-plane', point: role.elevated, plane, foot: role.projection },
        member(role.projection, plane),
        contained(diagonal, plane),
        planarFoot,
      ],
    );
    const lifted = length(point, role.elevated),
      carrierLength = length(...carrier);
    const vertical = line(role.elevated, role.projection);
    s.add(orthogonal(vertical, side), { kind: 'perpendicular.plane-direction', normal: vertical, line: side, plane }, [
      normal,
      contained(side, plane),
    ]);
    s.add(lifted, { kind: 'metric.pythagoras', at: role.projection, a: point, b: role.elevated }, [
      orthogonal(vertical, side),
      length(...side),
      length(...vertical),
    ]);
    s.add(carrierLength, { kind: 'metric.pythagoras', at: point, a: carrier[0], b: carrier[1] }, [
      orthogonal(line(point, carrier[0]), line(point, carrier[1])),
      length(point, carrier[0]),
      length(point, carrier[1]),
    ]);
    const foot = s.objects.construct({ kind: 'foot-line', point, line: carrier }, 'H');
    const altitude = length(point, foot);
    s.add(altitude, { kind: 'metric.right-triangle-altitude', at: point, a: carrier[0], b: carrier[1], foot }, [
      orthogonal(line(point, carrier[0]), line(point, carrier[1])),
      length(point, carrier[0]),
      length(point, carrier[1]),
      carrierLength,
      { kind: 'foot-line', point, line: carrier, foot },
    ]);
    s.segments.push(side, diagonal, line(role.projection, role.elevated), line(point, role.elevated), line(point, foot));
    return { ...finishDistance(s, point, carrier, foot), declaredTargets: [lifted, carrierLength, altitude] };
  },
});

const POINT_LINE_SCHEMES = Object.freeze([pointLineMetric, pointLineThree, pointLineEndpoint, pointLineAltitude]);
let scoped: readonly import('../planning/techniques/types').GoalTechnique[] | undefined;
/** Engineering catalogue override, independent of the registered cross-family techniques. */
export function withPointLineSchemes<T>(schemes: readonly import('../planning/techniques/types').GoalTechnique[], run: () => T): T {
  const outer = scoped;
  scoped = schemes;
  try {
    return run();
  } finally {
    scoped = outer;
  }
}
export const pointLineSchemes = () => scoped ?? POINT_LINE_SCHEMES;
