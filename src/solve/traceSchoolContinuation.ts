import { planeDivisionParagraphs } from './parallelPlaneDivision';
import { withDistinctTitles } from './restatedLines';
/** A retained trace proposes definitions; original sources and ordinary theorem replay prove its measures. */
import { RAD_ONE, radDiv, radEq, radFromRat, radIsZero, radNeg, radSign, radSub } from '../math/rad';
import { displayName, plainName } from '../math/format';
import { rat } from '../math/rational';
import { vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { freezeSnapshot, immutable, stableKey } from './claim/identity';
import { buildRenderPlan } from './claim/render';
import { finalizePresentation, retainedEvidence } from './claim/presentationFinalize';
import { lowerTraceMeasureCertificate } from './traceMeasureCertificate';
import { resolvePlane, resolvePoint } from './claim/truth';
import type {
  Claim,
  ClaimPattern,
  GoalProofPolicy,
  LineRef,
  ProofSnapshot,
  ReplayedProof,
  RuleBinding,
  Square,
  Triple,
} from './claim/types';
import { sectionNativeFaces } from './rules/sectionIncidence';
import { routeLabels, type RouteCode } from './routes';
import { TRACE_MEASURE_RENDER_POLICY } from './traceMeasurementTeaching';
import { parallelCutRatioNames } from './claim/parallelCutChainReading';
import { measureGoal, measureGoalPolicy } from './measures/solve';
import { renderMeasureSolution } from './measures/templates';
import type { MeasureQuestion } from './measures/types';
import type { KnownPoint, PointHow } from './planarRatio';
import { directedScaleValue } from './rules/sectionRatios';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { prepareSectionSource } from './sections/prepare';
import { SECTION_RULES, composeSectionRules } from './sections/registry';
import { PARALLEL_PROJECTION_RULES } from './rules/parallelProjection';
import { transversalNonparallel } from './rules/transversalNonparallel';
import { traceMeetingReading } from './rules/traceMeetingReading';
import { definitionNativeRectangle } from './rules/nativeSolidProperties';
import { centreMediansCross, centreMediansNonparallel } from './rules/faceCentres';
export const TRACE_MEASURE_RULES = composeSectionRules(SECTION_RULES, PARALLEL_PROJECTION_RULES, [
  transversalNonparallel,
  traceMeetingReading,
  definitionNativeRectangle,
  centreMediansCross,
  centreMediansNonparallel,
]);
import { TraceBoundaryBuilder, contained, direction, member, nc, on, parallel, type Division } from './sections/traceBoundaryBuilder';
import { nativeParallelFacts, sourceParallel, sourcePlaneDirections } from './sections/sourceNativeDirectionClosure';
import { noSearchDiagnostics } from './searchDiagnostics';
import { freshPointName } from './helpers';
import type { PlaneTrace } from './traceTypes';
import type { MethodSolveOutcome, Pt, SolveInput } from './types';

const same = (a: LineRef, b: LineRef) => a.every((p) => b.includes(p));
const orientations = (l: LineRef): readonly LineRef[] => [l, [l[1], l[0]]];
const HALF = radFromRat(rat(1, 2));
const TWO_THIRDS = radFromRat(rat(2, 3));
type Scale = Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>;
type ParallelogramEvidence = { readonly cycle: Square; readonly sides: Scale };
type TraceMedians = { readonly triangle: Triple; readonly first: Division } & (
  { readonly second: Division } | { readonly parallelogram: ParallelogramEvidence }
);
/** No positions enter coefficient arithmetic: every cached share names a demanded theorem. */
class RetainedTrace {
  readonly g: TraceBoundaryBuilder;
  readonly names: Record<string, string> = {};
  private readonly ids = new Map<KnownPoint, string>();
  private readonly active = new Set<KnownPoint>();
  private readonly relations: Scale[];
  private readonly memberships = new Map<string, Set<string>>();
  private readonly alternateMidpoints = new Map<string, Division>();
  constructor(
    readonly base: ProofSnapshot,
    readonly trace: Extract<PlaneTrace, { ok: true }>,
  ) {
    this.g = new TraceBoundaryBuilder(base, base.section!);
    this.relations = nativeParallelFacts(this.g).filter(
      (c): c is Scale => c.kind === 'equal-directed-segments' || c.kind === 'directed-scale',
    );
  }
  private entry(p: Pt) {
    return (
      (this.trace.known ?? this.trace.points).find((e) => e.point.id === p.id) ??
      (this.trace.known ?? this.trace.points).find((e) => vEq(e.point.position, p.position))
    );
  }
  id(p: Pt, preferMedian = false): string {
    const source = this.base.points[p.id];
    if (source && vEq(resolvePoint(this.base, p.id)!, p.position)) {
      if (!this.g.s.construct(p.id)) throw Error('source-definition');
      const how = this.entry(p)?.how;
      if (how?.kind === 'given') {
        const ends = this.line(how.on),
          original = this.share(p.id, ...ends);
        if (!original || !radEq(original.t, how.share)) throw Error('source-share-mismatch');
      }
      return p.id;
    }
    const native = [...new Set(this.g.native.flat())].find((id) => vEq(resolvePoint(this.base, id)!, p.position));
    if (native) return native;
    const entry = this.entry(p);
    if (!entry || entry.how.kind === 'vertex' || entry.how.kind === 'given') throw Error('source-definition');
    const prior = this.ids.get(entry);
    if (prior) return prior;
    if (this.active.has(entry)) throw Error('cyclic-definition');
    this.active.add(entry);
    const id = this.build(entry, preferMedian);
    this.active.delete(entry);
    if (!vEq(resolvePoint(this.g.s.snapshot, id)!, p.position)) throw Error('definition-mismatch');
    this.ids.set(entry, id);
    this.names[id] = plainName(entry.point.name);
    return id;
  }
  private line(points: readonly [Pt, Pt]): LineRef {
    return [this.id(points[0]), this.id(points[1])];
  }
  private share(p: string, a: string, b: string): Division | null {
    const d = this.g.shares.get(p);
    return d && same([d.a, d.b], [a, b]) ? this.g.share(p, a, b) : null;
  }
  private inPlane(point: string, plane: string): void {
    if (this.memberships.get(plane)?.has(point)) return;
    this.establishMembership(point, plane);
    const points = this.memberships.get(plane) ?? new Set<string>();
    points.add(point);
    this.memberships.set(plane, points);
  }
  private establishMembership(point: string, plane: string): void {
    const record = this.g.s.planes[plane];
    if ('triple' in record && record.triple.includes(point)) return;
    if (plane === this.g.question.plane) return;
    const face = this.g.native.find((f) => this.g.facePlane(f) === plane);
    if (face?.includes(point)) return;
    const def = this.g.s.snapshot.points[point]?.definition;
    // A meeting of two lines lies in the plane of either line, whatever its share says about the other.
    const meetingLine =
      def?.kind === 'line-intersection' ? [def.first, def.second].find((line) => line.every((end) => this.known(end, plane))) : null;
    if (meetingLine) {
      this.contain(meetingLine, plane);
      this.g.s.add({ kind: 'incidence.point-on-contained-line', point, line: meetingLine, plane }, [
        on(point, meetingLine),
        contained(meetingLine, plane),
      ]);
      return;
    }
    const d = this.g.shares.get(point);
    if (d) {
      this.inPlane(d.a, plane);
      this.inPlane(d.b, plane);
      this.g.s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [d, member(d.a, plane), member(d.b, plane)]);
      return;
    }
    const carrier = def?.kind === 'line-intersection' ? def.second : def?.kind === 'parallel-intersection' ? def.carrier : null;
    if (!carrier) {
      if ('triple' in record) {
        for (const through of record.triple)
          for (let i = 0; i < 3; i++) {
            const reference: LineRef = [record.triple[i], record.triple[(i + 1) % 3]];
            if (point === through || !this.proveParallel([through, point], reference)) continue;
            this.inDirection(reference, plane);
            this.g.s.add({ kind: 'section.parallel-membership', point, through, direction: reference, plane }, [
              member(through, plane),
              parallel([through, point], reference),
              direction(reference, plane),
            ]);
            return;
          }
      }
      if (this.memberOfDivision(point, plane)) return;
      throw Error('carrier-incidence');
    }
    this.contain(carrier, plane);
    this.g.s.add({ kind: 'incidence.point-on-contained-line', point, line: carrier, plane }, [
      on(point, carrier),
      contained(carrier, plane),
    ]);
  }
  private known(point: string, plane: string): boolean {
    const record = this.g.s.planes[plane];
    return (
      !!this.memberships.get(plane)?.has(point) ||
      plane === this.g.question.plane ||
      ('triple' in record && record.triple.includes(point)) ||
      !!this.g.native.find((f) => this.g.facePlane(f) === plane)?.includes(point)
    );
  }
  /**
   * An end of a retained division lies in the plane when the point dividing it and the other end do: the line through
   * those two is the line of the division, so it carries the end (replace-carrier) and lies in the plane.
   */
  private memberOfDivision(point: string, plane: string, active = new Set<string>()): boolean {
    active.add(point);
    for (const [q, d] of this.g.shares) {
      if (!this.known(q, plane) || ![d.a, d.b].includes(point)) continue;
      const other = d.a === point ? d.b : d.a;
      if (!this.known(other, plane)) {
        if (active.has(other) || !this.memberOfDivision(other, plane, active)) continue;
        this.memberships.set(plane, (this.memberships.get(plane) ?? new Set<string>()).add(other));
      }
      const carrier: LineRef = [d.a, d.b],
        line: LineRef = [q, other];
      this.g.online(q, carrier);
      this.g.s.add({ kind: 'incidence.replace-carrier', point, line, carrier }, [on(q, carrier)]);
      this.contain(line, plane);
      this.g.s.add({ kind: 'incidence.point-on-contained-line', point, line, plane }, [on(point, line), contained(line, plane)]);
      return true;
    }
    // Two known points retained on one line carry that line, and so its ends.
    for (const [q, d] of this.g.shares) {
      if (!this.known(q, plane) || ![d.a, d.b].includes(point)) continue;
      for (const [r, e] of this.g.shares) {
        if (r === q || !this.known(r, plane) || !same([e.a, e.b], [d.a, d.b])) continue;
        const carrier: LineRef = [d.a, d.b],
          line: LineRef = [q, r];
        this.g.online(q, carrier);
        this.g.online(r, carrier);
        this.g.s.add({ kind: 'incidence.replace-carrier', point, line, carrier }, [on(q, carrier), on(r, carrier)]);
        this.contain(line, plane);
        this.g.s.add({ kind: 'incidence.point-on-contained-line', point, line, plane }, [on(point, line), contained(line, plane)]);
        return true;
      }
    }
    return false;
  }
  private contain(line: LineRef, plane: string) {
    line.forEach((p) => this.inPlane(p, plane));
    this.g.s.add({ kind: 'incidence.line-in-plane', line, plane }, [...line.map((p) => member(p, plane)), ...this.g.evidence(line)]);
  }
  private inDirection(line: LineRef, plane: string) {
    this.contain(line, plane);
    this.g.s.add({ kind: 'section.direction-contained', line, plane }, [contained(line, plane)]);
  }
  private plane(points: readonly string[]) {
    const retained = [...this.memberships].find(([, known]) => points.every((point) => known.has(point)));
    if (retained) return retained[0];
    const supports = (p: string, f: readonly string[]): boolean =>
      f.includes(p) || (!!this.g.shares.get(p) && [this.g.shares.get(p)!.a, this.g.shares.get(p)!.b].every((id) => f.includes(id)));
    const face = this.g.native.find((f) => points.every((p) => supports(p, f)));
    if (face) return this.g.facePlane(face);
    const candidates = [...new Set(points)];
    for (let a = 0; a < candidates.length; a++)
      for (let b = a + 1; b < candidates.length; b++)
        for (let c = b + 1; c < candidates.length; c++) {
          const triple: Triple = [candidates[a], candidates[b], candidates[c]];
          const coordinates = triple.map((point) => resolvePoint(this.g.s.snapshot, point));
          if (
            coordinates.some((point) => !point) ||
            vIsZero(vCross(vSub(coordinates[1]!, coordinates[0]!), vSub(coordinates[2]!, coordinates[0]!)))
          )
            continue;
          this.g.noncollinearTriangle(triple);
          const plane = this.g.s.carrier(triple);
          this.g.s.add({ kind: 'section.plane-definition', plane }, this.g.evidence(triple));
          return plane;
        }
    throw Error('carrier-plane');
  }
  private nativeScale(first: LineRef, second: LineRef): Scale | null {
    const direct = this.relations.find((r) => directedScaleValue(r, first, second));
    if (direct) return direct;
    // Normalize both signed parts to source sides; inverse coefficients are handled
    // by directedScaleValue, so exterior shares retain their orientation.
    const normalize = (segment: LineRef): { side: LineRef; part?: Scale } => {
      for (const [a, p] of orientations(segment)) {
        const d = this.g.shares.get(p);
        if (!d || ![d.a, d.b].includes(a)) continue;
        const b = d.a === a ? d.b : d.a;
        const part = this.g.divisionScale(p, a, b);
        return { side: [a, b], part };
      }
      const [first, second] = segment;
      const d = this.g.shares.get(first),
        e = this.g.shares.get(second);
      if (d && e && same([d.a, d.b], [e.a, e.b])) {
        const side: LineRef = [d.a, d.b];
        const along = this.g.share(second, ...side);
        const remaining = radSub(RAD_ONE, d.t);
        const value = radDiv(radSub(along.t, d.t), remaining);
        if (value && !radIsZero(value)) {
          // Express the difference of the two retained shares over the common side.
          const target = { point: second, a: first, b: d.b };
          const division: Division = { kind: 'division', ...target, t: value };
          const equations = [
            { point: first, a: d.a, b: d.b },
            { point: second, a: d.a, b: d.b },
          ] as const;
          this.g.s.add({ kind: 'section.division-solve', target, equations }, [d, along]);
          this.g.s.add({ kind: 'section.division-scale', division: target }, [division]);
          const between: Scale = { kind: 'directed-scale', first: segment, second: [first, d.b], scale: value };
          this.g.divisionScale(first, ...side);
          return { side, part: this.g.compose(segment, [first, d.b], side, between, this.g.relation([first, d.b], side)) };
        }
      }
      return { side: segment };
    };
    const left = normalize(first),
      right = normalize(second);
    if (same(left.side, right.side)) {
      if (left.part && right.part) {
        const composed = this.g.compose(first, left.side, second, left.part, right.part);
        this.relations.push(composed);
        return composed;
      }
      const part = left.part ?? right.part;
      if (part && directedScaleValue(part, first, second)) return part;
    }
    const equality =
      this.relations.find((r) => directedScaleValue(r, left.side, right.side)) ?? this.translatedScale(left.side, right.side);
    if (!equality) return null;
    let composed = equality;
    if (left.part) composed = this.g.compose(first, left.side, right.side, left.part, composed);
    if (right.part) composed = this.g.compose(first, right.side, second, composed, right.part);
    this.relations.push(composed);
    return composed;
  }
  private offsetParallelData(through: string, along: LineRef, carrier: LineRef) {
    for (const [b, v] of orientations(carrier))
      for (const [n, k] of orientations(along)) {
        const share = this.share(n, through, b);
        if (!share || radEq(share.t, RAD_ONE)) continue;
        const d = this.g.shares.get(k);
        if (!d || ![d.a, d.b].includes(through)) continue;
        const u = d.a === through ? d.b : d.a;
        const scale = this.nativeScale([through, k], [b, v]);
        if (!scale) continue;
        return { a: through, b, v, n, k, u, scale };
      }
    return null;
  }
  /**
   * A line `along` that meets the native line [a, u] (parallel to `carrier`) in a retained point n, with its other end
   * e off that line, is not parallel to [a, u]; the carrier is parallel to [a, u], so it is not parallel to `along`.
   */
  private inGeometricPlane(line: LineRef, plane: string): boolean {
    const actual = resolvePlane(this.g.s.snapshot, plane);
    return (
      !!actual &&
      line.every((id) => {
        const point = resolvePoint(this.g.s.snapshot, id);
        return !!point && radIsZero(vDot(actual.normal, vSub(point, actual.point)));
      })
    );
  }
  private slidingNonparallel(carrier: LineRef, along: LineRef): void {
    for (const [n, e] of orientations(along)) {
      const d = this.g.shares.get(n);
      if (!d || [d.a, d.b].includes(e) || [d.a, d.b].includes(n)) continue;
      const points = [d.a, d.b, e].map((id) => resolvePoint(this.g.s.snapshot, id));
      if (points.some((point) => !point) || vIsZero(vCross(vSub(points[1]!, points[0]!), vSub(points[2]!, points[0]!)))) continue;
      const line: LineRef = [d.a, d.b];
      if (!sourceParallel(this.g, carrier, line, nativeParallelFacts(this.g), true, false)) continue;
      sourceParallel(this.g, carrier, line, nativeParallelFacts(this.g), true);
      this.g.subparallel([n, d.a], line);
      this.g.transitive(carrier, line, [n, d.a]);
      this.g.nonparallel([n, d.a], along, [n, d.a, e]);
      this.g.subparallel(along, along);
      this.g.transferNonparallel(carrier, along, [n, d.a], along);
      return;
    }
    throw Error('parallel-side-condition');
  }
  private parallelNonparallel(carrier: LineRef, along: LineRef, through: string) {
    const common = carrier.find((id) => along.includes(id));
    if (!common) {
      const offset = this.offsetParallelData(through, along, carrier);
      if (!offset) {
        this.slidingNonparallel(carrier, along);
        return;
      }
      const { a, n, k, u } = offset;
      if (!sourceParallel(this.g, carrier, [a, u], nativeParallelFacts(this.g), true)) throw Error('parallel-carrier');
      this.g.subparallel([a, k], [a, u]);
      this.g.transitive(carrier, [a, u], [a, k]);
      this.g.nonparallel([a, k], along, [a, n, k]);
      this.g.subparallel(along, along);
      this.g.transferNonparallel(carrier, along, [a, k], along);
      return;
    }
    const triangle: Triple = [common, carrier.find((id) => id !== common)!, along.find((id) => id !== common)!];
    this.g.noncollinearTriangle(triangle);
    this.g.s.add({ kind: 'section.nonparallel', first: carrier, second: along, triangle }, [nc(triangle)]);
  }
  private build(entry: KnownPoint, preferMedian: boolean): string {
    const how = entry.how as Extract<PointHow, { kind: 'join' | 'parallel' }>;
    const carrierIds = how.carrier.points.map((p) => this.id(p));
    if (how.carrier.kind === 'face') {
      if (!this.g.native.some((f) => f.length === carrierIds.length && carrierIds.every((p) => f.includes(p))))
        throw Error('trace-carrier');
    } else if (
      how.carrier.kind !== 'section' ||
      this.trace.route.kind !== 'traces' ||
      !this.trace.route.sections.some((s) => s.length === carrierIds.length && carrierIds.every((p) => s.includes(p)))
    )
      throw Error('retained-route');
    const carrier = this.line(how.on);
    if (how.kind === 'parallel') {
      const through = this.id(how.through),
        along = this.line(how.named ?? how.along);
      const triangle = [...new Set([...carrier, ...along])];
      const statedCarrier =
        how.carrier.kind === 'section' &&
        carrierIds.length === 3 &&
        triangle.length === 3 &&
        carrierIds.every((point) => triangle.includes(point));
      const landing = this.plane(statedCarrier ? carrierIds : [through, ...carrier]);
      const flat = this.inGeometricPlane(along, landing);
      const plane = flat && !statedCarrier ? this.plane([through, ...carrier, ...along]) : landing;
      this.parallelNonparallel(carrier, along, through);
      if (flat) this.inDirection(along, plane);
      else {
        // The direction lies in a parallel plane of the figure (a face the line belongs to) and transfers to this one.
        const parallelTo = this.plane(along);
        this.inDirection(along, parallelTo);
        this.g.planeDirection(along, parallelTo, plane);
      }
      const alpha = this.g.question.plane;
      if (!sourcePlaneDirections(this.g).some((l) => same(l, along))) {
        // Earlier trace directions can also supply the retained parallel. A purely
        // numeric parallel never does: both endpoints must already lie in alpha.
        const declared = sourcePlaneDirections(this.g);
        const source = [...declared, this.line(how.along)].find((l) => sourceParallel(this.g, along, l, nativeParallelFacts(this.g), true));
        const reference = this.referencePlaneOf(along);
        if (reference) {
          this.inDirection(along, reference);
          this.g.planeDirection(along, reference, alpha);
        } else if (source) {
          if (!declared.some((l) => same(l, source))) this.inDirection(source, alpha);
          this.g.transferDirection(along, source, alpha);
        } else this.inDirection(along, alpha);
      }
      this.inPlane(through, plane);
      this.contain(carrier, plane);
      const definition = { kind: 'parallel-intersection' as const, through, direction: along, carrier };
      const point = this.g.s.addAux(definition, plainName(entry.point.name));
      this.g.s.add({ kind: 'construction.parallel-intersection', point, through, direction: along, carrier, plane }, [
        member(through, plane),
        direction(along, plane),
        contained(carrier, plane),
        { kind: 'not-parallel-directions', first: carrier, second: along },
      ]);
      this.g.s.add({ kind: 'section.parallel-membership', point, through, direction: along, plane: alpha }, [
        member(through, alpha),
        parallel([through, point], along),
        direction(along, alpha),
      ]);
      this.deriveParallel(point, through, along, carrier);
      this.widenShare(point);
      return point;
    }
    return this.join(this.line(how.through), carrier, plainName(entry.point.name), preferMedian);
  }
  /** The plane the question's plane is parallel to, when `line` lies in it: its direction is then a direction of the question's plane. */
  private referencePlaneOf(line: LineRef): string | null {
    const record = this.g.s.planes[this.g.question.plane];
    if (!('definition' in record) || record.definition.form !== 'parallel-plane') return null;
    const plane = this.g.carry(record.definition.reference);
    const holds = (point: string): boolean => {
      if (this.known(point, plane)) return true;
      const definition = this.g.s.snapshot.points[point]?.definition;
      return (
        definition?.kind === 'line-intersection' &&
        [definition.first, definition.second].some((l) => l.every((end) => this.known(end, plane)))
      );
    };
    return line.every(holds) ? plane : null;
  }
  /** A point retained over a part of a line is read over the whole of it, by composing its share with the share of that part. */
  private widenShare(point: string): void {
    const d = this.g.shares.get(point);
    if (!d) return;
    for (const [apex, end] of orientations([d.a, d.b])) {
      const e = this.g.shares.get(end);
      if (!e || ![e.a, e.b].includes(apex)) continue;
      const far = e.a === apex ? e.b : e.a;
      const inner = this.g.divisionScale(point, apex, end),
        outer = this.g.divisionScale(end, apex, far),
        composed = this.g.compose([apex, point], [apex, end], [apex, far], inner, outer);
      this.g.asDivision(point, apex, far, directedScaleValue(composed, [apex, point], [apex, far])!, composed);
      return;
    }
  }
  /** Equal translations of one segment: the sides [p, q] and [r, s] of the parallelogram whose other two sides are equal and parallel. */
  private translatedScale(first: LineRef, second: LineRef): Scale | null {
    for (const [p, q] of orientations(first))
      for (const [r, s] of orientations(second)) {
        const equality = this.relations.find(
          (relation): relation is Extract<Scale, { kind: 'equal-directed-segments' }> =>
            relation.kind === 'equal-directed-segments' &&
            directedScaleValue(relation, [p, r], [q, s]) !== null &&
            radEq(directedScaleValue(relation, [p, r], [q, s])!, RAD_ONE),
        );
        if (!equality) continue;
        this.g.s.add({ kind: 'section.parallelogram', cycle: [p, r, s, q] }, [
          { kind: 'equal-directed-segments', first: [p, r], second: [q, s] },
        ]);
        const relation: Scale = { kind: 'equal-directed-segments', first: [p, q], second: [r, s] };
        this.relations.push(relation);
        return relation;
      }
    return null;
  }
  private parallelogramDiagonals(first: LineRef, second: LineRef): ParallelogramEvidence | null {
    const [a, c] = first,
      [b, d] = second;
    if (new Set([a, b, c, d]).size !== 4) return null;
    const cycles: readonly Square[] = [
      [a, b, c, d],
      [b, c, d, a],
    ];
    for (const cycle of cycles) {
      const [p, q, r, s] = cycle;
      const sides = this.relations.find((fact) => {
        const scale = directedScaleValue(fact, [p, q], [s, r]);
        return scale && radEq(scale, RAD_ONE);
      });
      if (sides) return { cycle, sides };
    }
    return null;
  }
  private bisectDiagonals(point: string, { cycle, sides }: ParallelogramEvidence, premises: readonly ClaimPattern[]): void {
    this.g.s.add({ kind: 'section.parallelogram', cycle }, [sides]);
    this.g.s.add({ kind: 'section.diagonal-midpoints', cycle, point }, [{ kind: 'shape', cycle, property: 'parallelogram' }, ...premises]);
  }
  private midpointShares(point: string): Division[] {
    return [this.g.shares.get(point), this.alternateMidpoints.get(point)].filter((d): d is Division => !!d && radEq(d.t, HALF));
  }
  private completeSecondMedian(medians: TraceMedians, carrier: LineRef, meetingName: string): Division {
    if ('second' in medians) return medians.second;
    const [a, b, c] = medians.triangle;
    const otherEnd = carrier[0] === b ? carrier[1] : carrier[0];
    const centreName = freshPointName(
      [
        ...this.base.reservedNames,
        ...Object.values(this.names),
        ...(this.trace.known ?? this.trace.points).map(({ point }) => point.name),
        ...Object.values(this.g.s.snapshot.points).flatMap(({ name, preferredName }) => name ?? preferredName ?? []),
        meetingName,
      ].map((name) => ({ name })),
      ['O', 'O1', 'O2'],
    );
    const centre = this.g.s.addAux({ kind: 'midpoint', a: b, b: otherEnd }, centreName);
    if (!this.g.s.construct(centre)) throw Error('diagonal-midpoint');
    const half = this.g.register({ kind: 'division', point: centre, a: b, b: otherEnd, t: HALF });
    this.bisectDiagonals(centre, medians.parallelogram, [half]);
    const second: Division = { kind: 'division', point: centre, a, b: c, t: HALF };
    this.alternateMidpoints.set(centre, second);
    return second;
  }
  private nonparallelTransversals(first: LineRef, second: LineRef, scale: Scale): void {
    const triangle: Triple = [...first, second[1]];
    this.g.noncollinearTriangle(triangle);
    this.g.s.add({ kind: 'section.transversal-nonparallel', first, second }, [nc(triangle), scale]);
  }
  private join(through: LineRef, carrier: LineRef, name: string, preferMedian = false): string {
    const candidate = this.medianData(through, carrier);
    // A retained intermediate intersection reuses its proved side relations when completing a median would add a point.
    const medianFirst = candidate && (preferMedian || 'second' in candidate);
    const diagonals = medianFirst ? null : this.parallelogramDiagonals(through, carrier);
    const menelaus = medianFirst || diagonals ? null : this.menelausData(through, carrier);
    const crossed = medianFirst || diagonals || menelaus ? null : this.crossedData(through, carrier);
    const medians =
      candidate && (medianFirst || (!diagonals && !menelaus && !crossed))
        ? { ...candidate, second: this.completeSecondMedian(candidate, carrier, name) }
        : null;
    const splitMedian = medians && 'parallelogram' in medians;
    if (splitMedian) carrier = [medians.triangle[1], medians.second.point];
    let derived: readonly (readonly [string, Division])[] = [];
    const intercept = medians || diagonals || menelaus || crossed ? null : this.interceptData(through, carrier);
    const plane = this.plane(intercept ? [intercept.a, intercept.u, intercept.k, ...through, ...carrier] : [...through, ...carrier]);
    if (medians) {
      const { triangle, first, second } = medians;
      this.g.noncollinearTriangle(triangle);
      this.g.s.add({ kind: 'centre.medians-nonparallel', triangle, first: first.point, second: second.point }, [
        nc(triangle),
        first,
        second,
      ]);
    } else if (diagonals) {
      const [a, b, c, d] = diagonals.cycle;
      // The opposite sides directed as AB and CD have coefficient -1, so their diagonal transversals meet.
      this.nonparallelTransversals([a, c], [b, d], diagonals.sides);
    } else if (menelaus) {
      const { apex, a, b } = menelaus;
      // A share read over a shorter segment is the triangle's own; the point keeps its retained division elsewhere.
      const retained = through.map((point) => [point, this.g.shares.get(point)] as const);
      const first = this.shareOver(through[0], apex, a, true)!,
        second = this.shareOver(through[1], apex, b, true)!;
      derived = retained.map(([point]) => [point, this.g.shares.get(point)!] as const);
      for (const [point, division] of retained) if (division) this.g.shares.set(point, division);
      this.g.noncollinearTriangle([apex, ...carrier]);
      this.g.s.add({ kind: 'section.thales-nonparallel', apex, first: [first.b, second.b], second: through }, [
        nc([apex, ...carrier]),
        first,
        second,
      ]);
    } else if (crossed) {
      this.nonparallelTransversals([crossed.a, crossed.b], [crossed.u, crossed.v], crossed.scale);
    } else if (intercept) {
      const { n, u, k } = intercept;
      this.g.noncollinearTriangle([n, u, k]);
      this.g.nonparallel([u, k], through, [n, u, k]);
      if (!this.proveParallel(carrier, [u, k])) throw Error('intercept-parallel');
      this.g.subparallel(through, through);
      this.g.transferNonparallel(carrier, through, [u, k], through);
    } else throw Error('join-ratio');
    this.contain(through, plane);
    this.contain(carrier, plane);
    const definition = { kind: 'line-intersection' as const, first: through, second: carrier };
    const point = this.g.s.addAux(definition, name);
    this.names[point] = name;
    this.g.s.add({ kind: 'construction.line-intersection', point, first: through, second: carrier, plane }, [
      contained(through, plane),
      contained(carrier, plane),
      { kind: 'not-parallel-directions', first: through, second: carrier },
    ]);
    this.inPlane(point, plane);
    // A trace of the reference plane is a line of that plane, not of the question's.
    if (this.inGeometricPlane(through, this.g.question.plane)) {
      this.contain(through, this.g.question.plane);
      this.g.s.add({ kind: 'incidence.point-on-contained-line', point, line: through, plane: this.g.question.plane }, [
        on(point, through),
        contained(through, this.g.question.plane),
      ]);
    }
    if (medians) {
      const { triangle, first, second } = medians;
      const [a, b] = triangle;
      this.g.s.add({ kind: 'centre.medians-cross', point, triangle, first: first.point, second: second.point }, [
        nc(triangle),
        first,
        second,
        on(point, [a, first.point]),
        on(point, [b, second.point]),
      ]);
      this.g.register({ kind: 'division', point, a: b, b: second.point, t: TWO_THIRDS });
      if (splitMedian) this.widenShare(point);
    } else if (diagonals) {
      this.bisectDiagonals(point, diagonals, [on(point, through), on(point, carrier)]);
      this.g.register({ kind: 'division', point, a: carrier[0], b: carrier[1], t: HALF });
      this.alternateMidpoints.set(point, { kind: 'division', point, a: through[0], b: through[1], t: HALF });
    } else if (menelaus) {
      const retained = derived.map(([p]) => [p, this.g.shares.get(p)] as const);
      for (const [p, division] of derived) this.g.shares.set(p, division);
      this.g.menelaus([menelaus.a, menelaus.apex, menelaus.b], through[0], through[1], point);
      for (const [p, division] of retained) if (division) this.g.shares.set(p, division);
    } else if (intercept) {
      const { a, b, n, u, k, scale } = intercept;
      const collinear = (first: LineRef, second: LineRef, carrier: LineRef) => {
        [...new Set([...first, ...second])].forEach((p) => this.g.online(p, carrier));
        this.g.s.add(
          { kind: 'section.collinear-directions', first, second, carrier },
          [...new Set([...first, ...second])].map((p) => on(p, carrier)),
        );
        return parallel(first, second);
      };
      this.g.s.add({ kind: 'section.triangle-scale', first: [n, a, point], second: [n, u, k], knownFirst: [n, a], knownSecond: [n, u] }, [
        nc([n, u, k]),
        scale,
        collinear([n, point], [n, k], through),
        parallel([a, point], [u, k]),
      ]);
      this.g.subparallel([a, point], carrier);
      this.g.transitive([a, point], carrier, [u, k]);
      const ratio: Scale = { kind: 'directed-scale', first: [a, point], second: [u, k], scale: directedScaleValue(scale, [n, a], [n, u])! };
      this.relations.push(ratio);
      const native = this.nativeScale([u, k], [a, b]);
      if (!native) throw Error('intercept-native-scale');
      const complete = this.g.compose([a, point], [u, k], [a, b], ratio, native);
      this.g.asDivision(point, a, b, directedScaleValue(complete, [a, point], [a, b])!, complete);
    } else {
      const { a, b, u, v, scale } = crossed!;
      const known = directedScaleValue(scale, [a, u], [b, v])!;
      this.g.s.add({ kind: 'incidence.replace-collinear', triangle: [b, a, v], point }, [nc([a, b, v]), on(point, [a, b])]);
      const collinear = (first: LineRef, second: LineRef, carrier: LineRef) => {
        [...new Set([...first, ...second])].forEach((p) => this.g.online(p, carrier));
        this.g.s.add(
          { kind: 'section.collinear-directions', first, second, carrier },
          [...new Set([...first, ...second])].map((p) => on(p, carrier)),
        );
        return parallel(first, second);
      };
      this.g.s.add(
        { kind: 'section.triangle-scale', first: [point, a, u], second: [point, b, v], knownFirst: [a, u], knownSecond: [b, v] },
        [nc([point, b, v]), scale, collinear([point, a], [point, b], carrier), collinear([point, u], [point, v], through)],
      );
      this.g.s.add({ kind: 'section.scale-as-division', point: a, a: point, b }, [
        { kind: 'directed-scale', first: [point, a], second: [point, b], scale: known },
      ]);
      const d: Division = { kind: 'division', point: a, a: point, b, t: known };
      const t = radDiv(known, radSub(known, RAD_ONE));
      if (!t) throw Error('parallel-transversals');
      this.g.solveDivision({ point, a, b }, t, [d]);
    }
    return point;
  }
  /** Two carried lines are medians only when their proved midpoints belong to opposite sides of one triangle. */
  private medianData(through: LineRef, carrier: LineRef): TraceMedians | null {
    for (const [a, m] of orientations(through))
      for (const first of this.midpointShares(m))
        for (const [b, n] of orientations(carrier)) {
          if (![first.a, first.b].includes(b)) continue;
          const c = first.a === b ? first.b : first.a;
          const triangle: Triple = [a, b, c];
          if (new Set([...triangle, m, n]).size !== 5) continue;
          const second = this.midpointShares(n).find(({ a: p, b: q }) => same([p, q], [a, c]));
          if (second) return { triangle, first, second };
          const parallelogram = this.parallelogramDiagonals([a, c], carrier);
          if (parallelogram) return { triangle, first, parallelogram };
        }
    return null;
  }
  /** A parallel carrier cut by a transversal through a proved point of the triangle's base. */
  private interceptData(through: LineRef, carrier: LineRef) {
    for (const [a, b] of orientations(carrier))
      for (const [n, k] of orientations(through)) {
        const d = this.g.shares.get(n);
        if (!d || ![d.a, d.b].includes(a)) continue;
        const u = d.a === a ? d.b : d.a;
        if (u === k || !this.proveParallel(carrier, [u, k])) continue;
        const scale = this.nativeScale([n, a], [n, u]);
        if (scale) return { a, b, n, u, k, scale };
      }
    return null;
  }
  private proveParallel(first: LineRef, second: LineRef): boolean {
    const normalize = (l: LineRef): LineRef => {
      for (const [a, p] of orientations(l)) {
        const d = this.g.shares.get(p);
        if (d && [d.a, d.b].includes(a)) return [a, d.a === a ? d.b : d.a];
      }
      return l;
    };
    const a = normalize(first),
      b = normalize(second);
    if (!sourceParallel(this.g, a, b, nativeParallelFacts(this.g), true)) return false;
    if (!same(first, a)) {
      this.g.subparallel(first, a);
      if (!same(a, b)) this.g.transitive(first, a, b);
    }
    if (!same(second, b)) {
      this.g.subparallel(second, b);
      if (!same(first, b)) this.g.transitive(first, b, second);
      else this.g.subparallel(first, second);
    }
    return true;
  }
  /** A reflected end and an interior point on one lateral can serve as one base of a trapezoid. */
  private reflectedTraceBase(outside: string, carrier: LineRef, firstLateral: LineRef, secondLateral: LineRef): boolean {
    const [base] = firstLateral;
    if (!carrier.includes(base)) return false;
    const inside = carrier.find((point) => point !== base)!;
    const outer = this.share(outside, ...secondLateral);
    const inner = this.share(inside, ...secondLateral);
    if (!outer || !radEq(outer.t, radNeg(RAD_ONE)) || !inner || radSign(inner.t) <= 0 || radSign(radSub(RAD_ONE, inner.t)) <= 0)
      return false;
    return this.relations.some((claim) => {
      const scale = claim.kind === 'equal-directed-segments' && directedScaleValue(claim, firstLateral, secondLateral);
      return scale && radEq(scale, RAD_ONE);
    });
  }
  meeting(meeting: Pt, carrier: LineRef, measure: 'ratio' | 'length'): string {
    if (this.entry(meeting) || this.base.points[meeting.id]) return this.id(meeting, true);
    const through = this.line(this.trace.line);
    if (this.medianData(through, carrier)) {
      const point = this.join(through, carrier, plainName(meeting.name), true);
      if (!vEq(resolvePoint(this.g.s.snapshot, point)!, meeting.position)) throw Error('meeting-mismatch');
      return point;
    }
    // One extra intercept suffices when a retained point divides a base and the other
    // lies on a parallel ray: extend the trace to the opposite native parallel.
    for (const [n, k] of orientations(through)) {
      const d = this.g.shares.get(n);
      if (!d) continue;
      for (const [a, u] of orientations([d.a, d.b]))
        for (const face of this.g.native)
          for (let at = 0; at < face.length; at++) {
            const edge: LineRef = [face[at], face[(at + 1) % face.length]];
            if (!edge.includes(a) || edge.includes(u) || !this.proveParallel(edge, [u, k])) continue;
            const used = new Set(
              [
                ...Object.values(this.names),
                ...this.base.reservedNames,
                ...Object.values(this.base.points).map((p) => p.name ?? p.preferredName),
              ].map((name) => name && plainName(name)),
            );
            const name = ['X', 'Y', 'Z', 'T'].find((name) => !used.has(name));
            if (!name) throw Error('auxiliary-name');
            const point = this.join(through, edge, name);
            const otherEnd = edge[0] === a ? edge[1] : edge[0];
            const crossByParallelBases = measure === 'ratio' && this.reflectedTraceBase(point, carrier, [u, k], [a, otherEnd]);
            // Both representatives lie on the retained trace. Its native end supplies a whole parallel base.
            // Admit the carrier from the native lateral before placing its opposite division point in the plane.
            const crossingCarrier: LineRef = crossByParallelBases && carrier[0] !== u ? [carrier[1], carrier[0]] : carrier;
            const result = this.join([crossByParallelBases ? k : n, point], crossingCarrier, plainName(meeting.name), true);
            if (!vEq(resolvePoint(this.g.s.snapshot, result)!, meeting.position)) throw Error('meeting-mismatch');
            return result;
          }
    }
    throw Error('auxiliary-transversal');
  }
  /**
   * The division of `point` over [apex, end]. A point retained on another ray of the same apex is read over the
   * shorter segment by composing its share with the share of `end`; `emit` records that composition (a dry
   * run only reports the value, so a rejected candidate leaves no step behind).
   */
  private shareOver(point: string, apex: string, end: string, emit: boolean): Division | null {
    const direct = this.share(point, apex, end);
    if (direct) return direct;
    const d = this.g.shares.get(point),
      e = this.g.shares.get(end);
    if (!d || !e) return null;
    const other = d.a === apex ? d.b : d.b === apex ? d.a : null;
    if (!other || other === end || !same([e.a, e.b], [apex, other])) return null;
    const along = (x: Division) => (x.a === apex ? x.t : radSub(RAD_ONE, x.t));
    const t = radDiv(along(d), along(e));
    if (!t || radIsZero(t)) return null;
    if (emit) {
      const outer = this.g.divisionScale(point, apex, other),
        inner = this.g.divisionScale(end, apex, other),
        composed = this.g.compose([apex, point], [apex, other], [apex, end], outer, inner);
      return this.g.asDivision(point, apex, end, directedScaleValue(composed, [apex, point], [apex, end])!, composed);
    }
    return { kind: 'division', point, a: apex, b: end, t };
  }
  private menelausData(through: LineRef, carrier: LineRef) {
    const first = this.g.shares.get(through[0]),
      second = this.g.shares.get(through[1]);
    if (!first || !second) return null;
    // Shares already retained on the triangle's own sides come first; a share re-read over a shorter segment is the fallback.
    for (const derive of [false, true])
      for (const [a, b] of orientations(carrier)) {
        const apexes = derive
          ? [first.a, first.b].filter((id) => id !== a && id !== b)
          : [[first.a, first.b].find((id) => [second.a, second.b].includes(id))].filter((id): id is string => !!id);
        for (const apex of apexes) {
          const p = this.shareOver(through[0], apex, a, false),
            q = this.shareOver(through[1], apex, b, false);
          if (p && q && !radEq(p.t, q.t) && (derive || (this.share(through[0], apex, a) && this.share(through[1], apex, b))))
            return { apex, a, b };
        }
      }
    return null;
  }
  private crossedData(through: LineRef, carrier: LineRef) {
    for (const [a, b] of orientations(carrier))
      for (const [u, v] of orientations(through)) {
        const scale = this.nativeScale([a, u], [b, v]);
        if (scale && !radEq(directedScaleValue(scale, [a, u], [b, v])!, RAD_ONE)) return { a, b, u, v, scale };
      }
    return null;
  }
  private deriveParallel(point: string, through: string, along: LineRef, carrier: LineRef) {
    for (const [apex, end] of orientations(carrier))
      for (const [u, v] of orientations(along)) {
        if (v !== end) continue;
        let forward = this.share(through, apex, u);
        const inverse = this.share(u, apex, through);
        // A retained point and `u` may divide one native edge, so `through` divides the ray to `u` by the ratio of their shares.
        const retained = !forward && !inverse ? this.g.shares.get(through) : undefined;
        if (!forward && !inverse) {
          const ratio = this.nativeScale([apex, through], [apex, u]);
          const t = ratio && directedScaleValue(ratio, [apex, through], [apex, u]);
          if (!ratio || !t) continue;
          forward = this.g.asDivision(through, apex, u, t, ratio);
        }
        if (forward) {
          this.g.online(through, [apex, u]);
          this.g.thales(apex, [u, v], [through, point]);
          // The edge share of `through` stays its retained division.
          if (retained) this.g.register(retained);
        } else {
          this.g.online(u, [apex, through]);
          this.g.online(v, [apex, end]);
          this.g.s.add({ kind: 'incidence.replace-carrier', point: v, line: [apex, point], carrier }, [on(point, carrier)]);
          this.g.noncollinearTriangle([apex, end, through]);
          this.g.s.add({ kind: 'incidence.replace-collinear', triangle: [apex, end, through], point }, [
            nc([apex, end, through]),
            on(point, carrier),
          ]);
          this.g.s.add({ kind: 'section.thales', apex, first: [through, point], second: [u, v] }, [
            nc([apex, through, point]),
            on(u, [apex, through]),
            on(v, [apex, point]),
            parallel([u, v], [through, point]),
            inverse!,
          ]);
          const d: Division = { kind: 'division', point: v, a: apex, b: point, t: inverse!.t };
          const t = radDiv(RAD_ONE, d.t);
          if (!t) throw Error('zero-share');
          this.g.solveDivision({ point, a: apex, b: v }, t, [d]);
        }
        return;
      }
    const offset = this.offsetParallelData(through, along, carrier);
    if (!offset) {
      // A parallel through K on the side at B can meet AB beyond B. Compare BKX
      // with AMB: BK/AM fixes BX/AB, including its sign on the carrier BA.
      for (const [a, b] of orientations(carrier)) {
        if (!along.includes(b)) continue;
        const m = along.find((id) => id !== b)!;
        if (through === b || m === a) continue;
        const first: LineRef = [b, through],
          second: LineRef = [a, m];
        const scale = this.nativeScale(first, second);
        if (!scale) continue;
        this.g.triangleScale([b, through, point], [a, m, b], first, second, [
          scale,
          this.g.subparallel([b, point], carrier),
          parallel([through, point], along),
        ]);
        const relation = this.g.relation([b, point], [a, b]);
        this.g.asDivision(point, b, a, directedScaleValue(relation, [b, point], [b, a])!, relation);
        return;
      }
      if (this.parallelSideTriangles(point, through, along, carrier)) return;
      throw Error('parallel-ratio');
    }
    const { a, b, v, n, k, scale } = offset;
    const base = this.nativeScale([a, b], [n, a]);
    if (!base) throw Error('parallel-base-ratio');
    this.g.subparallel([a, b], [a, b]);
    this.g.subparallel([n, a], [a, b]);
    this.g.subparallel([b, point], carrier);
    this.g.transitive([b, point], carrier, [a, k]);
    this.g.triangleScale(
      [a, b, point],
      [n, a, k],
      [a, b],
      [n, a],
      [base, parallel([a, b], [n, a]), parallel([b, point], [a, k]), parallel([a, point], along)],
    );
    const ratio = this.g.compose([b, point], [a, k], [b, v], this.g.relation([b, point], [a, k]), scale);
    const t = directedScaleValue(ratio, [b, point], [b, v])!;
    this.g.asDivision(point, b, v, t, ratio);
    this.relations.push(ratio);
  }
  /** The reference trace and its parallel cut similar triangles on transverse carrier sides. */
  private parallelSideTriangles(point: string, through: string, along: LineRef, carrier: LineRef): boolean {
    for (const [referenceSide, referenceBase] of orientations(along)) {
      const side = this.g.shares.get(referenceSide),
        base = this.g.shares.get(referenceBase);
      if (!side || !base) continue;
      const corner = [side.a, side.b].find((end) => [base.a, base.b].includes(end));
      if (!corner) continue;
      const referenceEdge: LineRef = [corner, referenceSide];
      for (const [vertex, opposite] of orientations(carrier)) {
        const first: LineRef = [through, vertex],
          second: LineRef = [referenceBase, corner];
        const baseScale = this.nativeScale(first, second);
        const sideScale = this.nativeScale(referenceEdge, [vertex, opposite]);
        if (!baseScale || !sideScale || !this.proveParallel(carrier, referenceEdge)) continue;
        const line: LineRef = [vertex, point];
        this.g.subparallel(line, carrier);
        this.g.transitive(line, carrier, referenceEdge);
        this.g.triangleScale([through, vertex, point], [referenceBase, corner, referenceSide], first, second, [
          baseScale,
          parallel(line, referenceEdge),
          parallel([through, point], along),
        ]);
        const ratio = this.g.compose(line, referenceEdge, [vertex, opposite], this.g.relation(line, referenceEdge), sideScale);
        this.g.asDivision(point, vertex, opposite, directedScaleValue(ratio, line, [vertex, opposite])!, ratio);
        this.relations.push(ratio);
        return true;
      }
    }
    return false;
  }
}

/** Source admission does not enumerate a trace or choose a mathematical meeting point. */
export function prepareTraceMeasureSource(kind: 'segment-plane-ratio' | 'segment-plane-length', input: SolveInput) {
  const [from] = input.slots.from,
    [to] = input.slots.to;
  const admitted = prepareSectionSource(
    { ...input, route: undefined },
    'section',
    [from?.id, to?.id].filter((id): id is string => !!id),
  );
  if (admitted.status !== 'ready') return admitted;
  if (
    !from ||
    !to ||
    ![from, to].every((point) => admitted.base.points[point.id] && vEq(resolvePoint(admitted.base, point.id)!, point.position))
  )
    return { status: 'outside-framework' as const, reason: 'measure-endpoints' };
  return { ...admitted, kind, a: from.id, b: to.id, plane: admitted.question.plane };
}

/** The chosen original root must answer the current source header, including its ordered endpoints. */
export function traceMeasureQuestion(
  source: Extract<ReturnType<typeof prepareTraceMeasureSource>, { status: 'ready' }>,
  target: RuleBinding,
): MeasureQuestion | null {
  if (
    target.kind !== 'measure.trace-meeting' ||
    target.a !== source.a ||
    target.b !== source.b ||
    target.plane !== source.plane ||
    target.measure !== (source.kind === 'segment-plane-ratio' ? 'ratio' : 'length')
  )
    return null;
  return source.kind === 'segment-plane-ratio'
    ? { kind: 'segment-ratio', numerator: [source.a, target.point], denominator: [target.point, source.b] }
    : { kind: 'segment-length', segment: [source.a, target.point] };
}

/** A saved display route names only exact original carriers consumed by the checked construction. */
export function traceMeasureRoute(snapshot: ProofSnapshot, proof: ReplayedProof, route: RouteCode) {
  if (
    route.kind !== 'traces' ||
    proof.snapshot !== snapshot.id ||
    !snapshot.figure ||
    proof.applications.find((application) => application.id === proof.root.app)?.binding.kind !== 'measure.trace-meeting'
  )
    return null;
  const carrierIds = [
    ...new Set(
      proof.applications.flatMap((application) =>
        application.binding.kind === 'construction.line-intersection' || application.binding.kind === 'construction.parallel-intersection'
          ? [application.binding.plane]
          : [],
      ),
    ),
  ];
  const contains = (plane: string, points: readonly string[]) => {
    const actual = resolvePlane(snapshot, plane);
    return (
      !!actual &&
      points.every((id) => {
        const point = resolvePoint(snapshot, id);
        return !!point && radIsZero(vDot(actual.normal, vSub(point, actual.point)));
      })
    );
  };
  const faces = sectionNativeFaces(snapshot.figure);
  const nonnative = carrierIds.filter((plane) => !faces.some((face) => contains(plane, face)));
  const verified = route.sections.map((section) => {
    if (new Set(section).size !== section.length || section.length < 3 || section.some((id) => snapshot.points[id]?.origin !== 'given'))
      return false;
    const points = section.map((id) => resolvePoint(snapshot, id)!);
    if (!points.some((point, index) => index > 1 && !vIsZero(vCross(vSub(points[1], points[0]), vSub(point, points[0]))))) return false;
    return nonnative.some((plane) => contains(plane, section));
  });
  if (verified.some((ok) => !ok) || nonnative.some((plane) => !route.sections.some((section) => contains(plane, section)))) return null;
  const vertices = new Set(faces.flat());
  const names = route.sections.map((section) => section.map((id) => displayName(snapshot.points[id].name!)).join(''));
  const label = route.sections.some((section) => section.some((id) => !vertices.has(id)))
    ? routeLabels.tracesAuxiliaryPlanes(names)
    : routeLabels.tracesSections(names);
  return { route, routeLabel: names.length ? label : routeLabels.tracesFaces() };
}

/** Unsupported admission and failed bounded proof remain distinct for fallback diagnostics. */
export function prepareTraceContinuation(
  kind: 'segment-plane-ratio' | 'segment-plane-length',
  input: SolveInput,
  trace: Extract<PlaneTrace, { ok: true }>,
  meeting: Pt,
) {
  const refused = (reason: string) => ({ status: 'outside-framework' as const, reason });
  const admitted = prepareTraceMeasureSource(kind, input);
  if (admitted.status !== 'ready') return refused(admitted.reason);
  const { base, context } = admitted;
  const [from] = input.slots.from,
    [to] = input.slots.to;
  let retained: RetainedTrace, point: string;
  try {
    retained = new RetainedTrace(base, trace);
    point = retained.meeting(meeting, [from.id, to.id], kind === 'segment-plane-ratio' ? 'ratio' : 'length');
  } catch (error) {
    return refused(error instanceof Error ? error.message : 'trace-definition');
  }
  const g = retained.g,
    share = g.shares.get(point);
  if (!share || !same([share.a, share.b], [from.id, to.id])) return refused('measure-share');
  const question: MeasureQuestion =
    kind === 'segment-plane-ratio'
      ? { kind: 'segment-ratio', numerator: [from.id, point], denominator: [point, to.id] }
      : { kind: 'segment-length', segment: [from.id, point] };
  const target: Extract<RuleBinding, { kind: 'measure.trace-meeting' }> = immutable({
    kind: 'measure.trace-meeting',
    point,
    a: from.id,
    b: to.id,
    plane: g.question.plane,
    measure: kind === 'segment-plane-ratio' ? 'ratio' : 'length',
  });
  g.s.add(target, [
    share,
    member(point, g.question.plane),
    ...(kind === 'segment-plane-length' ? [{ kind: 'length-sq' as const, segment: [from.id, to.id] as LineRef }] : []),
  ]);
  const { id: _planningId, ...snapshotInput } = g.s.snapshot;
  const assembled = freezeSnapshot({ ...snapshotInput, admission: base.admission, section: base.section });
  return {
    status: 'ready' as const,
    snapshot: assembled,
    context,
    question,
    demands: g.s.demands,
    names: retained.names,
    target,
    route: trace.route,
  };
}

export function traceMeasureGoalPolicy(
  snapshot: ProofSnapshot,
  question: MeasureQuestion,
  target: Extract<RuleBinding, { kind: 'measure.trace-meeting' }>,
): GoalProofPolicy {
  const binding = immutable(target),
    measure = measureGoalPolicy(snapshot, question);
  return Object.freeze<GoalProofPolicy>({
    id: `trace-meeting:${snapshot.id}:${stableKey(binding)}`,
    accept(candidate, proof) {
      return (
        measure.accept(candidate, proof) &&
        stableKey(proof.applications.find((app) => app.id === proof.root.app)?.binding) === stableKey(binding)
      );
    },
  });
}

export function schoolSegmentPlaneContinuation(
  kind: 'segment-plane-ratio' | 'segment-plane-length',
  input: SolveInput,
  trace: Extract<PlaneTrace, { ok: true }>,
  meeting: Pt,
): MethodSolveOutcome {
  const prepared = prepareTraceContinuation(kind, input, trace, meeting);
  if (prepared.status !== 'ready')
    return { ok: false, error: prepared.reason, search: noSearchDiagnostics('trace-measure', prepared.status, prepared.reason) };
  return solvePreparedPlaneDivision(prepared, `trace.measure.${stableKey(trace.route)}`, traceMeasureRenderPolicy);
}

/** Presentation partition only; the exact original applications authorize every mathematical statement. */
export const traceMeasureRenderPolicy = {
  ...TRACE_MEASURE_RENDER_POLICY,
  id: 'retained-trace-auxiliary-measure-v1',
  partition: (proof: Parameters<NonNullable<typeof TRACE_MEASURE_RENDER_POLICY.partition>>[0]) =>
    TRACE_MEASURE_RENDER_POLICY.partition?.(proof) ?? planeDivisionParagraphs(proof),
};

export function solvePreparedPlaneDivision(
  prepared: Extract<ReturnType<typeof prepareTraceContinuation>, { status: 'ready' }>,
  _proposalId: string,
  renderPolicy = TRACE_MEASURE_RENDER_POLICY,
): MethodSolveOutcome {
  const { snapshot: assembled, context, question, demands, names, target } = prepared;
  const goal = measureGoal(question);
  const found = lowerTraceMeasureCertificate({
    snapshot: assembled,
    context,
    demands,
    target,
    goal,
    goalPolicy: traceMeasureGoalPolicy(assembled, question, target),
    rules: TRACE_MEASURE_RULES,
    authority: SECTION_AUTHORITY,
  });
  const search = {
    ...noSearchDiagnostics('trace-measure', found.status, found.status === 'checked' ? found.profile : found.reason),
    stats: found.stats,
  };
  if (found.status !== 'checked') return { ok: false, error: found.reason, search };
  try {
    const plan = buildRenderPlan(assembled, found.proof, TRACE_MEASURE_RULES, { policy: renderPolicy });
    const rendered = finalizePresentation(
      renderMeasureSolution(assembled, found.proof, TRACE_MEASURE_RULES, question, plan, parallelCutRatioNames(found.proof, names), true),
      found.proof,
      assembled,
    );
    if (rendered.derivation.gaps.length)
      return { ok: false, error: 'presentation-gaps', search: { ...search, outcome: 'presentation-gaps' } };
    return {
      ok: true,
      finish: 'semantic-proof',
      search,
      solution: { ...rendered.solution, steps: withDistinctTitles(rendered.solution.steps), argument: 'school' },
      diagnostics: retainedEvidence(found.proof, rendered.rendered, assembled, rendered.derivation),
    };
  } catch {
    return { ok: false, error: 'presentation', search: { ...search, outcome: 'render-error', reason: 'presentation' } };
  }
}
