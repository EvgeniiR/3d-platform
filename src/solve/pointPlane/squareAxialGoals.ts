/** A square's diagonal is perpendicular to the axial plane through the other diagonal. */
import { parseExact } from '../../math/parse';
import type { Square } from '../claim/types';
import { planeTriple } from '../claim/planes';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole } from '../planning/techniques/types';
import { distanceScheme, contained, length, line, member, on, orthogonal } from '../planning/techniques/distanceSchemes';
interface AxialRole extends TechniqueRole {
  readonly cycle: Square;
  readonly apex: string;
  readonly centre: string;
}
export const pointPlaneSquareAxial = defineGoalTechnique<AxialRole>({
  language: 'goal-graph',
  id: 'point-plane.square-axial',
  goals: ['distance-point-plane'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'distance-point-plane') return;
    const face = planeTriple(index.base, goal.plane);
    if (!face) return;
    for (const axis of index.structure.normals) {
      if (axis.source !== 'pyramid-axis' || axis.ring.length !== 4) continue;
      const cycle = axis.ring as Square,
        at = cycle.indexOf(goal.point);
      if (at < 0) continue;
      const apex = axis.line.find((p) => !cycle.includes(p) && index.base.points[p]);
      if (!apex) continue;
      if (![apex, cycle[(at + 1) % 4], cycle[(at + 3) % 4]].every((p) => face.includes(p))) continue;
      yield {
        key: techniqueRoleKey(...cycle, apex, goal.point),
        constructions: 1,
        cycle,
        apex,
        centre: axis.line.find((p) => p !== apex)!,
      };
    }
  },
  propose(goal, r, index, work) {
    if (goal.kind !== 'distance-point-plane') return null;
    const s = distanceScheme(index, work),
      o = s.objects.point(r.centre, 'O'),
      at = r.cycle.indexOf(goal.point);
    const [a, b, c] = r.cycle,
      base = s.objects.plane([a, b, c]),
      plane = goal.plane;
    const regular = { kind: 'regular-polygon' as const, cycle: r.cycle },
      centre = { kind: 'polygon-centre' as const, point: o, cycle: r.cycle };
    const division = { kind: 'division' as const, point: o, a, b: c, t: parseExact('1/2') };
    s.add(centre, { kind: 'regular.centre', cycle: r.cycle, centre: o }, [regular, division]);
    const axis = line(r.apex, o),
      radial = line(goal.point, o),
      across = line(o, r.cycle[(at + 1) % 4]);
    const normal = { kind: 'line-perp-plane' as const, line: axis, plane: base };
    s.add(normal, { kind: 'pyramid.height-direction', apex: r.apex, centre: o, base }, [centre]);
    s.add(orthogonal(axis, radial), { kind: 'perpendicular.plane-direction', normal: axis, line: radial, plane: base }, [
      normal,
      contained(radial, base),
    ]);
    s.add(orthogonal(radial, across), { kind: 'square.diagonals', square: r.cycle, centre: o }, [
      { kind: 'square', cycle: r.cycle },
      centre,
    ]);
    const targetNormal = { kind: 'line-perp-plane' as const, line: radial, plane };
    s.add(targetNormal, { kind: 'perpendicular.two-directions', line: radial, first: axis, second: across, plane, intersection: o }, [
      orthogonal(radial, axis),
      orthogonal(radial, across),
      contained(axis, plane),
      contained(across, plane),
      on(o, axis),
      on(o, across),
    ]);
    const root = { kind: 'distance-sq' as const, point: goal.point, plane };
    s.add(root, { kind: 'distance.perpendicular', point: goal.point, foot: o, plane }, [
      member(o, plane),
      targetNormal,
      length(goal.point, o),
    ]);
    s.metricFrame([...r.cycle, r.apex, o]);
    return s.finish(root);
  },
});
