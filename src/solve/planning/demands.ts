import { tetrahedronEdges } from '../claim/sectionTruth';
import { tetrahedronRegularityPremises, figureCapabilities } from '../rules/figureCapabilities';
import { inverseBoxDemands } from './inverseDimensionDemands';
import { planeDependencies, planeAnchors, requirePlaneTriple } from '../claim/planes';
/** Pure typed requests for finite theorem applications; no search or source admission. */
import { RAD_ZERO, radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { factKey, stableKey } from '../claim/identity';
import type { Carrier, Claim, Cycle, LineRef, ProofSnapshot, RuleBinding, RuleId, Tetra, Triple } from '../claim/types';

// Metric demands identify the measured object, never its numerical value.
export const shape = (claim: Claim): string =>
  factKey(
    claim.kind === 'solid-surface-area'
      ? { ...claim, terms: [] }
      : 'value' in claim &&
          claim.kind !== 'angle' &&
          claim.kind !== 'section-kind' &&
          claim.kind !== 'line-position' &&
          claim.kind !== 'polyhedron-kind'
        ? { ...claim, value: RAD_ZERO }
        : claim,
  );
export const length = (segment: LineRef): Claim => ({ kind: 'length-sq', segment, value: RAD_ZERO });
const area = (triangle: Triple): Claim => ({ kind: 'triangle-area-sq', triangle, value: RAD_ZERO });
export const volume = (tetra: Tetra): Claim => ({ kind: 'tetra-volume-sq', tetra, value: RAD_ZERO });
export const ortho = (first: LineRef, second: LineRef): Claim => ({ kind: 'orthogonal-directions', first, second });
export const normal = (line: LineRef, plane: string): Claim => ({ kind: 'line-perp-plane', line, plane });
export const regular = (cycle: Cycle): Claim => ({ kind: 'regular-polygon', cycle });
export const member = (point: string, carrier: Carrier): Claim =>
  carrier.kind === 'line' ? { kind: 'on-line', point, line: carrier.line } : { kind: 'in-plane', point, plane: carrier.plane };
export type Pattern = { [K in RuleId]: { readonly kind: K } & Partial<Omit<Extract<RuleBinding, { kind: K }>, 'kind'>> }[RuleId];
interface Demand {
  readonly binding: Pattern;
  readonly facts: ReadonlySet<string>;
}

/** Finite semantic spines. Every entry still goes through the registered theorem proposer and check. */
export class Plan {
  readonly demands = new Map<RuleId, Demand[]>();
  private readonly memberships = new Set<string>();
  readonly requests: { readonly binding: Pattern; readonly facts: readonly Claim[] }[] = [];
  constructor(readonly snapshot: Pick<ProofSnapshot, 'points' | 'planes' | 'figure'>) {
    if (snapshot.figure?.kind === 'six-edge-tetrahedron' && figureCapabilities(snapshot.figure)?.kind === 'regular-tetrahedron')
      this.add(
        { kind: 'recognition.regular-tetrahedron', vertices: snapshot.figure.vertices },
        tetrahedronEdges(snapshot.figure.vertices).map(length),
      );
    for (const { binding, facts } of inverseBoxDemands(snapshot.figure)) this.add(binding, facts);
  }
  add(binding: Pattern, facts: readonly Claim[] = []) {
    if (
      binding.kind === 'definition.regular-base' ||
      binding.kind === 'pyramid.height-direction' ||
      binding.kind === 'area.native-congruent-faces'
    )
      facts = [...facts, ...tetrahedronRegularityPremises(this.snapshot)];
    const entries = this.demands.get(binding.kind) ?? [];
    const demand = { binding, facts: new Set(facts.map(shape)) };
    if (!entries.some((entry) => stableKey(entry.binding) === stableKey(binding))) {
      entries.push(demand);
      this.requests.push({ binding, facts });
    }
    this.demands.set(binding.kind, entries);
  }
  evidence(points: readonly string[]): Claim[] {
    return [...new Set(points)].flatMap((point) => {
      const record = this.snapshot.points[point];
      if (!record || record.origin === 'given') return [];
      const d = record.definition;
      if (d.kind === 'midpoint' || d.kind === 'division')
        return [{ kind: 'division', point, a: d.a, b: d.b, t: d.kind === 'midpoint' ? radFromRat(rat(1, 2)) : d.t } as Claim];
      return d.kind === 'foot-line' ? [{ kind: 'foot-line', point: d.point, line: d.line, foot: point } as Claim] : [];
    });
  }
  division(point: string): Claim {
    const d = this.snapshot.points[point].definition;
    if (d.kind !== 'midpoint' && d.kind !== 'division') throw new Error('Expected semantic division');
    return { kind: 'division', point, a: d.a, b: d.b, t: d.kind === 'midpoint' ? radFromRat(rat(1, 2)) : d.t };
  }
  construct(point: string) {
    const d = this.snapshot.points[point].definition;
    if (d.kind === 'face-center') return;
    if (d.kind === 'fixed' || d.kind === 'translation' || d.kind === 'line-intersection' || d.kind === 'parallel-intersection') return;
    if (d.kind === 'foot-line')
      this.add({ kind: 'construction.foot-line', point: d.point, line: d.line, foot: point }, this.evidence([d.point, ...d.line]));
    else if (d.kind === 'midpoint' || d.kind === 'division')
      this.add({ kind: d.kind === 'midpoint' ? 'construction.midpoint' : 'construction.division', point }, this.evidence([d.a, d.b]));
  }
  membership(point: string, carrier: Carrier): Claim {
    const claim = member(point, carrier),
      key = shape(claim);
    if (this.memberships.has(key)) return claim;
    this.memberships.add(key);
    const defining = carrier.kind === 'line' ? carrier.line : planeAnchors(this.snapshot, carrier.plane);
    this.add({ kind: 'incidence.definition', point, carrier }, [
      ...this.evidence(carrier.kind === 'line' ? defining : planeDependencies(this.snapshot, carrier.plane)),
      ...(carrier.kind === 'line' ? [length(carrier.line)] : []),
    ]);
    const d = this.snapshot.points[point].definition;
    if ((d.kind === 'midpoint' || d.kind === 'division') && !defining.includes(point)) {
      this.add({ kind: 'incidence.affine', point, carrier }, [
        this.division(point),
        this.membership(d.a, carrier),
        this.membership(d.b, carrier),
      ]);
    }
    if (carrier.kind === 'plane' && d.kind === 'foot-line') {
      this.add({ kind: 'incidence.point-on-contained-line', point, line: d.line, plane: carrier.plane }, [
        this.membership(point, { kind: 'line', line: d.line }),
        this.contained(d.line, carrier.plane),
      ]);
    }
    return claim;
  }
  contained(line: LineRef, plane: string): Claim {
    this.add({ kind: 'incidence.line-in-plane', line, plane }, [
      ...line.map((point) => this.membership(point, { kind: 'plane', plane })),
      // The original incidence enumerator requests lines from real established metric/direction facts.
      length(line),
      normal(line, plane),
      ...this.evidence(line),
    ]);
    return { kind: 'line-in-plane', line, plane };
  }
  direction(normalLine: LineRef, line: LineRef, plane: string) {
    this.add({ kind: 'perpendicular.plane-direction', normal: normalLine, line, plane }, [
      normal(normalLine, plane),
      this.contained(line, plane),
    ]);
  }
  perpendicular(line: LineRef, first: LineRef, second: LineRef, plane: string, intersection: string) {
    this.add({ kind: 'perpendicular.two-directions', line, plane, intersection }, [
      ortho(line, first),
      ortho(line, second),
      this.contained(first, plane),
      this.contained(second, plane),
      this.membership(intersection, { kind: 'line', line: first }),
      this.membership(intersection, { kind: 'line', line: second }),
    ]);
  }
  altitude(cycle: Cycle, vertex: string, side: LineRef, foot: string) {
    this.add({ kind: 'regular.side-altitude', cycle, vertex, side, foot }, [
      regular(cycle),
      this.division(foot),
      ...this.evidence([vertex, ...side, foot]),
      this.membership(foot, { kind: 'line', line: side }),
      length(side),
    ]);
  }
  triangleAltitude(triangle: Triple, vertex: string, foot: string) {
    const side = triangle.filter((p) => p !== vertex) as unknown as LineRef;
    this.add({ kind: 'area.base-altitude', triangle, vertex, foot }, [
      this.membership(foot, { kind: 'line', line: side }),
      ortho([vertex, foot], side),
      length(side),
      length([vertex, foot]),
    ]);
  }
  triangleRight(triangle: Triple, rightVertex: string) {
    const [a, b] = triangle.filter((p) => p !== rightVertex);
    this.add({ kind: 'area.right-triangle', triangle, rightVertex }, [
      ortho([rightVertex, a], [rightVertex, b]),
      length([rightVertex, a]),
      length([rightVertex, b]),
    ]);
  }
  heightVolume(apex: string, base: Triple, basePlane: string, foot: string) {
    this.add({ kind: 'volume.base-height', apex, base, basePlane, foot }, [
      area(base),
      ...[...base, foot].map((point) => this.membership(point, { kind: 'plane', plane: basePlane })),
      normal([apex, foot], basePlane),
      length([apex, foot]),
    ]);
  }
  distanceVolume(point: string, plane: string, base: Triple = requirePlaneTriple(this.snapshot, plane)) {
    this.add({ kind: 'distance.from-volume', point, plane, base }, [
      volume([point, ...base]),
      area(base),
      ...base.map((p) => this.membership(p, { kind: 'plane', plane })),
    ]);
  }
  distance(point: string, foot: string, plane: string) {
    this.add({ kind: 'distance.perpendicular', point, foot, plane }, [
      this.membership(foot, { kind: 'plane', plane }),
      normal([point, foot], plane),
      length([point, foot]),
    ]);
  }
  pythagoras(at: string, a: string, b: string) {
    const facts = [ortho([at, a], [at, b]), length([at, a]), length([at, b])];
    for (const [first, second] of [
      [a, b],
      [b, a],
    ])
      this.add({ kind: 'metric.pythagoras', at, a: first, b: second }, facts);
  }
  heron(triangle: Triple) {
    this.add({ kind: 'area.heron', triangle }, [
      length([triangle[0], triangle[1]]),
      length([triangle[1], triangle[2]]),
      length([triangle[2], triangle[0]]),
    ]);
  }
  pyramidAxis(cycle: Cycle, apex: string, centre: string, base: string, medianMidpoint?: string) {
    this.native(cycle);
    if (medianMidpoint) this.construct(medianMidpoint);
    this.construct(centre);
    const claim: Claim = { kind: 'polygon-centre', point: centre, cycle };
    this.add({ kind: 'regular.centre', cycle, centre, ...(medianMidpoint ? { medianMidpoint } : {}) }, [
      regular(cycle),
      this.division(centre),
      ...(medianMidpoint ? [this.division(medianMidpoint)] : []),
    ]);
    this.add({ kind: 'pyramid.height-direction', apex, centre, base }, [claim]);
    const figure = this.snapshot.figure;
    // Stated height belongs to the native figure carrier, even when the axial section rotates the base triple.
    if (figure?.kind === 'regular-pyramid') {
      if (figure.mode === 'side-height') this.add({ kind: 'pyramid.stated-height', apex, centre, base: figure.basePlane }, [claim]);
      else {
        const midpoint =
          figure.mode === 'side-apothem'
            ? Object.keys(this.snapshot.points).find((point) => {
                const d = this.snapshot.points[point].definition;
                return (
                  (d.kind === 'midpoint' || (d.kind === 'division' && radEq(d.t, radFromRat(rat(1, 2))))) &&
                  ((d.a === cycle[0] && d.b === cycle[1]) || (d.a === cycle[1] && d.b === cycle[0]))
                );
              })
            : undefined;
        if (figure.mode === 'side-apothem' && !midpoint) throw Error('An inverse apothem needs its native side midpoint');
        if (midpoint) this.construct(midpoint);
        const radial = midpoint ?? cycle[0];
        this.radius(cycle, centre, cycle[0], midpoint);
        if (midpoint)
          this.add({ kind: 'pyramid.stated-apothem', apex, midpoint, side: [cycle[0], cycle[1]] }, [
            regular(cycle),
            this.division(midpoint),
          ]);
        this.direction([apex, centre], [centre, radial], base);
        this.add({ kind: 'metric.pythagoras-leg', at: centre, a: radial, b: apex }, [
          ortho([centre, radial], [centre, apex]),
          length([centre, radial]),
          length([radial, apex]),
        ]);
      }
    }
  }
  radius(cycle: Cycle, centre: string, vertex: string, sideMidpoint?: string) {
    this.add({ kind: 'regular.radius', cycle, centre, vertex, ...(sideMidpoint ? { sideMidpoint } : {}) }, [
      regular(cycle),
      { kind: 'polygon-centre', point: centre, cycle },
      length([cycle[0], cycle[1]]),
      ...(sideMidpoint ? [this.division(sideMidpoint)] : []),
    ]);
  }
  rightAltitude(at: string, a: string, b: string, foot: string) {
    const facts = [ortho([at, a], [at, b]), length([at, a]), length([at, b])];
    this.add({ kind: 'metric.pythagoras', at }, facts);
    this.add({ kind: 'metric.right-triangle-altitude', at, foot }, [
      ...facts,
      length([a, b]),
      { kind: 'foot-line', point: at, line: [a, b], foot },
    ]);
  }
  transfer(first: LineRef, second: LineRef, normalLine: LineRef) {
    this.add({ kind: 'parallel.perpendicular-transfer', first, second, normal: normalLine }, [
      { kind: 'parallel-directions', first, second },
      ortho(first, normalLine),
    ]);
  }
  native(cycle: Cycle, prism = false) {
    this.add({ kind: 'definition.regular-base', cycle });
    if (prism) this.add({ kind: 'definition.prism' });
  }
}
