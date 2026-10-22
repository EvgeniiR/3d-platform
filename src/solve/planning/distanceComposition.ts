/** Reusable theorem-request composition for school distances; exact positions only reject candidates. */
import { radDiv, radIsZero } from '../../math/rad';
import { vDot, vEq, vLenSq, vSub } from '../../math/vec3';
import { compare, immutable, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import { resolvePoint } from '../claim/truth';
import type { LineRef, ProofSnapshot } from '../claim/types';
import { MetricSpine, lengthDemand, metricLine, orthogonalDemand } from './metricDemands';
import type { ClaimDemand, DistanceRecipe } from './distanceTypes';
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
const contained = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line, plane });
const normal = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line, plane });
const footClaim = (point: string, line: LineRef, foot: string): ClaimDemand => ({ kind: 'foot-line', point, line, foot });
/** This helper only assembles requests around the shared native/affine metric planner. */
export class DistanceComposition {
  readonly metric: MetricSpine;
  constructor(base: ProofSnapshot) {
    this.metric = new MetricSpine(base);
  }
  get snapshot() {
    return this.metric.snapshot;
  }
  nonzero(a: string, b: string): boolean {
    const p = resolvePoint(this.snapshot, a),
      q = resolvePoint(this.snapshot, b);
    return !!p && !!q && !vEq(p, q);
  }
  isRight(first: LineRef, second: LineRef): boolean {
    const p = [...first, ...second].map((id) => resolvePoint(this.snapshot, id));
    return p.every(Boolean) && this.nonzero(...first) && this.nonzero(...second) && radIsZero(vDot(vSub(p[1]!, p[0]!), vSub(p[3]!, p[2]!)));
  }
  right(at: string, a: string, b: string): boolean {
    const m = this.metric;
    if (!this.isRight([at, a], [at, b])) return false;
    if (m.orthogonal(metricLine(at, a), metricLine(at, b))) return true;
    // All three independent side derivations precede the converse request.
    if (
      ![
        [at, a],
        [at, b],
        [a, b],
      ].every(([x, y]) => m.ensureLength(x, y))
    )
      return false;
    const [first, second] = metricLine(a, b);
    m.add({ kind: 'metric.pythagoras-converse', at, a: first, b: second }, [lengthDemand(at, a), lengthDemand(at, b), lengthDemand(a, b)]);
    return true;
  }
  membership(point: string, plane: string): boolean {
    const m = this.metric;
    const d = this.snapshot.points[point]?.definition;
    if (planeTriple(this.snapshot, plane)?.includes(point)) return m.membership(point, { kind: 'plane', plane });
    if (d?.kind === 'foot-line' && this.lineIn(d.line, plane)) {
      m.add({ kind: 'incidence.point-on-contained-line', point, line: d.line, plane }, [on(point, d.line), contained(d.line, plane)]);
      return true;
    }
    if (d?.kind === 'translation' && [d.origin, d.from, d.to].every((id) => this.membership(id, plane))) {
      m.add({ kind: 'incidence.translation', point, origin: d.origin, from: d.from, to: d.to, plane }, [
        ...m.evidence([point]),
        ...[d.origin, d.from, d.to].map((id) => member(id, plane)),
      ]);
      return true;
    }
    return m.membership(point, { kind: 'plane', plane });
  }
  onLine(point: string, line: LineRef): boolean {
    const d = this.snapshot.points[point]?.definition;
    if (d?.kind === 'foot-line' && stableKey(metricLine(...d.line)) === stableKey(metricLine(...line))) return this.metric.construct(point);
    return this.metric.membership(point, { kind: 'line', line });
  }
  parallelCarrier(first: LineRef, second: LineRef): boolean {
    if (!first.every((id) => this.onLine(id, second))) return false;
    this.metric.add(
      { kind: 'parallel.on-line', first, second },
      first.map((id) => on(id, second)),
    );
    return true;
  }
  lineIn(line: LineRef, plane: string): boolean {
    if (!line.every((id) => this.membership(id, plane))) return false;
    this.metric.add({ kind: 'incidence.line-in-plane', line, plane }, [
      ...line.map((id) => member(id, plane)),
      lengthDemand(...line),
      ...this.metric.evidence(line),
    ]);
    return true;
  }
  twoDirections(line: LineRef, first: LineRef, second: LineRef, plane: string, intersection: string): boolean {
    const m = this.metric;
    if (
      !this.lineIn(first, plane) ||
      !this.lineIn(second, plane) ||
      !this.onLine(intersection, first) ||
      !this.onLine(intersection, second)
    )
      return false;
    for (const [one, two] of [
      [first, second],
      [second, first],
    ] as const)
      m.add({ kind: 'perpendicular.two-directions', line, first: one, second: two, plane, intersection }, [
        orthogonalDemand(line, first),
        orthogonalDemand(line, second),
        contained(first, plane),
        contained(second, plane),
        on(intersection, first),
        on(intersection, second),
      ]);
    return true;
  }
  /** The altitude of a witnessed right triangle, with both legs derived independently. */
  rightAltitude(at: string, a: string, b: string): string | null {
    const m = this.metric;
    if (!this.isRight([at, a], [at, b]) || !m.ensureLength(at, a) || !m.ensureLength(at, b)) return null;
    const side = metricLine(a, b),
      foot = m.addAux({ kind: 'foot-line', point: at, line: side }, 'H');
    if (!m.construct(foot)) return null;
    m.add({ kind: 'metric.pythagoras', at, a, b }, [orthogonalDemand([at, a], [at, b]), lengthDemand(at, a), lengthDemand(at, b)]);
    m.add({ kind: 'metric.right-triangle-altitude', at, a, b, foot }, [
      orthogonalDemand([at, a], [at, b]),
      lengthDemand(at, a),
      lengthDemand(at, b),
      lengthDemand(a, b),
      footClaim(at, side, foot),
    ]);
    m.registerLength(a, b);
    m.registerLength(at, foot);
    return foot;
  }
  /** A normal to the section contained in the target plane proves their perpendicularity. */
  perpendicularSection(point: string, foot: string, edge: LineRef, section: string, plane: string, sectionNormal: LineRef): boolean {
    const m = this.metric,
      altitude = metricLine(point, foot);
    if (
      !this.lineIn(sectionNormal, plane) ||
      !this.lineIn(edge, plane) ||
      !this.lineIn(edge, section) ||
      !this.lineIn(altitude, section) ||
      !this.onLine(foot, edge) ||
      !this.onLine(foot, altitude)
    )
      return false;
    m.add({ kind: 'perpendicular.planes', first: plane, second: section, line: sectionNormal }, [
      contained(sectionNormal, plane),
      normal(sectionNormal, section),
    ]);
    m.add({ kind: 'perpendicular.plane-section', first: section, second: plane, edge, line: altitude, at: foot }, [
      { kind: 'planes-perpendicular', first: plane, second: section },
      contained(edge, section),
      contained(edge, plane),
      contained(altitude, section),
      orthogonalDemand(altitude, edge),
      on(foot, edge),
      on(foot, altitude),
      member(foot, section),
    ]);
    return this.read(point, foot, plane);
  }
  /** The central reflection is a theorem on a retained midpoint, independent of the measured distance. */
  centralTransfer(first: string, second: string, centre: string, plane: string): boolean {
    const m = this.metric,
      division = m.division(centre);
    if (!division || division.kind !== 'division') return false;
    m.add({ kind: 'distance.central-symmetry', first, second, centre, plane }, [division, member(centre, plane)]);
    m.add({ kind: 'distance.equal-transfer', point: first, other: second, plane }, [
      { kind: 'equal-plane-distances', first, second, plane },
      { kind: 'distance-sq', point: second, plane },
    ]);
    return true;
  }
  measuredFoot(point: string, carrier: LineRef, knownSides = false): string | null {
    const m = this.metric,
      [a, b] = metricLine(...carrier),
      line = metricLine(a, b);
    if (!m.noncollinear(point, a, b)) return null;
    if (
      !knownSides &&
      ![
        [point, a],
        [point, b],
        [a, b],
      ].every(([x, y]) => m.ensureLength(x, y))
    )
      return null;
    // Reuse requires semantic membership and an independent perpendicular proof, not positional aliasing.
    let foot = Object.keys(this.snapshot.points)
      .sort(compare)
      .find(
        (id) => this.isRight([point, id], line) && m.onLine(id, line) && this.onLine(id, line) && this.right(id, point, id === a ? b : a),
      );
    if (foot) {
      const support = metricLine(foot, foot === a ? b : a);
      if (stableKey(support) !== stableKey(line)) {
        if (!this.parallelCarrier(support, line)) return null;
        m.add({ kind: 'parallel.perpendicular-transfer', first: support, second: line, normal: metricLine(point, foot) }, [
          { kind: 'parallel-directions', first: support, second: line },
          orthogonalDemand([point, foot], support),
        ]);
      }
      m.add({ kind: 'projection.foot-line', point, line, foot }, [on(foot, line), orthogonalDemand([point, foot], line)]);
    } else {
      foot = m.addAux({ kind: 'foot-line', point, line }, 'H');
      if (!m.construct(foot)) return null;
    }
    m.add({ kind: 'metric.foot-line-lengths', point, a, b, foot }, [
      footClaim(point, line, foot),
      lengthDemand(a, b),
      lengthDemand(point, a),
      lengthDemand(point, b),
    ]);
    // The share is only a requested theorem output, never a source or a construction definition.
    const p = resolvePoint(this.snapshot, point)!,
      av = resolvePoint(this.snapshot, a)!,
      bv = resolvePoint(this.snapshot, b)!;
    const t = radDiv(vDot(vSub(p, av), vSub(bv, av)), vLenSq(vSub(bv, av)));
    if (!t) return null;
    if (!line.includes(foot)) m.registerDivision(foot, a, b, t);
    return foot;
  }
  read(point: string, foot: string, plane: string): boolean {
    if (!this.membership(foot, plane)) return false;
    const m = this.metric;
    m.add({ kind: 'projection.foot-plane', point, foot, plane }, [member(foot, plane), normal(metricLine(point, foot), plane)]);
    m.add({ kind: 'distance.from-foot', point, foot, plane }, [{ kind: 'foot-plane', point, foot, plane }, lengthDemand(point, foot)]);
    return true;
  }
  finish(id: string, argument: 'geometry' | 'volume' = 'geometry'): DistanceRecipe | null {
    const m = this.metric,
      count = Object.keys(m.auxiliaries).length;
    if (count > (id === 'point-plane.generic-projection' ? 4 : 3)) return null;
    return immutable({
      id,
      argument,
      auxiliaries: m.auxiliaries,
      planes: m.planes,
      witnesses: [],
      ruleIds: [...new Set(m.demands.map((d) => d.binding.kind))].sort(compare),
      demands: m.demands.slice().sort((a, b) => compare(stableKey(a.binding), stableKey(b.binding))),
      ...(count === 4 ? { auxiliaryAllowance: 4 as const } : {}),
    });
  }
}
