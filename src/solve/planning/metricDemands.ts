import { tetrahedronRegularityPremises, figureCapabilities } from '../rules/figureCapabilities';
import { appendNativeAltitude, appendNativeChord, appendDivisionRightTriangle } from './nativeMetric';
import { appendGeneralNativeLength, appendGeneralOrthogonal } from './generalMetric';
import { inverseBoxDemands } from './inverseDimensionDemands';
import { figureFaces, figureVertices, tetrahedronEdges } from '../claim/sectionTruth';
import { directedScaleValue } from '../rules/sectionRatios';
import { planeTriple } from '../claim/planes';
/** Finite school metric spines shared by bounded theorem planners; this module never executes proof search. */
import { RAD_ONE, radEq, radIsZero, radFromRat, radSub, radMul, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { vDot, vCross, vEq, vIsZero, vLenSq, vSub } from '../../math/vec3';
import { auxiliaryId, compare, factKey, immutable, planeId, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type {
  Carrier,
  Cycle,
  LineRef,
  PlaneRecord,
  PointDefinition,
  PointRecord,
  ProofSnapshot,
  RuleBinding,
  Square,
  Triple,
} from '../claim/types';
import type { ClaimDemand, RuleDemand } from './demandTypes';
import type { DistanceRecipe } from './distanceTypes';

const HALF = radFromRat(rat(1, 2));
export const metricLine = (a: string, b: string): LineRef => (a < b ? [a, b] : [b, a]);
export const lengthDemand = (a: string, b: string): ClaimDemand => ({ kind: 'length-sq', segment: metricLine(a, b) });
export const orthogonalDemand = (first: LineRef, second: LineRef): ClaimDemand => ({
  kind: 'orthogonal-directions',
  first: metricLine(...first),
  second: metricLine(...second),
});
const sameLine = (first: LineRef, second: LineRef) => stableKey(metricLine(...first)) === stableKey(metricLine(...second));
type Division = Extract<ClaimDemand, { kind: 'division' }>;

export class MetricSpine {
  readonly auxiliaries: Record<string, Omit<PointRecord, 'origin'> & { readonly origin: 'auxiliary' }> = {};
  readonly planes: Record<string, PlaneRecord>;
  readonly demands: RuleDemand[] = [];
  private readonly demandIndex = new Map<string, number>();
  private readonly measuredSegments = new Map<string, LineRef>();
  private readonly metrics = new Map<string, 'active' | 'proved' | 'unsupported'>();
  private readonly members = new Set<string>();
  private readonly activeOrthogonals = new Set<string>();
  private readonly constructed = new Set<string>();
  private readonly divisions = new Map<string, Division>();
  private readonly native: ReadonlySet<string>;

  constructor(
    readonly base: ProofSnapshot,
    readonly reuseMeasuredTriangles = false,
  ) {
    this.planes = { ...base.planes };
    if (base.figure?.kind === 'six-edge-tetrahedron' && figureCapabilities(base.figure)?.kind === 'regular-tetrahedron') {
      this.add(
        { kind: 'recognition.regular-tetrahedron', vertices: base.figure.vertices },
        tetrahedronEdges(base.figure.vertices).map((segment) => ({ kind: 'length-sq', segment })),
      );
      for (const [source, record] of Object.entries(base.sources))
        if (record.claim.kind === 'length-sq') this.add({ kind: 'source.admit', source });
    }
    const f = figureCapabilities(base.figure);
    this.native = new Set(f ? figureVertices(f) : []);
    for (const { binding, facts } of inverseBoxDemands(f ?? undefined)) this.add(binding, facts);
    if (f?.kind === 'box' && f.mode !== 'edges')
      for (const [source, record] of Object.entries(base.sources))
        if (record.claim.kind === 'length-sq') this.add({ kind: 'source.admit', source });
    if (f?.kind === 'box') this.add({ kind: 'definition.box', source: 'figure' });
    if (f?.kind === 'regular-prism') this.add({ kind: 'definition.prism', source: 'figure' });
    if (f?.kind === 'regular-octahedron') this.add({ kind: 'definition.octahedron', source: 'figure' });
    for (const cycle of this.cycles())
      if (f?.kind !== 'regular-octahedron') this.add({ kind: 'definition.regular-base', source: 'figure', cycle });
  }
  /** A competing construction owns its caches, points and theorem requests. */
  fork(reuseMeasuredTriangles = this.reuseMeasuredTriangles): MetricSpine {
    const result = new MetricSpine(this.base, reuseMeasuredTriangles);
    Object.assign(result.auxiliaries, this.auxiliaries);
    Object.assign(result.planes, this.planes);
    result.demands.length = 0;
    result.demands.push(...this.demands);
    result.reindexDemands();
    for (const [key, value] of this.measuredSegments) result.measuredSegments.set(key, value);
    for (const [key, value] of this.metrics) result.metrics.set(key, value);
    for (const key of this.members) result.members.add(key);
    for (const key of this.constructed) result.constructed.add(key);
    for (const [key, value] of this.divisions) result.divisions.set(key, value);
    return result;
  }
  get snapshot(): ProofSnapshot {
    return { ...this.base, points: { ...this.base.points, ...this.auxiliaries }, planes: this.planes };
  }
  private reindexDemands(): void {
    this.demandIndex.clear();
    this.demands.forEach((demand, at) => this.demandIndex.set(stableKey(demand.binding), at));
  }
  add(binding: RuleBinding, facts: readonly ClaimDemand[] = []): void {
    if (
      binding.kind === 'definition.regular-base' ||
      binding.kind === 'pyramid.height-direction' ||
      binding.kind === 'area.native-congruent-faces'
    )
      facts = [...facts, ...tetrahedronRegularityPremises(this.base)];
    // Existing planners reset the public demand list before merging their tail.
    // Rebuild only at that explicit boundary; ordinary additions use constant-time lookup.
    if (this.demands.length !== this.demandIndex.size) this.reindexDemands();
    const key = stableKey(binding),
      at = this.demandIndex.get(key);
    if (at !== undefined) {
      const previous = this.demands[at];
      const all = [...new Map([...previous.facts, ...facts].map((fact) => [stableKey(fact), fact])).values()];
      if (all.length !== previous.facts.length) this.demands[at] = immutable({ binding: previous.binding, facts: all });
    } else {
      this.demandIndex.set(key, this.demands.length);
      this.demands.push(immutable({ binding, facts }));
    }
  }

  addAux(definition: PointDefinition, preferredName = 'H'): string {
    const division =
      definition.kind === 'midpoint' ? { a: definition.a, b: definition.b, t: HALF } : definition.kind === 'division' ? definition : null;
    const selected = Object.entries(this.snapshot.points)
      .sort(([a], [b]) => compare(a, b))
      .find(([, record]) => {
        const d = record.definition;
        if (division && (d.kind === 'midpoint' || d.kind === 'division')) {
          const t = d.kind === 'midpoint' ? HALF : d.t;
          return (
            (d.a === division.a && d.b === division.b && radEq(t, division.t)) ||
            (d.a === division.b && d.b === division.a && radEq(radSub(RAD_ONE, t), division.t))
          );
        }
        // Fixed points and authored face centres have no synthesizable auxiliary identity.
        return (
          d.kind !== 'fixed' &&
          d.kind !== 'face-center' &&
          d.kind !== 'authored-intersection' &&
          definition.kind !== 'fixed' &&
          definition.kind !== 'face-center' &&
          definition.kind !== 'authored-intersection' &&
          auxiliaryId(d) === auxiliaryId(definition)
        );
      });
    if (selected) return selected[0];
    const id = auxiliaryId(definition);
    this.auxiliaries[id] ??= { origin: 'auxiliary', definition, preferredName };
    return id;
  }
  carrier(triple: Triple): string {
    const id = planeId(triple);
    this.planes[id] ??= { triple };
    return id;
  }
  /** Caller supplies the exact division produced by its separately demanded checked theorem. */
  registerDivision(point: string, a: string, b: string, t: Rad): void {
    this.divisions.set(point, { kind: 'division', point, a, b, t });
  }
  division(point: string): Division | null {
    const registered = this.divisions.get(point);
    if (registered) return registered;
    const d = this.snapshot.points[point]?.definition;
    return d?.kind === 'midpoint' || d?.kind === 'division'
      ? { kind: 'division', point, a: d.a, b: d.b, t: d.kind === 'midpoint' ? HALF : d.t }
      : null;
  }
  evidence(points: readonly string[]): ClaimDemand[] {
    return [...new Set(points)].flatMap((point): ClaimDemand[] => {
      const record = this.snapshot.points[point];
      if (!record || record.origin === 'given') return [];
      const d = record.definition;
      if (d.kind === 'midpoint' || d.kind === 'division') return [this.division(point)!];
      if (d.kind === 'line-intersection' || d.kind === 'parallel-intersection')
        return [{ kind: 'on-line', point, line: d.kind === 'line-intersection' ? d.first : d.carrier }];
      if (d.kind === 'translation') return [{ kind: 'equal-directed-segments', first: [d.origin, point], second: [d.from, d.to] }];
      return d.kind === 'foot-line' ? [{ kind: 'foot-line', point: d.point, line: metricLine(...d.line), foot: point }] : [];
    });
  }
  construct(point: string): boolean {
    if (this.constructed.has(point)) return true;
    const record = this.snapshot.points[point];
    if (!record) return false;
    const d = record.definition;
    // A caller may register a division only with its separately demanded theorem.
    // Metric rules still retain that division as an explicit premise, whose ancestry
    // owns the existing intersection; this does not construct another coincident point.
    if (record.origin === 'auxiliary' && this.divisions.has(point)) {
      this.constructed.add(point);
      return true;
    }
    if (record.origin === 'given') {
      if (this.native.has(point)) {
        this.constructed.add(point);
        return true;
      }
      const authored = Object.entries(this.base.sources).find(
        ([, source]) => source.origin.kind === 'point-definition' && source.origin.point === point,
      );
      if (!authored) return false;
      this.add({ kind: 'source.admit', source: authored[0] });
      this.constructed.add(point);
      return true;
    }
    if (d.kind === 'midpoint' || d.kind === 'division') {
      if (![d.a, d.b].every((parent) => this.construct(parent))) return false;
      this.add(
        d.kind === 'midpoint'
          ? { kind: 'construction.midpoint', point, a: d.a, b: d.b }
          : { kind: 'construction.division', point, a: d.a, b: d.b, t: d.t },
        this.evidence([d.a, d.b]),
      );
    } else if (d.kind === 'translation') {
      if (![d.origin, d.from, d.to].every((parent) => this.construct(parent))) return false;
      this.add(
        { kind: 'construction.translation', point, origin: d.origin, from: d.from, to: d.to },
        this.evidence([d.origin, d.from, d.to]),
      );
    } else if (d.kind === 'foot-line') {
      if (![d.point, ...d.line].every((parent) => this.construct(parent))) return false;
      this.add({ kind: 'construction.foot-line', point: d.point, line: d.line, foot: point }, this.evidence([d.point, ...d.line]));
    } else return false;
    this.constructed.add(point);
    return true;
  }
  private cycles(): readonly Cycle[] {
    const f = figureCapabilities(this.base.figure);
    return !f
      ? []
      : f.kind === 'regular-prism'
        ? [f.bottom, f.top]
        : f.kind === 'regular-pyramid'
          ? [f.base]
          : f.kind === 'regular-tetrahedron'
            ? f.vertices.map((omitted) => f.vertices.filter((point) => point !== omitted))
            : f.kind === 'regular-octahedron'
              ? [f.equator, [f.poles[0], f.equator[0], f.poles[1], f.equator[2]], [f.poles[0], f.equator[1], f.poles[1], f.equator[3]]]
              : [];
  }
  noncollinear(a: string, b: string, c: string): boolean {
    const points = [a, b, c].map((point) => resolvePoint(this.snapshot, point));
    return points.every((point) => !!point) && !vIsZero(vCross(vSub(points[1]!, points[0]!), vSub(points[2]!, points[0]!)));
  }
  onLine(point: string, carrier: LineRef, active = new Set<string>()): boolean {
    if (carrier.includes(point)) return true;
    if (active.has(point)) return false;
    active.add(point);
    const d = this.division(point);
    if (!d) return false;
    if (radIsZero(d.t)) return this.onLine(d.a, carrier, new Set(active));
    if (radEq(d.t, RAD_ONE)) return this.onLine(d.b, carrier, new Set(active));
    return this.onLine(d.a, carrier, new Set(active)) && this.onLine(d.b, carrier, new Set(active));
  }
  /** Caller separately demands the theorem establishing this membership. */
  registerMembership(point: string, carrier: Carrier): void {
    this.members.add(stableKey([point, carrier]));
  }
  membership(point: string, carrier: Carrier, active = new Set<string>()): boolean {
    const id = stableKey([point, carrier]);
    if (this.members.has(id)) return true;
    if (active.has(id)) return false;
    active.add(id);
    if (!this.construct(point)) return false;
    const source = Object.entries(this.base.sources).find(([, record]) =>
      carrier.kind === 'plane'
        ? record.claim.kind === 'in-plane' && record.claim.point === point && record.claim.plane === carrier.plane
        : record.claim.kind === 'on-line' && record.claim.point === point && sameLine(record.claim.line, carrier.line),
    );
    if (source) {
      this.add({ kind: 'source.admit', source: source[0] });
      this.members.add(id);
      return true;
    }
    const defining = carrier.kind === 'line' ? carrier.line : planeTriple(this, carrier.plane);
    if (!defining) return false;
    if (defining.includes(point)) {
      if (!defining.every((parent) => this.construct(parent))) return false;
      this.add({ kind: 'incidence.definition', point, carrier }, this.evidence(defining));
    } else {
      const d = this.division(point),
        cycle = carrier.kind === 'plane' ? this.face(carrier.plane) : null;
      // A registered endpoint share may refer back to the native point itself.
      // Its face membership comes from the figure, never from that circular reading.
      if (carrier.kind === 'plane' && cycle?.includes(point)) {
        if (this.base.figure?.kind === 'general-prism' || this.base.figure?.kind === 'general-pyramid')
          this.add({ kind: 'section.native-face', cycle, plane: carrier.plane });
      } else if (d) {
        const parents = radIsZero(d.t) ? [d.a] : radEq(d.t, RAD_ONE) ? [d.b] : [d.a, d.b];
        if (!parents.every((parent) => this.membership(parent, carrier, new Set(active)))) return false;
        this.add({ kind: 'incidence.affine', point, carrier }, [
          d,
          // Both shapes also permit an already available legacy three-premise endpoint
          // application; only the applicable parent has to be established here.
          ...[d.a, d.b].map((parent): ClaimDemand =>
            carrier.kind === 'line'
              ? { kind: 'on-line', point: parent, line: carrier.line }
              : { kind: 'in-plane', point: parent, plane: carrier.plane },
          ),
        ]);
      } else return false;
    }
    this.members.add(id);
    return true;
  }
  private face(plane: string): Cycle | null {
    const triple = planeTriple(this, plane),
      f = figureCapabilities(this.base.figure);
    if (!triple || !f) return null;
    const faces: readonly Cycle[] =
      f.kind === 'general-prism' || f.kind === 'general-pyramid'
        ? figureFaces(f)
        : f.kind === 'box' || f.kind === 'regular-prism'
          ? [f.bottom, f.top, ...f.bottom.map((a, i) => [a, f.bottom[(i + 1) % f.bottom.length], f.top[(i + 1) % f.top.length], f.top[i]])]
          : [...this.cycles()];
    return faces.find((cycle) => triple.every((point) => cycle.includes(point))) ?? null;
  }
  contained(carrier: LineRef, plane: string): boolean {
    if (!carrier.every((point) => this.membership(point, { kind: 'plane', plane }))) return false;
    this.add({ kind: 'incidence.line-in-plane', line: carrier, plane }, [
      ...carrier.map((point): ClaimDemand => ({ kind: 'in-plane', point, plane })),
      ...this.evidence(carrier),
    ]);
    return true;
  }
  /** A subcarrier needs two proved memberships, never a coordinate direction match. */
  parallelOnLine(first: LineRef, second: LineRef): boolean {
    if (sameLine(first, second)) return true;
    first = metricLine(...first);
    second = metricLine(...second);
    if (!first.every((point) => this.membership(point, { kind: 'line', line: second }))) return false;
    this.add(
      { kind: 'parallel.on-line', first, second },
      first.map((point): ClaimDemand => ({ kind: 'on-line', point, line: second })),
    );
    return true;
  }
  orthogonal(first: LineRef, second: LineRef): boolean {
    const key = stableKey([metricLine(...first), metricLine(...second)].sort((a, b) => compare(stableKey(a), stableKey(b))));
    if (this.activeOrthogonals.has(key)) return false;
    this.activeOrthogonals.add(key);
    try {
      return this.orthogonalSpine(first, second);
    } finally {
      this.activeOrthogonals.delete(key);
    }
  }
  private orthogonalSpine(first: LineRef, second: LineRef): boolean {
    first = metricLine(...first);
    second = metricLine(...second);
    const f = figureCapabilities(this.base.figure);
    if (!f) return false;
    if (appendNativeAltitude(this, first, second)) return true;
    if (f.kind === 'general-prism' || f.kind === 'general-pyramid') {
      if (appendGeneralOrthogonal(this, first, second)) return true;
    }
    // Replace a selected affine subcarrier by its actual definition carrier, with proof.
    for (const [candidate, other] of [
      [first, second],
      [second, first],
    ] as const)
      for (const point of candidate) {
        const d = this.division(point);
        if (!d || sameLine(candidate, [d.a, d.b]) || !candidate.every((id) => this.onLine(id, [d.a, d.b]))) continue;
        const support = metricLine(d.a, d.b);
        if (this.parallelOnLine(candidate, support) && this.orthogonal(support, other)) {
          this.add({ kind: 'parallel.perpendicular-transfer', first: support, second: candidate, normal: other }, [
            { kind: 'parallel-directions', first: support, second: candidate },
            orthogonalDemand(support, other),
          ]);
          return true;
        }
      }
    if (f.kind === 'box') {
      const bits = this.boxBits();
      for (const [normal, inPlane] of [
        [first, second],
        [second, first],
      ] as const) {
        const a = bits.get(normal[0]),
          b = bits.get(normal[1]);
        if (!a || !b) continue;
        const axes = a.map((value, i) => (value !== b[i] ? i : -1)).filter((i) => i >= 0);
        if (axes.length !== 1) continue;
        const axis = axes[0],
          level = bits.get(inPlane[0])?.[axis] ?? bits.get(inPlane[1])?.[axis] ?? a[axis],
          planePoints = [...bits].filter(([, tuple]) => tuple[axis] === level).map(([id]) => id);
        const plane = this.carrier(planePoints.slice(0, 3) as unknown as Triple);
        if (inPlane.every((id) => this.native.has(id) && planePoints.includes(id)) && normal.some((id) => inPlane.includes(id))) {
          const common = normal.find((id) => inPlane.includes(id))!;
          const other = inPlane.find((id) => id !== common)!;
          if (bits.get(other)?.filter((value, i) => value !== bits.get(common)![i]).length === 1) return true;
        }
        if (this.contained(inPlane, plane)) {
          this.add({ kind: 'perpendicular.plane-direction', normal, line: inPlane, plane }, [
            { kind: 'line-perp-plane', line: normal, plane },
            { kind: 'line-in-plane', line: inPlane, plane },
          ]);
          return true;
        }
      }
    }
    if (f.kind === 'regular-prism')
      for (const [normal, inPlane] of [
        [first, second],
        [second, first],
      ] as const) {
        if (!f.bottom.some((point, i) => sameLine(normal, [point, f.top[i]]))) continue;
        for (const cycle of [f.bottom, f.top]) {
          const plane = this.carrier(cycle.slice(0, 3) as unknown as Triple);
          if (this.contained(inPlane, plane)) {
            this.add({ kind: 'perpendicular.plane-direction', normal, line: inPlane, plane }, [
              { kind: 'line-perp-plane', line: normal, plane },
              { kind: 'line-in-plane', line: inPlane, plane },
            ]);
            return true;
          }
        }
      }
    if (f.kind === 'regular-pyramid') {
      const centre = this.centre(f.base);
      for (const [normal, inPlane] of [
        [first, second],
        [second, first],
      ] as const)
        if (sameLine(normal, [f.apex, centre]) && this.contained(inPlane, f.basePlane)) {
          if (f.mode === 'side-height') this.pyramidHeight(centre);
          else this.heightDirection(centre);
          this.add({ kind: 'perpendicular.plane-direction', normal, line: inPlane, plane: f.basePlane }, [
            { kind: 'line-perp-plane', line: normal, plane: f.basePlane },
            { kind: 'line-in-plane', line: inPlane, plane: f.basePlane },
          ]);
          return true;
        }
      // The diagonals of a square base are perpendicular: half-diagonals of the two diagonals through its proved centre.
      if (f.base.length === 4) {
        const [a, b, c, d] = f.base;
        const along = (carrier: LineRef, ends: readonly string[]) =>
          carrier[0] !== carrier[1] && carrier.every((point) => point === centre || ends.includes(point));
        if ((along(first, [a, c]) && along(second, [b, d])) || (along(first, [b, d]) && along(second, [a, c]))) {
          const square = f.base as unknown as Square;
          // A square the figure gives as a source is admitted; otherwise the base definition derives it.
          const given = Object.entries(this.base.sources).find(
            ([, record]) => factKey(record.claim) === factKey({ kind: 'square', cycle: square }),
          );
          if (given) this.add({ kind: 'source.admit', source: given[0] });
          this.add({ kind: 'square.diagonals', square, centre }, [
            { kind: 'square', cycle: square },
            { kind: 'polygon-centre', point: centre, cycle: f.base },
          ]);
          return true;
        }
      }
    }
    // A square source supplies the right angle between its adjacent native sides.
    return this.cycles().some(
      (cycle) =>
        cycle.length === 4 &&
        cycle.some(
          (point, i) =>
            (sameLine(first, [point, cycle[(i + 1) % 4]]) && sameLine(second, [cycle[(i + 1) % 4], cycle[(i + 2) % 4]])) ||
            (sameLine(second, [point, cycle[(i + 1) % 4]]) && sameLine(first, [cycle[(i + 1) % 4], cycle[(i + 2) % 4]])),
        ),
    );
  }
  private boxBits(): Map<string, readonly number[]> {
    const f = figureCapabilities(this.base.figure);
    if (f?.kind !== 'box') return new Map();
    const ring = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    return new Map<string, readonly number[]>([
      ...f.bottom.map((point, i) => [point, [...ring[i], 0]] as const),
      ...f.top.map((point, i) => [point, [...ring[i], 1]] as const),
    ]);
  }
  centre(cycle: Cycle): string {
    let medianMidpoint: string | undefined;
    const existing =
      cycle.length === 3
        ? Object.keys(this.snapshot.points)
            .sort(compare)
            .find((point) => {
              const d = this.division(point);
              return !!d && cycle.includes(d.a) && cycle.includes(d.b) && radEq(d.t, HALF);
            })
        : Object.keys(this.snapshot.points)
            .sort(compare)
            .find((point) => {
              const d = this.division(point);
              return (
                !!d &&
                radEq(d.t, HALF) &&
                cycle.includes(d.a) &&
                cycle.includes(d.b) &&
                Math.abs(cycle.indexOf(d.a) - cycle.indexOf(d.b)) === cycle.length / 2
              );
            });
    const vertex = existing
      ? cycle.find((point) => {
          const d = this.division(existing)!;
          return point !== d.a && point !== d.b;
        })!
      : cycle[0];
    const definition: PointDefinition =
      cycle.length === 3
        ? {
            kind: 'division',
            a: vertex,
            b: (medianMidpoint = existing ?? this.addAux({ kind: 'midpoint', a: cycle[1], b: cycle[2] }, 'K')),
            t: radFromRat(rat(2, 3)),
          }
        : { kind: 'midpoint', a: cycle[0], b: cycle[cycle.length / 2] };
    const point = cycle.length !== 3 && existing ? existing : this.addAux(definition, 'O');
    this.construct(point);
    this.add({ kind: 'regular.centre', cycle, centre: point, ...(medianMidpoint ? { medianMidpoint } : {}) }, [
      { kind: 'regular-polygon', cycle },
      this.division(point)!,
      ...(medianMidpoint ? [this.division(medianMidpoint)!] : []),
    ]);
    return point;
  }
  radius(cycle: Cycle, vertex: string): string {
    const centre = this.centre(cycle);
    this.ensureLength(cycle[0], cycle[1]);
    const facts: ClaimDemand[] = [
      { kind: 'regular-polygon', cycle },
      { kind: 'polygon-centre', point: centre, cycle },
      lengthDemand(cycle[0], cycle[1]),
    ];
    if (cycle.length >= 8) {
      this.centralAngle(cycle, centre, cycle[0], cycle[1]);
      facts.push({ kind: 'angle', target: { kind: 'rays', at: centre, first: cycle[0], second: cycle[1] } });
    }
    this.add({ kind: 'regular.radius', cycle, centre, vertex }, facts);
    this.metrics.set(stableKey(metricLine(centre, vertex)), 'proved');
    return centre;
  }
  private centralAngle(cycle: Cycle, centre: string, a: string, b: string): void {
    const [first, second] = metricLine(a, b);
    this.add({ kind: 'regular.central-angle', cycle, centre, first, second }, [
      { kind: 'regular-polygon', cycle },
      { kind: 'polygon-centre', point: centre, cycle },
    ]);
  }
  private heightDirection(centre: string): void {
    const f = figureCapabilities(this.base.figure);
    if (f?.kind === 'regular-pyramid')
      this.add({ kind: 'pyramid.height-direction', apex: f.apex, centre, base: f.basePlane }, [
        { kind: 'polygon-centre', point: centre, cycle: f.base },
      ]);
  }
  /** Derive an inverse height through the same ordinary metric claims used by downstream planners. */
  pyramidHeight(centre: string): boolean {
    const f = figureCapabilities(this.base.figure);
    if (f?.kind !== 'regular-pyramid') return false;
    this.heightDirection(centre);
    const facts: ClaimDemand[] = [{ kind: 'polygon-centre', point: centre, cycle: f.base }];
    if (f.mode === 'side-height') this.add({ kind: 'pyramid.stated-height', apex: f.apex, centre, base: f.basePlane }, facts);
    else {
      const midpoint = f.mode === 'side-apothem' ? this.addAux({ kind: 'midpoint', a: f.base[0], b: f.base[1] }, 'M') : undefined;
      const radial = midpoint ?? f.base[0];
      this.radius(f.base, f.base[0]);
      if (midpoint) {
        if (!this.construct(midpoint)) return false;
        const radiusFacts: ClaimDemand[] = [
          { kind: 'regular-polygon', cycle: f.base },
          ...facts,
          lengthDemand(f.base[0], f.base[1]),
          this.division(midpoint)!,
        ];
        if (f.base.length >= 8)
          radiusFacts.push({ kind: 'angle', target: { kind: 'rays', at: centre, first: f.base[0], second: f.base[1] } });
        this.add({ kind: 'regular.radius', cycle: f.base, centre, vertex: f.base[0], sideMidpoint: midpoint }, radiusFacts);
        this.add({ kind: 'pyramid.stated-apothem', apex: f.apex, midpoint, side: [f.base[0], f.base[1]] }, [
          { kind: 'regular-polygon', cycle: f.base },
          this.division(midpoint)!,
        ]);
        this.metrics.set(stableKey(metricLine(centre, midpoint)), 'proved');
        this.metrics.set(stableKey(metricLine(f.apex, midpoint)), 'proved');
      } else if (!this.ensureLength(f.apex, radial)) return false;
      if (!this.contained([centre, radial], f.basePlane)) return false;
      this.add(
        { kind: 'perpendicular.plane-direction', normal: metricLine(f.apex, centre), line: metricLine(centre, radial), plane: f.basePlane },
        [
          { kind: 'line-perp-plane', line: metricLine(f.apex, centre), plane: f.basePlane },
          { kind: 'line-in-plane', line: metricLine(centre, radial), plane: f.basePlane },
        ],
      );
      this.add({ kind: 'metric.pythagoras-leg', at: centre, a: radial, b: f.apex }, [
        orthogonalDemand([centre, radial], [centre, f.apex]),
        lengthDemand(centre, radial),
        lengthDemand(radial, f.apex),
      ]);
    }
    this.metrics.set(stableKey(metricLine(f.apex, centre)), 'proved');
    return true;
  }
  /** The caller has appended a checked metric rule with these exact endpoints. */
  registerLength(a: string, b: string): void {
    this.metrics.set(stableKey(metricLine(a, b)), 'proved');
    this.measuredSegments.set(stableKey(metricLine(a, b)), metricLine(a, b));
  }
  ensureLength(a: string, b: string): boolean {
    if (a === b) return false;
    const first = resolvePoint(this.snapshot, a),
      second = resolvePoint(this.snapshot, b);
    if (!first || !second || vEq(first, second)) return false;
    const id = stableKey(metricLine(a, b)),
      state = this.metrics.get(id);
    if (state === 'active' || state === 'proved') return state === 'proved';
    this.metrics.set(id, 'active');
    const success = this.lengthSpine(a, b);
    this.metrics.set(id, success ? 'proved' : 'unsupported');
    if (success) this.measuredSegments.set(id, metricLine(a, b));
    return success;
  }
  /** Only a requested segment explores this finite relation frontier; checked rules still own every transfer. */
  private structuralLength(a: string, b: string): boolean {
    const target = metricLine(a, b);
    const relations: Extract<ClaimDemand, { kind: 'directed-scale' | 'equal-directed-segments' | 'equal-length' }>[] = [];
    for (const { binding, facts } of this.demands) {
      // A requested hypothesis is not a producer. Only declared geometric consequences enter this frontier.
      if (binding.kind === 'source.admit') {
        const fact = this.base.sources[binding.source]?.claim;
        if (fact && (fact.kind === 'directed-scale' || fact.kind === 'equal-directed-segments' || fact.kind === 'equal-length'))
          relations.push(fact);
      }
      if (binding.kind === 'parallel.midpoint-transfer' || binding.kind === 'section.parallel-division-transfer')
        relations.push({ kind: 'equal-directed-segments', first: [binding.h, binding.m], second: [binding.a, binding.p] });
      if (binding.kind === 'section.equal-length') relations.push({ kind: 'equal-length', first: binding.first, second: binding.second });
      if (binding.kind === 'metric.congruent-right-triangles')
        relations.push({
          kind: 'equal-length',
          first: [binding.first[1], binding.first[2]],
          second: [binding.second[1], binding.second[2]],
        });
      if (binding.kind === 'section.congruent-cevians')
        relations.push({
          kind: 'equal-length',
          first: [binding.firstTriangle[2], binding.first],
          second: [binding.secondTriangle[2], binding.second],
        });
      if (binding.kind === 'section.scale-compose') {
        const actual = facts.filter(
          (c): c is Extract<import('../claim/types').Claim, { kind: 'directed-scale' | 'equal-directed-segments' }> =>
            c.kind === 'equal-directed-segments' || (c.kind === 'directed-scale' && 'scale' in c),
        );
        const x = actual.map((c) => directedScaleValue(c, binding.first, binding.via)).find((t) => !!t),
          y = actual.map((c) => directedScaleValue(c, binding.via, binding.second)).find((t) => !!t);
        if (x && y) relations.push({ kind: 'directed-scale', first: binding.first, second: binding.second, scale: radMul(x, y) });
      }
      if (binding.kind === 'section.thales-converse' || binding.kind === 'section.thales') {
        const d = this.division(binding.second[0]);
        if (d && [d.a, d.b].includes(binding.apex) && (d.a === binding.apex ? d.b : d.a) === binding.first[0])
          relations.push({
            kind: 'directed-scale',
            first: binding.second,
            second: binding.first,
            scale: d.a === binding.apex ? d.t : radSub(RAD_ONE, d.t),
          });
      }
    }
    // Equal affine shares on two sides create their own targeted Thales demand.
    const left = this.division(a),
      right = this.division(b);
    if (left && right && !relations.some((c) => sameLine(c.first, target) || sameLine(c.second, target))) {
      for (const apex of [left.a, left.b]) {
        if (![right.a, right.b].includes(apex)) continue;
        const x = left.a === apex ? left.b : left.a,
          y = right.a === apex ? right.b : right.a;
        const t = left.a === apex ? left.t : radSub(RAD_ONE, left.t),
          u = right.a === apex ? right.t : radSub(RAD_ONE, right.t);
        if (x === y || radIsZero(t) || !radEq(t, u) || !this.construct(a) || !this.construct(b) || !this.noncollinear(apex, x, y)) continue;
        const first: LineRef = [x, y],
          second: LineRef = [a, b];
        const face = this.base.figure && figureFaces(this.base.figure).find((c) => [apex, x, y].every((p) => c.includes(p)));
        if (!face) continue;
        const plane = this.carrier([face[0], face[1], face[2]]);
        this.add({ kind: 'section.native-face', cycle: face, plane });
        this.add({ kind: 'section.noncollinear', cycle: face, triangle: [apex, x, y] }, [{ kind: 'convex-polygon', cycle: face }]);
        this.add({ kind: 'section.thales-converse', apex, first, second }, [{ kind: 'noncollinear', triangle: [apex, x, y] }, left, right]);
        relations.unshift({ kind: 'directed-scale', first: second, second: first, scale: t });
      }
    }
    const visited = new Set<string>();
    for (const relation of relations) {
      const other = sameLine(relation.first, target) ? relation.second : sameLine(relation.second, target) ? relation.first : null;
      if (!other || sameLine(other, target) || visited.has(stableKey(metricLine(...other)))) continue;
      visited.add(stableKey(metricLine(...other)));
      // A native edge/diagonal must not expand backwards into an unproved affine construction.
      if (
        this.native.has(a) &&
        this.native.has(b) &&
        !other.every((p) => this.native.has(p)) &&
        this.metrics.get(stableKey(metricLine(...other))) !== 'proved'
      )
        continue;
      if (!this.ensureLength(...other)) continue;
      if (relation.kind === 'equal-length' || relation.kind === 'equal-directed-segments')
        this.add({ kind: 'metric.equal-segment', first: metricLine(...other), second: target }, [relation, lengthDemand(...other)]);
      else this.add({ kind: 'section.scale-length', first: target, second: metricLine(...other) }, [relation, lengthDemand(...other)]);
      return true;
    }
    return false;
  }
  /** A previously evaluated native right triangle supplies a congruent face diagonal. */
  private congruentNativeDiagonal(a: string, b: string): boolean {
    const bits = this.boxBits(),
      vertices = [...bits.keys()];
    const right = (x: string, y: string) =>
      vertices.filter(
        (p) =>
          p !== x &&
          p !== y &&
          bits.get(p)!.every((bit, i) => bit === bits.get(x)![i] || bit === bits.get(y)![i]) &&
          bits.get(x)!.filter((bit, i) => bit !== bits.get(p)![i]).length === 1 &&
          bits.get(y)!.filter((bit, i) => bit !== bits.get(p)![i]).length === 1,
      );
    const squared = (x: string, y: string) => vLenSq(vSub(resolvePoint(this.snapshot, x)!, resolvePoint(this.snapshot, y)!));
    for (const [knownId, [c, d]] of this.measuredSegments) {
      if (this.metrics.get(knownId) !== 'proved' || !this.native.has(c) || !this.native.has(d) || sameLine([a, b], [c, d])) continue;
      for (const o of right(a, b))
        for (const p of right(c, d)) {
          if (!radEq(squared(o, a), squared(p, c)) || !radEq(squared(o, b), squared(p, d))) continue;
          if (
            ![
              [o, a],
              [o, b],
              [p, c],
              [p, d],
            ].every(([x, y]) => this.ensureLength(x, y)) ||
            !this.orthogonal([o, a], [o, b]) ||
            !this.orthogonal([p, c], [p, d])
          )
            continue;
          this.add({ kind: 'metric.congruent-right-triangles', first: [o, a, b], second: [p, c, d] }, [
            orthogonalDemand([o, a], [o, b]),
            orthogonalDemand([p, c], [p, d]),
            lengthDemand(o, a),
            lengthDemand(o, b),
            lengthDemand(p, c),
            lengthDemand(p, d),
          ]);
          this.add({ kind: 'metric.equal-segment', first: metricLine(c, d), second: metricLine(a, b) }, [
            { kind: 'equal-length', first: metricLine(a, b), second: metricLine(c, d) },
            lengthDemand(c, d),
          ]);
          return true;
        }
    }
    return false;
  }
  /** Reuse an already evaluated right triangle through proved equal legs, including trace points. */
  private congruentMeasuredTriangle(a: string, b: string): boolean {
    const pa = resolvePoint(this.snapshot, a),
      pb = resolvePoint(this.snapshot, b);
    if (!pa || !pb) return false;
    const known = this.demands.flatMap(({ binding }) => (binding.kind === 'metric.pythagoras' ? [binding] : []));
    for (const prior of known) {
      if (sameLine([a, b], [prior.a, prior.b]) || this.metrics.get(stableKey(metricLine(prior.a, prior.b))) !== 'proved') continue;
      const p = resolvePoint(this.snapshot, prior.at),
        c = resolvePoint(this.snapshot, prior.a),
        d = resolvePoint(this.snapshot, prior.b);
      if (!p || !c || !d) continue;
      for (const at of Object.keys(this.snapshot.points).sort(compare)) {
        if (at === a || at === b) continue;
        const o = resolvePoint(this.snapshot, at);
        if (!o || !radIsZero(vDot(vSub(pa, o), vSub(pb, o)))) continue;
        for (const [first, second] of [
          [prior.a, prior.b],
          [prior.b, prior.a],
        ]) {
          const x = resolvePoint(this.snapshot, first)!,
            y = resolvePoint(this.snapshot, second)!;
          if (!radEq(vLenSq(vSub(pa, o)), vLenSq(vSub(x, p))) || !radEq(vLenSq(vSub(pb, o)), vLenSq(vSub(y, p)))) continue;
          if (!this.ensureLength(at, a) || !this.ensureLength(at, b) || !this.orthogonal([at, a], [at, b])) continue;
          this.add({ kind: 'metric.congruent-right-triangles', first: [at, a, b], second: [prior.at, first, second] }, [
            orthogonalDemand([at, a], [at, b]),
            orthogonalDemand([prior.at, first], [prior.at, second]),
            lengthDemand(at, a),
            lengthDemand(at, b),
            lengthDemand(prior.at, first),
            lengthDemand(prior.at, second),
          ]);
          this.add({ kind: 'metric.equal-segment', first: metricLine(prior.a, prior.b), second: metricLine(a, b) }, [
            { kind: 'equal-length', first: metricLine(a, b), second: metricLine(prior.a, prior.b) },
            lengthDemand(prior.a, prior.b),
          ]);
          return true;
        }
      }
    }
    return false;
  }
  private lengthSpine(a: string, b: string): boolean {
    const source = Object.entries(this.base.sources).find(
      ([, record]) => record.claim.kind === 'length-sq' && sameLine(record.claim.segment, [a, b]),
    );
    if (source) {
      this.add({ kind: 'source.admit', source: source[0] });
      return true;
    }
    if (this.structuralLength(a, b)) return true;
    const general = figureCapabilities(this.base.figure);
    if (
      (general?.kind === 'general-prism' || general?.kind === 'general-pyramid') &&
      this.demands.some(({ binding }) => binding.kind === 'definition.general-height' && sameLine([a, b], [binding.apex, binding.foot]))
    )
      return true;
    if ((general?.kind === 'general-prism' || general?.kind === 'general-pyramid') && this.native.has(a) && this.native.has(b))
      return appendGeneralNativeLength(this, a, b);
    const nativePyramid = figureCapabilities(this.base.figure);
    if (
      nativePyramid?.kind === 'regular-pyramid' &&
      nativePyramid.mode !== 'side-height' &&
      (a === nativePyramid.apex || b === nativePyramid.apex)
    ) {
      const other = a === nativePyramid.apex ? b : a;
      if (other === this.centre(nativePyramid.base)) return this.pyramidHeight(other);
      if (nativePyramid.mode === 'side-apothem') {
        const d = this.division(other);
        if (
          d &&
          radEq(d.t, HALF) &&
          nativePyramid.base.some((point, at) => sameLine([d.a, d.b], [point, nativePyramid.base[(at + 1) % nativePyramid.base.length]]))
        ) {
          if (!this.construct(other)) return false;
          this.add({ kind: 'pyramid.stated-apothem', apex: nativePyramid.apex, midpoint: other, side: metricLine(d.a, d.b) }, [
            { kind: 'regular-polygon', cycle: nativePyramid.base },
            d,
          ]);
          return true;
        }
      }
    }
    // A native metric uses the solid's edges even if a trace also parameterizes a vertex.
    const nativeBox = figureCapabilities(this.base.figure);
    if (nativeBox?.kind === 'box' && this.native.has(a) && this.native.has(b)) {
      const bits = this.boxBits(),
        first = bits.get(a),
        second = bits.get(b);
      if (!first || !second) return false;
      const differing = first.map((value, i) => (value !== second[i] ? i : -1)).filter((i) => i >= 0);
      if (differing.length === 1 && nativeBox.mode !== 'edges') return true;
      if (differing.length < 2) return false;
      if (differing.length === 2 && this.congruentNativeDiagonal(a, b)) return true;
      const split = first.map((value, i) => (i === differing[0] ? second[i] : value));
      const at = [...bits].find(([, value]) => value.every((bit, i) => bit === split[i]))![0];
      return this.pythagoras(at, a, b);
    }
    if (this.reuseMeasuredTriangles && this.congruentMeasuredTriangle(a, b)) return true;
    if (appendDivisionRightTriangle(this, a, b)) return true;
    const firstDivision = this.division(a),
      secondDivision = this.division(b);
    if (firstDivision && secondDivision && sameLine([firstDivision.a, firstDivision.b], [secondDivision.a, secondDivision.b])) {
      const carrier = metricLine(firstDivision.a, firstDivision.b);
      if (!this.construct(a) || !this.construct(b) || !this.ensureLength(...carrier)) return false;
      const [first, second] = metricLine(a, b);
      this.add({ kind: 'metric.division-pair', first, second, a: carrier[0], b: carrier[1] }, [
        firstDivision,
        secondDivision,
        lengthDemand(...carrier),
      ]);
      return true;
    }
    const sourceFigure = figureCapabilities(this.base.figure);
    const pyramid = sourceFigure?.kind === 'regular-pyramid' ? sourceFigure : null;
    for (const [point, vertex] of [
      [a, b],
      [b, a],
    ]) {
      const d = this.division(point);
      if (!d) continue;
      // The distance from the centre of an even base to its vertex is the radius, not a median of a triangle through the diagonal.
      if (
        pyramid &&
        pyramid.base.length % 2 === 0 &&
        pyramid.base.includes(vertex) &&
        radEq(d.t, HALF) &&
        pyramid.base.includes(d.a) &&
        pyramid.base.includes(d.b) &&
        Math.abs(pyramid.base.indexOf(d.a) - pyramid.base.indexOf(d.b)) === pyramid.base.length / 2 &&
        this.radius(pyramid.base, vertex) === point
      )
        return true;
      if (!this.construct(point) || !this.ensureLength(d.a, d.b)) return false;
      if (vertex === d.a || vertex === d.b) {
        this.add({ kind: 'metric.division-length', point, a: d.a, b: d.b }, [d, lengthDemand(d.a, d.b)]);
        return true;
      }
      if (!this.noncollinear(vertex, d.a, d.b) || !this.ensureLength(vertex, d.a) || !this.ensureLength(vertex, d.b)) return false;
      this.add({ kind: 'metric.affine-length', point, a: d.a, b: d.b, vertex }, [
        d,
        lengthDemand(vertex, d.a),
        lengthDemand(vertex, d.b),
        lengthDemand(d.a, d.b),
      ]);
      return true;
    }
    const f = figureCapabilities(this.base.figure);
    if (!f) return false;
    if (f.kind === 'box') return false;
    if (f.kind === 'regular-prism') {
      for (const cycle of [f.bottom, f.top]) if (cycle.includes(a) && cycle.includes(b)) return this.chord(cycle, a, b);
      const ia = f.bottom.includes(a) ? f.bottom.indexOf(a) : f.top.indexOf(a),
        ib = f.bottom.includes(b) ? f.bottom.indexOf(b) : f.top.indexOf(b);
      if (ia < 0 || ib < 0) return false;
      const at = f.bottom.includes(a) ? f.top[ia] : f.bottom[ia];
      return this.pythagoras(at, a, b);
    }
    if (f.kind === 'regular-pyramid') {
      if (f.base.includes(a) && f.base.includes(b)) return this.chord(f.base, a, b);
      const vertex = a === f.apex ? b : b === f.apex ? a : undefined;
      if (!vertex || !f.base.includes(vertex)) return false;
      const centre = this.radius(f.base, vertex);
      if (!this.pyramidHeight(centre)) return false;
      return this.pythagoras(centre, f.apex, vertex);
    }
    if (f.kind === 'regular-octahedron') {
      const square = this.cycles().find((cycle) => cycle.includes(a) && cycle.includes(b));
      if (!square) return false;
      const at = square.find((point) => point !== a && point !== b)!;
      return this.pythagoras(at, a, b);
    }
    return false;
  }
  private chord(cycle: Cycle, a: string, b: string): boolean {
    if (appendNativeChord(this, cycle, a, b)) return true;
    // A square diagonal has a native right-triangle proof and needs no centre.
    if (cycle.length === 4 && Math.abs(cycle.indexOf(a) - cycle.indexOf(b)) === 2)
      return this.pythagoras(cycle[(cycle.indexOf(a) + 1) % 4], a, b);
    const centre = this.radius(cycle, a);
    this.centralAngle(cycle, centre, a, b);
    const [first, second] = metricLine(a, b);
    this.add({ kind: 'regular.chord', cycle, centre, first, second }, [
      { kind: 'regular-polygon', cycle },
      { kind: 'polygon-centre', point: centre, cycle },
      { kind: 'angle', target: { kind: 'rays', at: centre, first, second } },
      lengthDemand(centre, a),
      // The original proposer may choose either independently proved endpoint radius
      // when another demanded chord has already supplied it.
      lengthDemand(centre, b),
    ]);
    return true;
  }
  pythagoras(at: string, a: string, b: string): boolean {
    if (!this.ensureLength(at, a) || !this.ensureLength(at, b) || !this.orthogonal(metricLine(at, a), metricLine(at, b))) return false;
    this.add({ kind: 'metric.pythagoras', at, a, b }, [orthogonalDemand([at, a], [at, b]), lengthDemand(at, a), lengthDemand(at, b)]);
    this.add({ kind: 'metric.pythagoras', at, a: b, b: a }, [orthogonalDemand([at, a], [at, b]), lengthDemand(at, a), lengthDemand(at, b)]);
    return true;
  }
  finish(id: string): DistanceRecipe | null {
    return immutable({
      id,
      argument: 'geometry',
      auxiliaries: this.auxiliaries,
      planes: this.planes,
      witnesses: [],
      ruleIds: [...new Set(this.demands.map((entry) => entry.binding.kind))].sort(compare),
      demands: this.demands.slice().sort((a, b) => compare(stableKey(a.binding), stableKey(b.binding))),
    });
  }
}
