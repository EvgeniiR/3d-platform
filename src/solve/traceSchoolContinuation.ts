import { withDistinctTitles } from './restatedLines';
/** A retained trace proposes definitions; original sources and ordinary theorem replay prove its measures. */
import { RAD_ONE, radDiv, radEq, radSub, type Rad } from '../math/rad';
import { plainName } from '../math/format';
import { vEq } from '../math/vec3';
import { freezeSnapshot, immutable, stableKey } from './claim/identity';
import { compete, ordinaryRenderPlan } from './claim/competition';
import { resolvePoint } from './claim/truth';
import type { Claim, GoalProofPolicy, LineRef, ProofSnapshot, RuleBinding, Triple } from './claim/types';
import { TRACE_MEASURE_RENDER_POLICY } from './traceMeasurementTeaching';
import { measureGoal, measureGoalPolicy } from './measures/solve';
import { renderMeasureSolution } from './measures/templates';
import type { MeasureQuestion } from './measures/types';
import type { KnownPoint, PointHow } from './planarRatio';
import { focusRules } from './planning/focus';
import { directedScaleValue } from './rules/sectionRatios';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { prepareSectionSource } from './sections/prepare';
import { SECTION_RULES, composeSectionRules } from './sections/registry';
import { PARALLEL_PROJECTION_RULES } from './rules/parallelProjection';
import { transversalNonparallel } from './rules/transversalNonparallel';
import { traceMeetingReading } from './rules/traceMeetingReading';
import { definitionNativeRectangle } from './rules/nativeSolidProperties';
export const TRACE_MEASURE_RULES = composeSectionRules(SECTION_RULES, PARALLEL_PROJECTION_RULES, [
  transversalNonparallel,
  traceMeetingReading,
  definitionNativeRectangle,
]);
import { TraceBoundaryBuilder, contained, direction, member, nc, on, parallel, type Division } from './sections/traceBoundaryBuilder';
import { nativeParallelFacts, sourceParallel, sourcePlaneDirections } from './sections/sourceNativeDirectionClosure';
import { noSearchDiagnostics, searchDiagnostics } from './searchDiagnostics';
import type { PlaneTrace } from './traceTypes';
import type { MethodSolveOutcome, Pt, SolveInput } from './types';

const same = (a: LineRef, b: LineRef) => a.every((p) => b.includes(p));
const orientations = (l: LineRef): readonly LineRef[] => [l, [l[1], l[0]]];
type Scale = Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>;
/** No positions enter coefficient arithmetic: every cached share names a demanded theorem. */
class RetainedTrace {
  readonly g: TraceBoundaryBuilder;
  readonly names: Record<string, string> = {};
  private readonly ids = new Map<KnownPoint, string>();
  private readonly active = new Set<KnownPoint>();
  private readonly relations: Scale[];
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
  id(p: Pt): string {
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
    const id = this.build(entry);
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
    const record = this.g.s.planes[plane];
    if ('triple' in record && record.triple.includes(point)) return;
    if (plane === this.g.question.plane) return;
    const face = this.g.native.find((f) => this.g.facePlane(f) === plane);
    if (face?.includes(point)) return;
    const d = this.g.shares.get(point);
    if (d) {
      this.inPlane(d.a, plane);
      this.inPlane(d.b, plane);
      this.g.s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [d, member(d.a, plane), member(d.b, plane)]);
      return;
    }
    const def = this.g.s.snapshot.points[point]?.definition;
    const carrier = def?.kind === 'line-intersection' ? def.second : def?.kind === 'parallel-intersection' ? def.carrier : null;
    if (!carrier) throw Error('carrier-incidence');
    this.contain(carrier, plane);
    this.g.s.add({ kind: 'incidence.point-on-contained-line', point, line: carrier, plane }, [
      on(point, carrier),
      contained(carrier, plane),
    ]);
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
    const supports = (p: string, f: readonly string[]): boolean =>
      f.includes(p) || (!!this.g.shares.get(p) && [this.g.shares.get(p)!.a, this.g.shares.get(p)!.b].every((id) => f.includes(id)));
    const face = this.g.native.find((f) => points.every((p) => supports(p, f)));
    if (face) return this.g.facePlane(face);
    const native = [
      ...new Set(
        points.flatMap((p) => {
          const d = this.g.shares.get(p);
          return d ? [d.a, d.b] : [p];
        }),
      ),
    ];
    if (native.length !== 3 || !this.g.s.noncollinear(...(native as unknown as Triple))) throw Error('carrier-plane');
    const plane = this.g.s.carrier(native as unknown as Triple);
    this.g.s.add({ kind: 'section.plane-definition', plane });
    return plane;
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
    const equality = this.relations.find((r) => directedScaleValue(r, left.side, right.side));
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
  private parallelNonparallel(carrier: LineRef, along: LineRef, through: string) {
    const common = carrier.find((id) => along.includes(id));
    if (!common) {
      const offset = this.offsetParallelData(through, along, carrier);
      if (!offset) throw Error('parallel-side-condition');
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
  private build(entry: KnownPoint): string {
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
      const plane = this.plane([through, ...carrier, ...along]);
      this.parallelNonparallel(carrier, along, through);
      this.inDirection(along, plane);
      const alpha = this.g.question.plane;
      if (!sourcePlaneDirections(this.g).some((l) => same(l, along))) {
        // Earlier trace directions can also supply the retained parallel. A purely
        // numeric parallel never does: both endpoints must already lie in alpha.
        const source = sourcePlaneDirections(this.g).find((l) => sourceParallel(this.g, along, l, nativeParallelFacts(this.g), true));
        if (source) this.g.transferDirection(along, source, alpha);
        else this.inDirection(along, alpha);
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
      return point;
    }
    const through = this.line(how.through),
      plane = this.plane([...through, ...carrier]);
    const menelaus = this.menelausData(through, carrier);
    const crossed = menelaus ? null : this.crossedData(through, carrier);
    if (menelaus) {
      const { apex, first, second } = menelaus;
      this.g.noncollinearTriangle([apex, ...carrier]);
      this.g.s.add({ kind: 'section.thales-nonparallel', apex, first: [first.b, second.b], second: through }, [
        nc([apex, ...carrier]),
        first,
        second,
      ]);
    } else if (crossed) {
      this.g.noncollinearTriangle([crossed.a, crossed.b, crossed.v]);
      this.g.s.add({ kind: 'section.transversal-nonparallel', first: [crossed.a, crossed.b], second: [crossed.u, crossed.v] }, [
        nc([crossed.a, crossed.b, crossed.v]),
        crossed.scale,
      ]);
    } else throw Error('join-ratio');
    this.contain(through, plane);
    this.contain(carrier, plane);
    const definition = { kind: 'line-intersection' as const, first: through, second: carrier };
    const point = this.g.s.addAux(definition, plainName(entry.point.name));
    this.g.s.add({ kind: 'construction.line-intersection', point, first: through, second: carrier, plane }, [
      contained(through, plane),
      contained(carrier, plane),
      { kind: 'not-parallel-directions', first: through, second: carrier },
    ]);
    this.contain(through, this.g.question.plane);
    this.g.s.add({ kind: 'incidence.point-on-contained-line', point, line: through, plane: this.g.question.plane }, [
      on(point, through),
      contained(through, this.g.question.plane),
    ]);
    if (menelaus) this.g.menelaus([menelaus.first.b, menelaus.apex, menelaus.second.b], through[0], through[1], point);
    else {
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
  private menelausData(through: LineRef, carrier: LineRef) {
    for (const [a, b] of orientations(carrier)) {
      const first = this.g.shares.get(through[0]),
        second = this.g.shares.get(through[1]);
      if (!first || !second) continue;
      const apex = [first.a, first.b].find((id) => [second.a, second.b].includes(id));
      if (!apex) continue;
      const p = this.share(through[0], apex, a),
        q = this.share(through[1], apex, b);
      if (p && q && !radEq(p.t, q.t)) return { apex, first: p, second: q };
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
        const forward = this.share(through, apex, u);
        const inverse = this.share(u, apex, through);
        if (!forward && !inverse) continue;
        if (forward) {
          this.g.online(through, [apex, u]);
          this.g.thales(apex, [u, v], [through, point]);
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
    if (!offset) throw Error('parallel-ratio');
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
}

/** Unsupported admission and failed bounded proof remain distinct for fallback diagnostics. */
export function prepareTraceContinuation(
  kind: 'segment-plane-ratio' | 'segment-plane-length',
  input: SolveInput,
  trace: Extract<PlaneTrace, { ok: true }>,
  meeting: Pt,
) {
  const refused = (reason: string) => ({ status: 'outside-framework' as const, reason });
  const admitted = prepareSectionSource({ ...input, route: undefined }, 'section');
  if (admitted.status !== 'ready') return refused(admitted.reason);
  const { base, context } = admitted;
  const [from] = input.slots.from,
    [to] = input.slots.to;
  if (![from, to].every((p) => base.points[p.id] && vEq(resolvePoint(base, p.id)!, p.position))) return refused('measure-endpoints');
  let retained: RetainedTrace, point: string;
  try {
    retained = new RetainedTrace(base, trace);
    point = retained.id(meeting);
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
  if (kind === 'segment-plane-length' && !g.s.ensureLength(from.id, to.id)) return refused('measure-length');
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
  return solvePreparedPlaneDivision(prepared, `trace.measure.${stableKey(trace.route)}`);
}

export function solvePreparedPlaneDivision(
  prepared: Extract<ReturnType<typeof prepareTraceContinuation>, { status: 'ready' }>,
  planId: string,
  renderPolicy = TRACE_MEASURE_RENDER_POLICY,
): MethodSolveOutcome {
  const { snapshot: assembled, context, question, demands, names, target } = prepared;
  const goal = measureGoal(question);
  const found = compete<Rad>({
    plans: [
      {
        id: planId,
        snapshot: assembled,
        rules: focusRules(assembled, demands, TRACE_MEASURE_RULES, [...new Set(demands.map((d) => d.binding.kind))], { finiteOnly: true }),
        goal,
        goalPolicy: traceMeasureGoalPolicy(assembled, question, target),
      },
    ],
    teaching: { domain: 'trace-measure' },
    context,
    authority: SECTION_AUTHORITY,
    registry: TRACE_MEASURE_RULES,
    renderPolicy,
    readValue: (_plan, claim) => (goal(claim) ? claim.value : null),
    equalValues: radEq,
    finalize: (plan, proof, renderPlan) =>
      renderMeasureSolution(plan.snapshot, proof, TRACE_MEASURE_RULES, question, ordinaryRenderPlan(renderPlan), names),
  });
  const search = searchDiagnostics('trace-measure', found, context);
  if (found.status !== 'proved') return { ok: false, error: found.status, search };
  try {
    const rendered = found.finalized as ReturnType<typeof renderMeasureSolution>;
    return {
      ok: true,
      finish: 'semantic-proof',
      search,
      solution: { ...rendered.solution, steps: withDistinctTitles(rendered.solution.steps), argument: 'school' },
      diagnostics: { kind: 'semantic-proof', proof: found.proof, blocks: rendered.rendered.diagnostics },
    };
  } catch {
    return { ok: false, error: 'presentation', search: { ...search, outcome: 'render-error', reason: 'presentation' } };
  }
}
