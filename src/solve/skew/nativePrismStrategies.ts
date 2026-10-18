/** Native right-prism distances reduce to a proved altitude inside either base. */
import { stableKey } from '../claim/identity';
import type { LineRef, ProofSnapshot, Triple } from '../claim/types';
import type { ClaimDemand, DistanceRecipe } from '../planning/distanceTypes';
import { MetricSpine, metricLine as line, lengthDemand as length, orthogonalDemand as orthogonal } from '../planning/metricDemands';

const same = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });

/** The base altitude joins the chord to the lateral edge and is perpendicular to both. */
export function prismBaseChordLateralEdge(base: ProofSnapshot, first: LineRef, second: LineRef): DistanceRecipe | null {
  const figure = base.figure;
  if (figure?.kind !== 'regular-prism' || ![3, 4, 6].includes(figure.bottom.length)) return null;
  const index = figure.bottom.findIndex((point, i) => same(second, [point, figure.top[i]]));
  if (index < 0) return null;
  const cycle = [figure.bottom, figure.top].find((ring) => first.every((point) => ring.includes(point)));
  if (!cycle) return null;
  const c = cycle[index],
    [a, b] = first;
  if (first.includes(c)) return null;
  const plan = new MetricSpine(base),
    plane = plan.carrier(cycle.slice(0, 3) as unknown as Triple);
  const adjacent = (u: string, v: string) => [1, cycle.length - 1].includes(Math.abs(cycle.indexOf(u) - cycle.indexOf(v)));
  // A chord through the antipode of c has a right inscribed angle at its other endpoint.
  // This is a theorem about the declared cyclic order, not a coincident-coordinate foot lookup.
  const antipode = cycle[(cycle.indexOf(c) + cycle.length / 2) % cycle.length];
  const inscribed = cycle.length === 6 && first.includes(antipode);
  const endpoint = inscribed
    ? first.find((point) => point !== antipode)
    : cycle.length === 4 && adjacent(a, b)
      ? first.find((point) => adjacent(point, c))
      : undefined;
  const foot = endpoint ?? plan.addAux({ kind: 'foot-line', point: c, line: first }, 'H');
  if (endpoint) {
    if (inscribed)
      plan.add({ kind: 'regular.inscribed-right-angle', cycle, diameter: line(c, antipode), vertex: foot }, [
        { kind: 'regular-polygon', cycle },
      ]);
    if (
      !plan.ensureLength(c, foot) ||
      (!inscribed && !plan.orthogonal([c, foot], first)) ||
      !plan.membership(foot, { kind: 'line', line: first })
    )
      return null;
  } else {
    if (
      !plan.construct(foot) ||
      ![
        [a, b],
        [c, a],
        [c, b],
      ].every(([u, v]) => plan.ensureLength(u, v))
    )
      return null;
    plan.add({ kind: 'metric.foot-line-lengths', point: c, a, b, foot }, [
      { kind: 'foot-line', point: c, line: first, foot },
      length(a, b),
      length(c, a),
      length(c, b),
    ]);
  }
  if (!plan.contained(first, plane) || !plan.membership(c, { kind: 'plane', plane })) return null;
  plan.add({ kind: 'incidence.point-on-contained-line', point: foot, line: first, plane }, [
    { kind: 'on-line', point: foot, line: first },
    contained(first, plane),
  ]);
  const altitude = line(c, foot);
  plan.add({ kind: 'incidence.line-in-plane', line: altitude, plane }, [
    member(c, plane),
    member(foot, plane),
    ...plan.evidence([c, foot]),
  ]);
  plan.add({ kind: 'perpendicular.plane-direction', normal: second, line: altitude, plane }, [
    { kind: 'line-perp-plane', line: second, plane },
    contained(altitude, plane),
  ]);
  if (!plan.membership(c, { kind: 'line', line: second })) return null;
  plan.add({ kind: 'distance.lines-common-perpendicular', first, second, p: foot, q: c }, [
    { kind: 'on-line', point: foot, line: first },
    { kind: 'on-line', point: c, line: second },
    length(c, foot),
    orthogonal(altitude, first),
    orthogonal(altitude, second),
  ]);
  return plan.finish('skew.prism-base-chord-lateral-edge');
}
