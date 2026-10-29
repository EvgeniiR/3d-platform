/** Finite family moves keep their endpoint script; their open hypotheses use the common metric graph. */
import { stableKey } from '../claim/identity';
import { ruleAllowed } from '../claim/policy';
import { factShape } from '../claim/factShape';
import type {
  ProofContext,
  ProofSnapshot,
  RuleRegistry,
  RuleId,
  RuleView,
  RuleBinding,
  RuleProposal,
  SearchExecution,
} from '../claim/types';
import type { RuleDemand } from './demandTypes';
import { goalGraphRules } from './goalGraphRules';
import { focusRules, registerFocusedContinuation } from './focus';
import { bindingOutputs } from './theoremInference';
import { compileMetricGoalGraph } from './metricGoalGraph';
import type { GoalGraphLimits } from './goalGraph';
import { METRIC_SOURCE_DOMAIN_LIMITS } from './structure/metricSourceCapabilities';

export function compileMetricContinuation(
  snapshot: ProofSnapshot,
  context: ProofContext,
  demands: readonly RuleDemand[],
  registry: RuleRegistry,
  ruleIds: readonly RuleId[],
  options: { readonly roots?: readonly import('../claim/types').ClaimPattern[]; readonly limits?: Partial<GoalGraphLimits> } = {},
): ReturnType<typeof compileMetricGoalGraph> & {
  readonly planning: NonNullable<SearchExecution['planning']>;
  readonly rules: RuleRegistry;
} {
  const registered = new Set(registry.map(({ id }) => id));
  for (const id of [...ruleIds, ...demands.map(({ binding }) => binding.kind)])
    if (!registered.has(id)) throw Error(`Proof plan requests an unregistered rule: ${id}`);
  const used = new Set(demands.flatMap(({ facts }) => facts.map(factShape)));
  const outputs = demands.map(({ binding }) => bindingOutputs(binding, registry) ?? []);
  const producers = new Map<string, RuleDemand[]>();
  demands.forEach((demand, at) =>
    outputs[at].forEach((output) => {
      const key = factShape(output),
        rows = producers.get(key) ?? [];
      rows.push(demand);
      producers.set(key, rows);
    }),
  );
  const pending = options.roots
    ? [...options.roots]
    : demands.flatMap(({ facts }, at) => (outputs[at].length ? outputs[at].filter((output) => !used.has(factShape(output))) : facts));
  const byId = new Map(registry.map((rule) => [rule.id, rule]));
  const roots = new Map<string, import('../claim/types').ClaimPattern>();
  for (let at = 0; at < pending.length; at++) {
    const goal = pending[at],
      key = factShape(goal);
    if (roots.has(key)) continue;
    roots.set(key, goal);
    // A common inverse production opens its own hypotheses. A finite move whose output
    // has no inverse metadata exposes its original ordered requests until that boundary.
    for (const producer of producers.get(key) ?? []) {
      const rule = byId.get(producer.binding.kind)!;
      if (ruleAllowed(rule, context) && (!rule.backward || (rule.backwardKinds && !rule.backwardKinds.includes(goal.kind))))
        pending.push(...producer.facts);
    }
  }
  const compiled = compileMetricGoalGraph(
    snapshot,
    context,
    {
      roots: [...roots.values()],
      publisher: { id: 'ordinary-metric-continuation', goalPolicy: 'family-owned', presentation: 'family-owned', requiredChapters: [] },
      domain: { id: 'admitted-metric-continuation-v1', expansionDepth: 4 },
    },
    registry,
    [],
    options.limits,
  );
  const finite = focusRules(snapshot, demands, registry, ruleIds, { finiteOnly: true, gated: true });
  const open = goalGraphRules({ ...compiled, registry }, { gated: true, boundRequests: true });
  // Legacy requests can contain extra selection hints; only their original proposers choose
  // theorem premises. Open graph arms already carry exact ordered roles. Both use one agenda.
  return {
    ...compiled,
    planning: {
      manifest: 'object-obligations-v1',
      scopeExamined: (compiled.definitionGeneration?.examined ?? 0) + (compiled.sourceDomainGeneration?.examined ?? 0),
      goals: compiled.graph.nodes.length,
      alternatives: compiled.graph.alternatives.length,
      examined: compiled.graph.stats.examined,
      capHit:
        compiled.graph.caps.length > 0 ||
        [
          compiled.definitionGeneration,
          compiled.sourceDomainGeneration,
          compiled.prerequisiteGeneration,
          compiled.sourceCatalogueGeneration,
        ].some((stage) => stage?.capHit),
      capReasons: [
        ...compiled.graph.caps.map((cap) => `goal-graph.${cap}`),
        ...[
          compiled.definitionGeneration,
          compiled.sourceDomainGeneration,
          compiled.prerequisiteGeneration,
          compiled.sourceCatalogueGeneration,
        ].flatMap((stage) => (stage?.capHit ? [stage.id] : [])),
      ],
      missingCapabilities: compiled.prerequisitesAvailable ? [] : ['metric-source-prerequisites'],
      depthBoundaryCount: compiled.graph.depthBoundary.length,
      limits: {
        work: compiled.graph.limits.work,
        goals: compiled.graph.limits.goals,
        depth: compiled.graph.domain.expansionDepth,
        scope: METRIC_SOURCE_DOMAIN_LIMITS.work,
      },
      unresolved: compiled.graph.nodes
        .filter(({ id }) => compiled.graph.unresolved.includes(id))
        .slice(0, 8)
        .map(({ goal }) => goal),
      unresolvedCount: compiled.graph.unresolved.length,
    } satisfies NonNullable<SearchExecution['planning']>,
    rules: registerFocusedContinuation(
      registry.map((rule, at) => {
        const original = finite[at],
          additional = open[at];
        const declared = original.discovery!;
        const descriptor = additional.discovery!;
        if (descriptor.kind !== 'finite-demands') throw Error('Metric continuation requires finite graph jobs');
        const inverse = descriptor;
        const individual = new Map<string, RuleRegistry[number]>();
        if (declared.kind === 'fact-shapes') {
          const grouped = new Map<string, RuleDemand[]>();
          for (const demand of demands.filter(({ binding }) => binding.kind === rule.id)) {
            const key = stableKey(demand.binding),
              rows = grouped.get(key) ?? [];
            rows.push(demand);
            grouped.set(key, rows);
          }
          for (const [key, rows] of grouped)
            individual.set(key, focusRules(snapshot, rows, [rule], [rule.id], { finiteOnly: true, gated: true })[0]);
        }
        const originalJobs =
          declared.kind === 'finite-demands'
            ? declared.demands
            : [...individual.values()].flatMap((focused) => {
                const descriptor = focused.discovery!;
                if (descriptor.kind === 'finite-demands') return [...descriptor.demands];
                return demands
                  .filter(({ binding }) => binding.kind === rule.id && individual.get(stableKey(binding)) === focused)
                  .slice(0, 1)
                  .map(({ binding }) => ({ binding, shapes: descriptor.shapes }));
              });
        const jobs = [...new Map([...originalJobs, ...inverse.demands].map((job) => [stableKey([job.binding, job.shapes]), job])).values()];
        const originalBindings = new Set(originalJobs.map(({ binding }) => stableKey(binding)));
        const inverseBindings = new Set(inverse.demands.map(({ binding }) => stableKey(binding)));
        const originalKeys = new Set(originalJobs.map((job) => stableKey([job.binding, job.shapes])));
        const inverseKeys = new Set(inverse.demands.map((job) => stableKey([job.binding, job.shapes])));
        function* propose(view: RuleView, binding: RuleBinding, shapes?: readonly string[]): Iterable<RuleProposal> {
          const seen = new Set<string>(),
            key = stableKey(binding);
          const jobKey = shapes && stableKey([binding, shapes]);
          const declaredJob = originalBindings.has(key) && (!jobKey || originalKeys.has(jobKey));
          const inverseJob = inverseBindings.has(key) && (!jobKey || inverseKeys.has(jobKey));
          const lanes: Iterable<RuleProposal>[] = [];
          if (inverseJob) lanes.push(inverse.propose(view, binding, shapes));
          if (declaredJob)
            lanes.push(declared.kind === 'finite-demands' ? declared.propose(view, binding, shapes) : individual.get(key)!.propose(view));
          for (const proposals of lanes)
            for (const proposal of proposals) {
              if (stableKey(proposal.binding) !== key) continue;
              const identity = stableKey(proposal);
              if (!seen.has(identity)) {
                seen.add(identity);
                yield proposal;
              }
            }
        }
        return {
          ...rule,
          deferredDiscovery: undefined,
          discovery: { kind: 'finite-demands' as const, demands: jobs, gated: true, propose },
          *propose(view: RuleView) {
            for (const job of jobs) {
              if (!view.spend('queue')) return;
              yield* propose(view, job.binding);
            }
          },
        };
      }),
      (recipient) => compileMetricContinuation(recipient, context, demands, registry, ruleIds, options).rules,
    ),
  };
}
