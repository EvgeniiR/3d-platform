/**
 * A specialized retained planar trace proposes intersection and ratio bindings, rather than a general search language.
 * Only original ordered theorem checks and fresh ordinary replay certify its root ancestry; unused requests grant no evidence.
 */
import { factShape } from './claim/factShape';
import { applicationId, factKey, immutable, stableKey } from './claim/identity';
import { ruleAllowed } from './claim/policy';
import { replayOrdinaryAcyclicProgram, searchLimits } from './claim/replay';
import type {
  Application,
  Candidate,
  Claim,
  EvidenceRef,
  GoalProofPolicy,
  ProofContext,
  ProofSnapshot,
  RuleBinding,
  RuleRegistry,
  RuleView,
  SearchLimits,
  SearchStats,
  SourceAuthority,
} from './claim/types';
import type { RuleDemand } from './planning/demandTypes';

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
  const limits = searchLimits(input.limits),
    registry = new Map(input.rules.map((rule) => [rule.id, rule]));
  const applications: Application[] = [],
    store: Record<string, Application> = Object.create(null);
  const facts = new Map<string, { claim: Claim; ref: EvidenceRef }>();
  const shapedFacts = new Map<string, Map<string, Claim>>();
  const pending = new Map(input.demands.map((demand, index) => [index, demand]));
  let work = 0,
    visits = 0,
    checks = 0;
  const caps = new Set<keyof SearchLimits>();
  const spend = () => (work < limits.proposals ? (++work, true) : (caps.add('proposals'), false));
  const stats = (): SearchStats => ({
    proposals: work,
    combinations: checks,
    expansions: visits,
    goals: 0,
    applications: applications.length,
    facts: facts.size,
    discarded: 0,
    caps: [...caps],
    pruned: [],
  });
  if (registry.size !== input.rules.length || !input.authority.validate(input.snapshot))
    return { status: 'invalid' as const, reason: 'source-authority', stats: stats() };
  while (pending.size && !caps.size) {
    let progressed = false;
    for (const [index, demand] of pending) {
      if (!spend()) break;
      if (visits >= limits.expansions) {
        caps.add('expansions');
        break;
      }
      visits++;
      const rule = registry.get(demand.binding.kind);
      if (!rule || !ruleAllowed(rule, input.context)) return { status: 'invalid' as const, reason: 'unavailable-rule', stats: stats() };
      const shapes = new Set(demand.facts.map(factShape));
      const entries: { key: string; claim: Claim }[] = [];
      for (const shape of shapes) {
        if (!spend()) break;
        for (const [key, claim] of shapedFacts.get(shape) ?? []) {
          if (!spend()) break;
          entries.push({ key, claim });
        }
      }
      if (caps.size) break;
      const byKey = new Map(entries.map((entry) => [entry.key, entry]));
      const view: RuleView = {
        snapshot: input.snapshot,
        facts: entries,
        byKey,
        spend,
        requestedBindings: [demand.binding],
        requestedParallelBindings:
          demand.binding.kind === 'parallel.transitive' || demand.binding.kind === 'regular.parallel-chords' ? [demand.binding] : undefined,
        requestedLengthRatios:
          demand.binding.kind === 'measure.ratio-lengths' || demand.binding.kind === 'measure.ratio-scale'
            ? [{ numerator: demand.binding.numerator, denominator: demand.binding.denominator }]
            : undefined,
        requestedLines: demand.facts.flatMap((claim) =>
          claim.kind === 'on-line' ? [claim.line] : claim.kind === 'line-in-plane' ? [claim.line] : [],
        ),
      };
      const proposals = rule.boundDiscovery ? rule.boundDiscovery.propose(view, demand.binding) : rule.propose(view);
      for (const proposal of proposals) {
        if (!spend()) break;
        if (stableKey(proposal.binding) !== stableKey(demand.binding)) continue;
        const actual = proposal.premises.map((key) => facts.get(key));
        if (actual.some((entry) => !entry)) continue;
        if (checks >= limits.combinations) {
          caps.add('combinations');
          break;
        }
        checks++;
        const checked = rule.check(
          input.snapshot,
          proposal.binding,
          actual.map((entry) => entry!.claim),
        );
        if (!checked) continue;
        if (
          applications.length >= limits.applications ||
          facts.size + checked.outputs.filter((claim) => !facts.has(factKey(claim))).length > limits.facts
        ) {
          if (applications.length >= limits.applications) caps.add('applications');
          if (facts.size + checked.outputs.filter((claim) => !facts.has(factKey(claim))).length > limits.facts) caps.add('facts');
          break;
        }
        const payload = immutable({
          snapshot: input.snapshot.id,
          rule: rule.id,
          revision: rule.revision,
          binding: proposal.binding,
          premises: actual.map((entry) => entry!.ref),
          ...checked,
        });
        const application = immutable({ ...payload, id: applicationId(payload) });
        if (!store[application.id]) {
          store[application.id] = application;
          applications.push(application);
        }
        for (const [output, claim] of application.outputs.entries()) {
          if (!spend()) break;
          const key = factKey(claim);
          if (!facts.has(key)) {
            facts.set(key, { claim, ref: { app: application.id, output, fact: key } });
            const shape = factShape(claim),
              entries = shapedFacts.get(shape) ?? new Map<string, Claim>();
            entries.set(key, claim);
            shapedFacts.set(shape, entries);
          }
        }
        pending.delete(index);
        progressed = true;
        break;
      }
      if (caps.size) break;
    }
    if (!progressed) break;
  }
  if (caps.size) return { status: 'bounded' as const, reason: 'certificate-budget', stats: stats() };
  const rootApplication = applications.find((application) => stableKey(application.binding) === stableKey(input.target));
  const output = rootApplication?.outputs.findIndex(input.goal) ?? -1;
  if (!rootApplication || output < 0)
    return {
      status: 'invalid' as const,
      reason: pending.size ? 'missing-original-prerequisites' : 'target',
      pending: [...pending.values()].map((demand) => demand.binding),
      stats: stats(),
    };
  if (limits.goals === 0) {
    caps.add('goals');
    return { status: 'bounded' as const, reason: 'certificate-budget', stats: stats() };
  }
  const root: EvidenceRef = { app: rootApplication.id, output, fact: factKey(rootApplication.outputs[output]) };
  const reachable = new Set<string>();
  const visit = (id: string) => {
    if (reachable.has(id)) return;
    if (!spend()) return;
    reachable.add(id);
    store[id].premises.forEach((premise) => visit(premise.app));
  };
  visit(root.app);
  if (caps.size) return { status: 'bounded' as const, reason: 'certificate-budget', stats: stats() };
  const candidate: Candidate = immutable({
    root,
    applications: applications.filter((application) => reachable.has(application.id)).map((application) => application.id),
  });
  const checked = replayOrdinaryAcyclicProgram(input.snapshot, candidate, store, input.rules, limits, input.authority, {
    context: input.context,
    goalPolicy: input.goalPolicy,
  });
  if (!checked.ok) return { status: 'invalid' as const, reason: checked.error, stats: stats() };
  return {
    status: 'checked' as const,
    profile: 'retained-trace-measure-v1' as const,
    candidate,
    store: immutable(store),
    proof: checked.proof,
    stats: { ...stats(), goals: 1 },
  };
}
