/** Retained traces supply original bindings to the same agenda and replay used by ordinary school arguments. */
import { ordinaryFamilySession } from './claim/ordinaryFamilySession';
import type { OrdinaryDiscoveryProducer } from './claim/ordinaryFamilyTypes';
import { replay, searchLimits } from './claim/replay';
import { ruleAllowed } from './claim/policy';
import type {
  Claim,
  GoalProofPolicy,
  ProofContext,
  ProofSnapshot,
  RuleBinding,
  RuleRegistry,
  SearchLimits,
  SearchStats,
  SourceAuthority,
} from './claim/types';
import type { IncrementalSourceCursor } from './rules/incrementalGeometry';
import type { RuleDemand } from './planning/demandTypes';

const sourceDemands = new WeakMap<ProofSnapshot, readonly RuleDemand[]>();
function* acquireTraceBindings(view: Parameters<OrdinaryDiscoveryProducer['acquire']>[0]): IncrementalSourceCursor {
  const demands = sourceDemands.get(view.source);
  if (!demands) throw Error('Retained trace source bindings are missing');
  for (const demand of demands) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    yield { kind: 'binding', binding: demand.binding, prerequisites: demand.facts };
  }
}

export function lowerTraceMeasureCertificate(input: {
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly demands: readonly RuleDemand[];
  readonly target: RuleBinding;
  readonly goal: (claim: Claim) => boolean;
  readonly goalPolicy: GoalProofPolicy;
  readonly rules: RuleRegistry;
  readonly authority: SourceAuthority;
  readonly limits?: Partial<SearchLimits>;
}) {
  const limits = searchLimits(input.limits);
  const empty: SearchStats = {
    proposals: 0,
    combinations: 0,
    expansions: 0,
    goals: 0,
    applications: 0,
    facts: 0,
    discarded: 0,
    caps: [],
    pruned: [],
  };
  if (!input.authority.validate(input.snapshot) || new Set(input.rules.map((rule) => rule.id)).size !== input.rules.length)
    return { status: 'invalid' as const, reason: 'source-authority', stats: empty };
  if (input.demands.some((demand) => !input.rules.some((rule) => rule.id === demand.binding.kind && ruleAllowed(rule, input.context))))
    return { status: 'invalid' as const, reason: 'unavailable-rule', stats: empty };
  if (input.target.kind !== 'measure.trace-meeting') return { status: 'invalid' as const, reason: 'target', stats: empty };
  const zero = (['applications', 'proposals', 'expansions', 'combinations', 'goals'] as const).find((capacity) => limits[capacity] === 0);
  if (zero) return { status: 'bounded' as const, reason: 'search-budget', stats: { ...empty, caps: [zero] } };
  sourceDemands.set(input.snapshot, input.demands);
  const session = ordinaryFamilySession({
    task: {
      owner: 'trace-measure',
      source: input.snapshot,
      context: input.context,
      question: input.target,
      rootRules: [input.target.kind],
    },
    acceptsRoot: input.goal,
    rules: input.rules,
    authority: input.authority,
    limits,
    discoveryProducers: [{ id: 'source.retained-trace-original-bindings', acquire: acquireTraceBindings }],
  });
  const stats = (): SearchStats => {
    const diagnostics = session.diagnostics();
    const extractionCaps: (keyof SearchLimits)[] = diagnostics.extraction.stats.caps.includes('work') ? ['expansions'] : [];
    return {
      ...empty,
      proposals: diagnostics.work,
      applications: session.workspace.edges.length,
      facts: session.workspace.facts.length,
      goals: session.supports.length,
      caps: [
        ...new Set([
          ...diagnostics.agenda.caps.map((capacity): keyof SearchLimits =>
            capacity === 'work'
              ? 'proposals'
              : capacity === 'rows'
                ? 'combinations'
                : capacity === 'constructionDepth'
                  ? 'depth'
                  : capacity,
          ),
          ...extractionCaps,
        ]),
      ],
    };
  };
  let inspected = 0;
  for (;;) {
    session.advance(16);
    while (inspected < session.supports.length) {
      const materialized = session.workspace.materialize(session.supports[inspected++]);
      const checked = replay(session.workspace.snapshot, materialized.candidate, materialized.store, input.rules, limits, input.authority, {
        context: input.context,
        goalPolicy: input.goalPolicy,
      });
      if (checked.ok && input.goal(materialized.store[checked.proof.root.app].outputs[checked.proof.root.output]))
        return {
          status: 'checked' as const,
          profile: 'ordinary-trace-measure-v1' as const,
          ...materialized,
          proof: checked.proof,
          stats: stats(),
        };
    }
    const diagnostics = session.diagnostics();
    if (diagnostics.extraction.status === 'resource' || (diagnostics.state !== 'running' && diagnostics.extraction.status !== 'running'))
      break;
  }
  return session.diagnostics().state === 'bounded' || session.diagnostics().extraction.status === 'resource'
    ? { status: 'bounded' as const, reason: 'search-budget', stats: stats(), ordinary: session.diagnostics() }
    : { status: 'invalid' as const, reason: 'missing-original-prerequisites', stats: stats(), ordinary: session.diagnostics() };
}
