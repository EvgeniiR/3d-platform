/** Open technique schemes compose with the shared source/metric grammar and the original theorem registry. */
import { factShape } from '../../claim/factShape';
import { canonicalLine, freezeSnapshot, stableKey } from '../../claim/identity';
import { admitConstructionWorld } from '../constructionRequests';
import { holds } from '../../claim/truth';
import { ruleAllowed } from '../../claim/policy';
import { RAD_ONE, radEq, radSub } from '../../../math/rad';
import type { BackwardObligation, ClaimPattern, ProofContext, ProofSnapshot, RuleRegistry } from '../../claim/types';
import { readsByTangent } from '../../rules/angleMetric';
import { compileMetricGoalGraph, createMetricGoalGraphJob, type MetricGoalProgram } from '../metricGoalGraph';
import { declareMetricSourcePlanes } from '../structure/metricSourceCapabilities';
import { figureStructure } from '../structure/figureStructure';
import type { TechniqueProposal } from './types';
import type { GoalGraphPublisher } from '../goalGraph';
import { parseExact } from '../../../math/parse';
import { planeId } from '../../claim/identity';
const HALF = parseExact('1/2');

const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([a, b]) });
const row = (binding: BackwardObligation['binding'], premises: readonly ClaimPattern[]): BackwardObligation => ({
  binding,
  premises,
  conditions: [],
});
const RULES = [
  'angle.lines',
  'angle.lines-directions',
  'angle.right-tangent',
  'angle.right-ratio',
  'angle.cosine',
  'angle.equilateral',
  'parallel.on-line',
  'section.thales-converse',
  'section.native-face',
  'section.noncollinear',
  'section.noncollinear-area',
  'regular.parallel-chords',
  'projection.foot-plane',
  'projection.foot-line',
  'incidence.point-on-contained-line',
  'perpendicular.plane-direction',
  'parallel.perpendicular-transfer',
] as const;

export interface TechniqueCompilationPolicy {
  /** A native publication/reconstruction owner retains its exact admitted carrier inventory. */
  readonly sourcePlanes?: 'existing';
  readonly publisher: GoalGraphPublisher;
  readonly constructors: { readonly auxiliaries: number; readonly depth: number; readonly enumeration: number };
  readonly expansionDepth: number;
}
/** A rejected construction world is a bounded candidate refusal, not a source-authority error. */
export class TechniqueConstructionRefusal extends Error {
  constructor(readonly refusal: Extract<ReturnType<typeof admitConstructionWorld>, { ok: false }>) {
    super('Technique construction domain is not admitted');
    this.name = 'TechniqueConstructionRefusal';
  }
}
export function compileTechniqueProposal(
  snapshot: ProofSnapshot,
  context: ProofContext,
  proposal: TechniqueProposal,
  registry: RuleRegistry,
  source: ProofSnapshot,
  policy: TechniqueCompilationPolicy,
) {
  const prepared = prepareTechniqueProposal(snapshot, context, proposal, registry, source, policy);
  const compiled = compileMetricGoalGraph(prepared.snapshot, context, prepared.program, registry);
  return {
    snapshot: prepared.snapshot,
    goalGraph: compiled.graph,
    generation: [
      ...(prepared.constructionGeneration ? [prepared.constructionGeneration] : []),
      compiled.definitionGeneration,
      ...(compiled.prerequisiteGeneration ? [compiled.prerequisiteGeneration] : []),
      ...(compiled.sourceDomainGeneration ? [compiled.sourceDomainGeneration] : []),
      ...(compiled.sourceCatalogueGeneration ? [compiled.sourceCatalogueGeneration] : []),
      {
        id: 'technique-goal-graph',
        examined: compiled.graph.stats.examined,
        generated: compiled.graph.alternatives.length,
        capHit: compiled.graph.enumeration === 'bounded',
        limits: { ...compiled.graph.limits },
      },
    ],
  };
}
export function createTechniqueProposalJob(
  snapshot: ProofSnapshot,
  context: ProofContext,
  proposal: TechniqueProposal,
  registry: RuleRegistry,
  source: ProofSnapshot,
  policy: TechniqueCompilationPolicy,
) {
  const prepared = prepareTechniqueProposal(snapshot, context, proposal, registry, source, policy);
  return {
    snapshot: prepared.snapshot,
    constructionGeneration: prepared.constructionGeneration,
    ...createMetricGoalGraphJob(prepared.snapshot, context, prepared.program, registry),
  };
}
function prepareTechniqueProposal(
  snapshot: ProofSnapshot,
  context: ProofContext,
  proposal: TechniqueProposal,
  registry: RuleRegistry,
  source: ProofSnapshot,
  policy: TechniqueCompilationPolicy,
) {
  if (
    stableKey(source.admission) !== stableKey(snapshot.admission) ||
    Object.entries(source.points).some(([id, record]) => stableKey(snapshot.points[id]) !== stableKey(record))
  )
    throw Error('Technique source context mismatch');
  let constructionGeneration: import('../generationAccounting').GenerationStage | undefined;
  if (Object.keys(proposal.auxiliaries).length) {
    const auxiliaries = Object.fromEntries(Object.entries(snapshot.points).filter(([, point]) => point.origin === 'auxiliary'));
    const given = {
      ...snapshot,
      points: Object.fromEntries(Object.entries(snapshot.points).filter(([, point]) => point.origin === 'given')),
    };
    const admitted = admitConstructionWorld(given, auxiliaries, policy.constructors);
    if (!admitted.ok) throw new TechniqueConstructionRefusal(admitted);
    const frame = source.constructors ? admitConstructionWorld(given, auxiliaries, source.constructors.limits) : admitted;
    if (!frame.ok) throw new TechniqueConstructionRefusal(frame);
    constructionGeneration = {
      id: 'technique-constructor-admission',
      examined: admitted.examined + (source.constructors ? frame.examined : 0),
      generated: Object.keys(auxiliaries).length,
      capHit: false,
      limits: policy.constructors,
    };
    // The materialized original source retains family planes and its authenticated
    // source declarations; only the complete checked constructor catalogue enters.
    const { id: _id, ...data } = snapshot;
    snapshot = freezeSnapshot({ ...data, constructors: frame.snapshot.constructors });
  }
  if (policy.sourcePlanes !== 'existing') snapshot = declareMetricSourcePlanes(snapshot);
  const available = new Set(registry.filter((rule) => ruleAllowed(rule, context)).map((rule) => rule.id));
  const structure = figureStructure(snapshot.figure!);
  const declarations = Object.entries(snapshot.points).flatMap(([point, { definition }]) =>
    definition.kind === 'midpoint' || definition.kind === 'division'
      ? [{ kind: 'division' as const, point, a: definition.a, b: definition.b, t: definition.kind === 'division' ? definition.t : HALF }]
      : [],
  );
  const requestedFrame = [
    ...new Set([
      ...(proposal.metricFrame ?? []),
      ...proposal.rows.flatMap(({ obligation: { binding } }) => (binding.kind === 'angle.lines' ? [binding.at, binding.a, binding.b] : [])),
    ]),
  ];
  const program: MetricGoalProgram = {
    formulaTargets: proposal.formulaTargets,
    declaredTargets: proposal.declaredTargets,
    roots: [proposal.root],
    ...(proposal.rows.some(({ target }) => factShape(target) === factShape(proposal.root)) ? { declaredRoots: true as const } : {}),
    lengthIntermediates: [
      ...new Set([
        ...requestedFrame,
        ...(proposal.exactMetricFrame
          ? []
          : structure.laterals.filter((line) => line.some((point) => requestedFrame.includes(point))).flat()),
      ]),
    ],
    publisher: policy.publisher,
    domain: { id: 'open-technique-scheme-v1', expansionDepth: policy.expansionDepth },
    ruleIds: [...RULES, ...proposal.rows.map(({ obligation }) => obligation.binding.kind)],
    *expand(view) {
      const emit = function* (obligation: BackwardObligation) {
        if (available.has(obligation.binding.kind) && view.spend()) yield obligation;
      };
      for (const entry of proposal.rows) {
        if (!view.spend()) return;
        if (factShape(entry.target) === factShape(view.goal)) yield* emit(entry.obligation);
      }
      if (proposal.declaredTargets?.some((target) => factShape(target) === factShape(view.goal))) return;
      const g = view.goal;
      if (g.kind === 'orthogonal-directions')
        for (const [target, normal] of [
          [g.first, g.second],
          [g.second, g.first],
        ] as const)
          for (const division of declarations) {
            if (!view.spend()) return;
            if (!target.includes(division.point)) continue;
            const reference = canonicalLine([division.a, division.b]);
            if (stableKey(reference) === stableKey(canonicalLine(target))) continue;
            if (!target.every((point) => holds(snapshot, { kind: 'on-line', point, line: reference }))) continue;
            yield* emit(
              row({ kind: 'parallel.perpendicular-transfer', first: reference, second: target, normal }, [
                { kind: 'parallel-directions', first: reference, second: target },
                { kind: 'orthogonal-directions', first: reference, second: normal },
              ]),
            );
          }
      if (g.kind === 'in-plane') {
        const definition = snapshot.points[g.point]?.definition;
        if (definition?.kind === 'foot-line')
          yield* emit(
            row({ kind: 'incidence.point-on-contained-line', point: g.point, line: definition.line, plane: g.plane }, [
              { kind: 'on-line', point: g.point, line: definition.line },
              { kind: 'line-in-plane', line: definition.line, plane: g.plane },
            ]),
          );
      }
      if (g.kind === 'foot-plane')
        yield* emit(
          row({ kind: 'projection.foot-plane', point: g.point, plane: g.plane, foot: g.foot }, [
            { kind: 'in-plane', point: g.foot, plane: g.plane },
            { kind: 'line-perp-plane', line: canonicalLine([g.point, g.foot]), plane: g.plane },
          ]),
        );
      if (g.kind === 'foot-line')
        yield* emit(
          row({ kind: 'projection.foot-line', point: g.point, line: g.line, foot: g.foot }, [
            { kind: 'on-line', point: g.foot, line: g.line },
            { kind: 'orthogonal-directions', first: canonicalLine([g.point, g.foot]), second: canonicalLine(g.line) },
          ]),
        );
      if (
        g.kind === 'angle' &&
        g.target.kind === 'rays' &&
        !proposal.formulaTargets?.some((target) => factShape(target) === factShape(g))
      ) {
        const { at, first: a, second: b } = g.target;
        for (const right of [at, a, b]) {
          if (!view.spend()) return;
          const [u, v] = [at, a, b].filter((point) => point !== right).sort();
          const perpendicular = {
            kind: 'orthogonal-directions' as const,
            first: canonicalLine([right, u]),
            second: canonicalLine([right, v]),
          };
          if (!holds(snapshot, perpendicular)) continue;
          if (readsByTangent(snapshot, at, a, b, right))
            yield* emit(row({ kind: 'angle.right-tangent', at, a, b, right }, [perpendicular, length(right, u), length(right, v)]));
          const sides = [length(right, u), length(right, v), length(u, v)];
          for (const [first, second] of [
            [0, 1],
            [0, 2],
            [1, 2],
          ]) {
            if (first === 0 && second === 1 && readsByTangent(snapshot, at, a, b, right)) continue;
            yield* emit(row({ kind: 'angle.right-ratio', at, a, b, right }, [perpendicular, sides[first], sides[second]]));
          }
        }
        for (const kind of ['angle.equilateral', 'angle.cosine'] as const)
          yield* emit(row({ kind, at, a, b }, [length(at, a), length(at, b), length(a, b)]));
      }
      if (g.kind === 'parallel-directions') {
        for (const [first, second] of [
          [g.first, g.second],
          [g.second, g.first],
        ] as const) {
          yield* emit(
            row(
              { kind: 'parallel.on-line', first, second },
              first.map((point) => ({ kind: 'on-line' as const, point, line: second })),
            ),
          );
          for (const ring of structure.rings) {
            if (!view.spend()) return;
            if (ring.regular && [...first, ...second].every((point) => ring.cycle.includes(point)))
              yield* emit(
                row({ kind: 'regular.parallel-chords', cycle: ring.cycle, first, second }, [
                  { kind: 'regular-polygon', cycle: ring.cycle },
                ]),
              );
          }
          for (const p of declarations)
            for (const q of declarations) {
              if (!view.spend()) return;
              if (!second.includes(p.point) || !second.includes(q.point) || p.point === q.point) continue;
              for (const apex of [p.a, p.b]) {
                if (!view.spend()) return;
                if (![q.a, q.b].includes(apex)) continue;
                const a = p.a === apex ? p.b : p.a,
                  b = q.a === apex ? q.b : q.a;
                if (stableKey(canonicalLine([a, b])) !== stableKey(canonicalLine(first))) continue;
                const shareP = p.a === apex ? p.t : radSub(RAD_ONE, p.t),
                  shareQ = q.a === apex ? q.t : radSub(RAD_ONE, q.t);
                if (radEq(shareP, shareQ))
                  yield* emit(
                    row({ kind: 'section.thales-converse', apex, first: [a, b], second: [p.point, q.point] }, [
                      { kind: 'noncollinear', triangle: [apex, a, b] },
                      p,
                      q,
                    ]),
                  );
              }
            }
        }
      }
      if (g.kind === 'noncollinear') {
        for (const cycle of structure.faces) {
          if (!view.spend()) return;
          if (g.triangle.every((point) => cycle.includes(point)))
            yield* emit(row({ kind: 'section.noncollinear', triangle: g.triangle, cycle }, [{ kind: 'convex-polygon', cycle }]));
        }
        yield* emit(row({ kind: 'section.noncollinear-area', triangle: g.triangle }, [{ kind: 'triangle-area-sq', triangle: g.triangle }]));
      }
      if (g.kind === 'convex-polygon') {
        for (const cycle of structure.faces) {
          if (!view.spend()) return;
          if (factShape({ kind: 'convex-polygon', cycle }) !== factShape(g)) continue;
          const triple = [cycle[0], cycle[1], cycle[2]] as const;
          yield* emit(row({ kind: 'section.native-face', cycle, plane: planeId(triple) }, []));
        }
      }
    },
  };
  return { snapshot, program, constructionGeneration };
}
