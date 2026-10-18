/** Native edge orbits own fresh theorem demands, never another planner's proof state. */
import { stableKey } from '../claim/identity';
import type { LineRef, ProofSnapshot } from '../claim/types';
import type { ClaimDemand, DistanceRecipe } from '../planning/distanceTypes';
import { BOX_VERTEX_BITS } from '../planning/pointPlaneRecipes';
import { MetricSpine, metricLine as line, lengthDemand as length, orthogonalDemand as orthogonal } from '../planning/metricDemands';

const same = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: carrier, plane });

/** Two differently directed native edges have an endpoint connector along the remaining box axis. */
export function boxAxisEdges(base: ProofSnapshot, first: LineRef, second: LineRef): DistanceRecipe | null {
  const figure = base.figure;
  if (figure?.kind !== 'box') return null;
  const vertices = [...figure.bottom, ...figure.top];
  const bits = (point: string) => BOX_VERTEX_BITS[vertices.indexOf(point)];
  const axes = (a: string, b: string) => {
    const u = bits(a),
      v = bits(b);
    return u && v ? u.flatMap((bit, i) => (bit !== v[i] ? [i] : [])) : [];
  };
  const a = axes(...first),
    b = axes(...second);
  if (a.length !== 1 || b.length !== 1 || a[0] === b[0]) return null;
  for (const p of first)
    for (const q of second) {
      const connector = axes(p, q);
      if (connector.length !== 1 || connector[0] === a[0] || connector[0] === b[0]) continue;
      const plan = new MetricSpine(base);
      if (
        !plan.ensureLength(p, q) ||
        !plan.orthogonal([p, q], first) ||
        !plan.orthogonal([p, q], second) ||
        !plan.membership(p, { kind: 'line', line: first }) ||
        !plan.membership(q, { kind: 'line', line: second })
      )
        return null;
      plan.add({ kind: 'distance.lines-common-perpendicular', first, second, p, q }, [
        on(p, first),
        on(q, second),
        length(p, q),
        orthogonal([p, q], first),
        orthogonal([p, q], second),
      ]);
      return plan.finish('skew.box-axis-common-perpendicular');
    }
  return null;
}

function perpendicular(plan: MetricSpine, carrier: LineRef, first: LineRef, second: LineRef, plane: string, intersection: string): boolean {
  if (
    !plan.contained(first, plane) ||
    !plan.contained(second, plane) ||
    !plan.membership(intersection, { kind: 'line', line: first }) ||
    !plan.membership(intersection, { kind: 'line', line: second })
  )
    return false;
  for (const [a, b] of [
    [first, second],
    [second, first],
  ])
    plan.add({ kind: 'perpendicular.two-directions', line: carrier, first: a, second: b, plane, intersection }, [
      orthogonal(carrier, a),
      orthogonal(carrier, b),
      contained(a, plane),
      contained(b, plane),
      on(intersection, a),
      on(intersection, b),
    ]);
  return true;
}

/** AB versus CS reduces to A versus SCD; the axial right triangle derives its perpendicular. */
export function squarePyramidEdges(base: ProofSnapshot, first: LineRef, second: LineRef): DistanceRecipe | null {
  const figure = base.figure;
  if (figure?.kind !== 'regular-pyramid' || figure.base.length !== 4) return null;
  const cycle = figure.base,
    s = figure.apex;
  for (let i = 0; i < 4; i++)
    for (const direction of [1, -1]) {
      const [a, b, c, d] = Array.from({ length: 4 }, (_, j) => cycle[(i + direction * j + 8) % 4]);
      if (!same(first, [a, b]) || !same(second, [c, s])) continue;
      const axialCycle = [c, d, a, b] as const;
      const plan = new MetricSpine(base),
        edge = line(c, d),
        o = plan.centre(axialCycle),
        m = plan.addAux({ kind: 'midpoint', a: c, b: d }, 'M'),
        f = plan.addAux({ kind: 'foot-line', point: o, line: line(s, m) }, 'H'),
        axial = plan.carrier([s, o, m]),
        plane = plan.carrier([s, c, d]);
      if (!plan.construct(m) || !plan.construct(f) || !plan.ensureLength(c, d)) return null;
      const centre: ClaimDemand = { kind: 'polygon-centre', point: o, cycle: axialCycle };
      plan.add({ kind: 'regular.radius', cycle: axialCycle, centre: o, vertex: c, sideMidpoint: m }, [
        { kind: 'regular-polygon', cycle: axialCycle },
        centre,
        length(c, d),
        plan.division(m)!,
      ]);
      plan.add({ kind: 'pyramid.stated-height', apex: s, centre: o, base: figure.basePlane }, [centre]);
      plan.add({ kind: 'pyramid.height-direction', apex: s, centre: o, base: figure.basePlane }, [centre]);
      for (const carrier of [edge, line(o, m)]) {
        if (!plan.contained(carrier, figure.basePlane)) return null;
        plan.add({ kind: 'perpendicular.plane-direction', normal: line(s, o), line: carrier, plane: figure.basePlane }, [
          normal(line(s, o), figure.basePlane),
          contained(carrier, figure.basePlane),
        ]);
      }
      if (!perpendicular(plan, edge, line(s, o), line(o, m), axial, o)) return null;
      // The right-triangle altitude theorem supplies the metric without a coordinate distance.
      for (const [u, v] of [
        [s, m],
        [m, s],
      ]) {
        plan.add({ kind: 'metric.pythagoras', at: o, a: u, b: v }, [orthogonal([o, s], [o, m]), length(o, s), length(o, m)]);
        plan.add({ kind: 'metric.right-triangle-altitude', at: o, a: u, b: v, foot: f }, [
          orthogonal([o, s], [o, m]),
          length(o, s),
          length(o, m),
          length(s, m),
          { kind: 'foot-line', point: o, line: line(s, m), foot: f },
        ]);
      }
      for (const carrierPlane of [axial, plane]) {
        if (!plan.contained(line(s, m), carrierPlane)) return null;
        plan.add({ kind: 'incidence.point-on-contained-line', point: f, line: line(s, m), plane: carrierPlane }, [
          on(f, line(s, m)),
          contained(line(s, m), carrierPlane),
        ]);
      }
      // F belongs to the axial section by its defining carrier; OF is then perpendicular to CD.
      plan.add({ kind: 'incidence.line-in-plane', line: line(o, f), plane: axial }, [
        member(o, axial),
        member(f, axial),
        ...plan.evidence([o, f]),
      ]);
      plan.add({ kind: 'perpendicular.plane-direction', normal: edge, line: line(o, f), plane: axial }, [
        normal(edge, axial),
        contained(line(o, f), axial),
      ]);
      if (!perpendicular(plan, line(o, f), edge, line(s, m), plane, m)) return null;
      plan.add({ kind: 'distance.perpendicular', point: o, foot: f, plane }, [member(f, plane), normal(line(o, f), plane), length(o, f)]);
      if (!plan.membership(c, { kind: 'plane', plane })) return null;
      plan.add({ kind: 'distance.affine-scale', point: o, a: c, b: a, plane, inverse: true }, [
        member(c, plane),
        plan.division(o)!,
        { kind: 'distance-sq', point: o, plane },
      ]);
      // The native triangular face proves that CS and CD are not parallel; no angle measure is needed.
      const triangle = cycle[(cycle.indexOf(c) + 1) % 4] === d ? ([c, d, s] as const) : ([d, c, s] as const);
      plan.add({ kind: 'section.native-face', cycle: triangle, plane });
      plan.add({ kind: 'section.noncollinear', cycle: triangle, triangle }, [{ kind: 'convex-polygon', cycle: triangle }]);
      plan.add({ kind: 'section.nonparallel', first: second, second: edge, triangle }, [{ kind: 'noncollinear', triangle }]);
      const transport: ClaimDemand = { kind: 'parallel-directions', first, second: edge };
      plan.add({ kind: 'regular.parallel-chords', cycle, first, second: edge }, [{ kind: 'regular-polygon', cycle }]);
      if (!plan.contained(second, plane) || !plan.contained(edge, plane) || !plan.membership(a, { kind: 'line', line: first })) return null;
      plan.add({ kind: 'distance.lines-plane', first: second, second: first, plane, carrier: edge, point: a }, [
        contained(second, plane),
        contained(edge, plane),
        transport,
        on(a, first),
        { kind: 'not-parallel-directions', first: second, second: edge },
        { kind: 'distance-sq', point: a, plane },
      ]);
      return plan.finish('skew.square-pyramid-parallel-plane');
    }
  return null;
}
