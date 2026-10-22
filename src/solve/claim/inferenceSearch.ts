/** Compact discovery with concrete certificate extraction deferred to complete goals. */
import { observePhase, observeProofEvent } from '../observation';
import { createProofAgenda } from './agenda';
import { createFactIndex } from './factIndex';
import type { CheckedInferenceViewRecorder } from './inferenceViewObservation';
import { compare, factKey, immutable, stableKey } from './identity';
import { extractInference, extractionStats, type InferenceSupportRef } from './inferenceExtraction';
import { ruleAllowed } from './policy';
import { compareProofRank, objectiveRejection, rankCompleteProof } from './ranking';
import { buildSchoolRenderPlan } from './render';
import { createReplaySession, replay, searchLimits } from './replay';
import { proofSemanticSignature } from './proofQuality';
import { createRuleCheckMemo } from './ruleCheckMemo';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import type {
  Application,
  Candidate,
  ReplayedProof,
  CompletedGoal,
  EvidenceRef,
  RuleId,
  RuleProposal,
  SearchLimits,
  SearchRequest,
  SearchResult,
} from './types';

export function* runInferenceSearch(
  request: SearchRequest<SchoolContinuationPolicy | undefined>,
  observation?: CheckedInferenceViewRecorder,
): Generator<void, SearchResult<SchoolRenderPlan>> {
  const workspace = request.workspace!;
  const { snapshot, context, registry } = workspace;
  if (!workspace.matches(request.snapshot, request.context, registry, request.authority)) throw Error('Incompatible inference workspace');
  const rules = [...request.rules].sort((a, b) => compare(a.id, b.id));
  for (const rule of rules) {
    const original = registry.find((item) => item.id === rule.id);
    if (
      !original ||
      rule.check !== original.check ||
      stableKey([rule.cost, rule.revision, rule.print, rule.family, rule.chapter]) !==
        stableKey([original.cost, original.revision, original.print, original.family, original.chapter])
    )
      throw Error('Incompatible inference registry');
  }
  const limits = searchLimits(request.limits, snapshot);
  if ((snapshot.section || context.method === 'volume') && !request.goalPolicy) throw Error('Proof requires a goal policy');
  const inheritedTemplates = workspace.edges.length;
  const memo = request.ruleCheckMemo ?? createRuleCheckMemo(registry, context),
    memoStart = memo.statistics();
  const verifyWitness = createReplaySession(snapshot, registry, limits, request.authority, context, false, false);
  const verifyGoal = createReplaySession(snapshot, registry, limits, request.authority, context, true);
  const store: Record<string, Application> = Object.create(null);
  let concreteApplications = 0;
  const counters = { proposals: 0, combinations: 0, expansions: 0, goals: 0, applications: 0, facts: 0, discarded: 0 };
  const caps = new Set<keyof SearchLimits>(),
    pruned = new Set<'incompatible-producers'>();
  let discoveryStopped = !workspace.authorized,
    attemptedHits = 0,
    witnessValidations = 0,
    materializations = 0,
    extractionCharges = 0;
  const attempted = new Set<string>(),
    available = new Set<number>(),
    pending = new Set<number>();
  const pendingRevisions = new Map<number, string>();
  const failedWitnesses = new Map<number, string>();
  // Extraction order is a base-objective estimate. A declared complete objective must see every
  // complete candidate the original goal budget admits before any retention limit applies.
  const extractionGoalLimit = request.completeObjective ? limits.goals : Math.min(limits.goals, limits.alternatives * 4);
  const firstAdmissions = new Map<
    RuleId,
    { rule: RuleId; sequence: number; outputs: string[]; omittedOutputs: number; truncatedOutputs: number }
  >();
  const chargedGoals: { root: EvidenceRef; accepted: boolean }[] = [];
  const renderRejected: { root: EvidenceRef; rule: string; error: string }[] = [];
  let renderRejectedCount = 0,
    omittedGoals = 0;
  const extraction = extractionStats();
  const capacity = (key: keyof SearchLimits) => {
    caps.add(key);
    discoveryStopped = true;
  };
  // Keep part of the existing combination envelope for certificate extraction after discovery stops.
  const discoveryCombinationLimit = Math.floor((limits.combinations * 3) / 4);
  const spend = (key: 'proposals' | 'combinations' | 'expansions' | 'goals', discovery = true): boolean => {
    const limit = key === 'combinations' && discovery ? discoveryCombinationLimit : limits[key];
    if (counters[key] >= limit) {
      caps.add(key);
      if (discovery) discoveryStopped = true;
      return false;
    }
    counters[key]++;
    if (key === 'combinations' && !discovery) extractionCharges++;
    return true;
  };
  const capFromReplay = (error: string) => {
    if (error.includes('depth budget')) caps.add('depth');
    if (error.includes('Goal corner budget')) caps.add('goalCorners');
    if (error.includes('Auxiliary point budget')) caps.add('auxiliaries');
    if (error.includes('operation budget')) caps.add('replayOperations');
    if (error === 'Conflicting construction ownership' || error === 'Conclusion depends on itself') pruned.add('incompatible-producers');
  };
  const materialize = (support: InferenceSupportRef) => {
    materializations++;
    try {
      return observePhase('candidate-store', () => {
        const concrete = workspace.materialize(support, memo);
        const canonical: Record<string, Application> = Object.create(null);
        for (const app of Object.values(concrete.store)) {
          if (store[app.id] && stableKey(store[app.id]) !== stableKey(app)) throw Error('Application identity collision');
          canonical[app.id] = store[app.id] ?? app;
        }
        return { ...concrete, store: immutable(canonical) };
      });
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'Incompatible concrete inference') throw error;
      counters.discarded++;
      pruned.add('incompatible-producers');
      return undefined;
    }
  };
  const keep = (archive: Readonly<Record<string, Application>>): boolean => {
    const fresh = Object.values(archive).filter((app) => !store[app.id]);
    if (concreteApplications + fresh.length > limits.applications) {
      caps.add('applications');
      return false;
    }
    for (const app of fresh) store[app.id] = app;
    concreteApplications += fresh.length;
    return true;
  };
  const index = createFactIndex();
  const agenda = createProofAgenda<InferenceSupportRef>({
    rules: rules.filter((rule) => ruleAllowed(rule, context)),
    publish: (claims, charge) =>
      index.append(
        claims.map((claim) => ({ key: factKey(claim), claim })),
        charge,
      ),
    view: (charge, shapes) => {
      const entries = index.capture(shapes, charge);
      return (
        entries && {
          snapshot,
          facts: entries,
          byKey: index.keyed(entries),
          byShape: index.shaped(entries),
          factRevision: shapes === undefined ? index.revision : undefined,
          spend: charge,
        }
      );
    },
    frontier: (key) => {
      const id = workspace.fact(key),
        ref = id === undefined || !available.has(id) ? undefined : workspace.witness(id);
      return { revision: ref ? 1 : 0, alternatives: ref ? [ref] : [] };
    },
    identity: (ref) => stableKey([ref.node.inference, ref.output]),
    spend,
    stopped: () => discoveryStopped,
    valid: (proposal, rule, binding) => {
      if (
        proposal.binding.kind === rule.id &&
        proposal.premises.length <= limits.facts &&
        (!binding || stableKey(binding) === stableKey(proposal.binding))
      )
        return true;
      counters.discarded++;
      return false;
    },
    admit,
  });
  // A reused immutable fact still pays for admission to this plan's discovery index.
  const seeded = [];
  if (workspace.facts.length > limits.facts) capacity('facts');
  if (workspace.edges.length > limits.applications) capacity('applications');
  for (let id = 0; !discoveryStopped && id < workspace.facts.length; id++) {
    if (workspace.witness(id)) {
      available.add(id);
      seeded.push(workspace.facts[id]);
    }
  }
  counters.facts = available.size;
  if (seeded.length) agenda.notify(seeded, seeded.map(factKey));
  while (!observePhase('agenda-scheduling', () => agenda.run(1))) yield;
  observation?.discovered(workspace, request, limits, {
    stopped: discoveryStopped,
    caps,
    counters,
    available,
    pending,
    failures: failedWitnesses,
    inheritedTemplates,
    agenda: () => agenda.diagnostics(),
  });
  yield;
  const roots = [...available].filter((id) => request.goal(workspace.facts[id]));
  const iterator = extractInference(workspace, roots, {
    queueLimit: request.completeObjective ? limits.applications : Math.min(limits.applications, limits.alternatives * 32),
    depth: limits.depth,
    spend: () => spend('combinations', false),
    stats: extraction,
  });
  const completed = new Map<string, CompletedGoal<SchoolRenderPlan>>();
  const pool = new Map<string, { candidate: Candidate; proof: ReplayedProof; signature: string }>();
  let best: CompletedGoal<SchoolRenderPlan> | undefined;
  const seen = new Set<string>();
  function* goalSupports(): Generator<InferenceSupportRef | undefined> {
    for (const fact of roots) {
      if (!spend('combinations', false)) return;
      yield workspace.witness(fact);
    }
    for (;;) {
      const next = observePhase('proof-extraction', () => iterator.next());
      if (next.done) return;
      yield next.value;
    }
  }
  for (const support of goalSupports()) {
    if (!support) {
      yield;
      continue;
    }
    const concrete = materialize(support);
    if (!concrete) {
      yield;
      continue;
    }
    const identity = stableKey(concrete.candidate);
    if (seen.has(identity)) {
      attemptedHits++;
      yield;
      continue;
    }
    if (counters.goals >= extractionGoalLimit && extractionGoalLimit < limits.goals) {
      caps.add('alternatives');
      omittedGoals++;
      break;
    }
    if (!spend('goals', false)) {
      omittedGoals++;
      break;
    }
    seen.add(identity);
    const checked = observePhase('candidate-verification', () => verifyGoal(concrete.candidate, concrete.store));
    if (!checked.ok) {
      capFromReplay(checked.error);
      counters.discarded++;
      yield;
      continue;
    }
    const accepted = !request.goalPolicy || request.goalPolicy.accept(snapshot, checked.proof);
    chargedGoals.push({ root: concrete.candidate.root, accepted });
    if (!accepted) {
      counters.discarded++;
      yield;
      continue;
    }
    if (!keep(concrete.store)) {
      counters.discarded++;
      yield;
      continue;
    }
    observeProofEvent('first-checked-goal');
    const signature = proofSemanticSignature(checked.proof);
    if (!pool.has(signature)) pool.set(signature, { candidate: concrete.candidate, proof: checked.proof, signature });
    yield;
  }
  // The declared complete objective ranks every verified goal before any retention limit applies;
  // an ineligible candidate is rejected here, exactly as the legacy engine rejects it.
  const scored = [...pool.values()].map((goal) => ({ ...goal, complete: rankCompleteProof(request, snapshot, goal.proof, registry) }));
  for (const goal of scored)
    if (objectiveRejection(goal.complete)) {
      renderRejectedCount++;
      if (renderRejected.length < 16)
        renderRejected.push({
          root: goal.candidate.root,
          rule: store[goal.candidate.root.app].rule,
          error: objectiveRejection(goal.complete)!,
        });
      counters.discarded++;
    }
  const ranked = scored
    .filter((goal) => !objectiveRejection(goal.complete))
    .sort((a, b) =>
      compareProofRank(
        {
          cost: (a.complete && 'cost' in a.complete ? a.complete.cost : undefined) ?? a.proof.quality!.cost,
          blocks: 0,
          signature: (a.complete && 'signature' in a.complete ? a.complete.signature : undefined) ?? a.signature,
        },
        {
          cost: (b.complete && 'cost' in b.complete ? b.complete.cost : undefined) ?? b.proof.quality!.cost,
          blocks: 0,
          signature: (b.complete && 'signature' in b.complete ? b.complete.signature : undefined) ?? b.signature,
        },
      ),
    );
  // Full mathematical ranking precedes presentation. Keep a bounded set of printable rivals;
  // a failed presenter never consumes a retained slot or suppresses the next candidate.
  for (const [index, goal] of ranked.entries()) {
    if (completed.size >= limits.alternatives) {
      omittedGoals += ranked.length - index;
      caps.add('alternatives');
      break;
    }
    let renderPlan: SchoolRenderPlan;
    try {
      renderPlan = buildSchoolRenderPlan(snapshot, goal.proof, registry, {
        policy: request.renderPolicy,
        schoolPresentation: request.schoolPresentation,
      });
    } catch (error) {
      renderRejectedCount++;
      if (renderRejected.length < 16)
        renderRejected.push({ root: goal.candidate.root, rule: store[goal.candidate.root.app].rule, error: String(error) });
      counters.discarded++;
      yield;
      continue;
    }
    const printable = { candidate: goal.candidate, proof: goal.proof, renderPlan };
    completed.set(goal.signature, printable);
    best ??= printable;
    yield;
  }
  if (extraction.dropped) caps.add('alternatives');
  if (extraction.depthRejected) caps.add('depth');
  const stats = immutable({ ...counters, caps: [...caps].sort(compare), pruned: [...pruned] });
  const memoEnd = memo.statistics();
  const diagnostics = immutable({
    ...agenda.diagnostics(),
    ruleCheckMemo: {
      ...memoEnd,
      hits: memoEnd.hits - memoStart.hits,
      misses: memoEnd.misses - memoStart.misses,
      evictions: memoEnd.evictions - memoStart.evictions,
    },
    inference: {
      manifest: 'compact-inference-v1' as const,
      inheritedTemplates,
      concreteApplications,
      extractionGoalLimit,
      pendingTemplates: [...pending]
        .map((id) => ({ rule: workspace.edges[id].rule, reason: failedWitnesses.get(id) ?? 'unavailable-premise' }))
        .slice(0, 16),
      pendingTemplateCount: pending.size,
      ...workspace.statistics(),
      witnessValidations,
      materializations,
      extractionCharges,
      extraction,
    },
    firstAdmissions: [...firstAdmissions.values()],
    attemptedHits,
    frontierAdditions: available.size,
    frontierEvictions: 0,
    chargedGoals,
    renderRejected,
    renderRejectedCount,
  });
  observation?.prepare(workspace);
  request.retainWorkspace?.(workspace);
  const archive = immutable(store);
  if (!best)
    return {
      status: 'not-found',
      reason: caps.size ? 'budget' : renderRejectedCount ? 'presentation' : pruned.size ? 'pruned' : 'closure-exhausted',
      store: archive,
      stats,
      agenda: diagnostics,
    };
  const final = replay(snapshot, best.candidate, archive, registry, limits, request.authority, { context, goalPolicy: request.goalPolicy });
  if (!final.ok) throw Error(`Final inference replay failed: ${final.error}`);
  return {
    status: 'proved',
    candidate: best.candidate,
    proof: final.proof,
    renderPlan: best.renderPlan,
    store: archive,
    stats,
    agenda: diagnostics,
    search: caps.size || !extraction.exhausted ? 'bounded' : 'exhausted',
    ...(request.retainGoals
      ? {
          // Proof records are already owned; checked render plans also carry identity-bound Map metadata.
          completedGoals: Object.freeze([...completed.values()].map((goal) => Object.freeze(goal))),
          goalCollection: { retained: completed.size, omitted: omittedGoals },
        }
      : {}),
  };

  function admit(proposal: RuleProposal, selected: readonly InferenceSupportRef[]): void {
    const stamp = stableKey([proposal.binding, proposal.premises]);
    if (attempted.has(stamp)) {
      attemptedHits++;
      return;
    }
    attempted.add(stamp);
    const premises = proposal.premises.map((key) => workspace.fact(key)!);
    let found;
    try {
      found = observePhase('rule-check-cache', () => workspace.intern(proposal.binding, premises, memo, limits));
    } catch (error) {
      if (error instanceof Error && error.message === 'Inference facts capacity') {
        capacity('facts');
        return;
      }
      if (error instanceof Error && error.message === 'Inference applications capacity') {
        capacity('applications');
        return;
      }
      throw error;
    }
    if (!found) {
      counters.discarded++;
      return;
    }
    if (found.added) counters.applications++;
    if (!firstAdmissions.has(found.edge.rule))
      firstAdmissions.set(found.edge.rule, {
        rule: found.edge.rule,
        sequence: counters.applications,
        outputs: found.edge.outputs.slice(0, 2).map((id) => factKey(workspace.facts[id]).slice(0, 1024)),
        omittedOutputs: Math.max(0, found.edge.outputs.length - 2),
        truncatedOutputs: found.edge.outputs.slice(0, 2).filter((id) => factKey(workspace.facts[id]).length > 1024).length,
      });
    pending.add(found.edge.id);
    const publish: number[] = [];
    for (const id of pending) {
      const edge = workspace.edges[id];
      if (edge.outputs.every((fact) => available.has(fact))) {
        pending.delete(id);
        continue;
      }
      const related = new Set<number>(),
        seenFacts = new Set<number>(),
        queue = [...edge.premises];
      while (queue.length) {
        const fact = queue.pop()!;
        if (seenFacts.has(fact)) continue;
        seenFacts.add(fact);
        for (const producer of workspace.producers(fact)) {
          if (related.has(producer.inference)) continue;
          related.add(producer.inference);
          queue.push(...workspace.edges[producer.inference].premises);
        }
      }
      const revision = [...related].sort((a, b) => a - b).join(',');
      if (pendingRevisions.get(id) === revision) continue;
      pendingRevisions.set(id, revision);
      const inputs = id === found.edge.id ? selected : edge.premises.map((fact) => workspace.witness(fact));
      if (inputs.some((ref) => !ref)) continue;
      let support: InferenceSupportRef = immutable({
        node: { namespace: workspace.namespace, edge, inference: id, premises: inputs as readonly InferenceSupportRef[] },
        output: 0,
      });
      let concrete = materialize(support);
      let checked = !concrete
        ? { ok: false as const, error: 'Incompatible concrete inference' }
        : failedWitnesses.has(id)
          ? { ok: false as const, error: 'Previously incompatible first witnesses' }
          : observePhase('candidate-verification', () => {
              witnessValidations++;
              return verifyWitness(concrete!.candidate, concrete!.store);
            });
      if (!checked.ok) {
        if (!failedWitnesses.has(id)) {
          capFromReplay(checked.error);
          counters.discarded++;
          failedWitnesses.set(id, checked.error);
        }
        // A valid template may need a different combination of owners than the first witnesses.
        // Search concrete support only for this exceptional new-fact admission.
        const recovery = extractionStats();
        let recoveryWork = 0;
        for (const alternative of extractInference(workspace, [edge.outputs[0]], {
          rootInference: id,
          queueLimit: request.completeObjective ? limits.applications : Math.min(limits.applications, limits.alternatives * 32),
          depth: limits.depth,
          stats: recovery,
          spend: () => ++recoveryWork <= 512 && spend('combinations', false),
        })) {
          if (!alternative || alternative.node.inference !== id) continue;
          const replacement = materialize(alternative);
          if (!replacement) continue;
          witnessValidations++;
          const validation = verifyWitness(replacement.candidate, replacement.store);
          if (!validation.ok) {
            capFromReplay(validation.error);
            counters.discarded++;
            continue;
          }
          support = alternative;
          concrete = replacement;
          checked = validation;
          break;
        }
        if (!checked.ok) {
          if (!recovery.exhausted) caps.add('alternatives');
          continue;
        }
      }
      if (!concrete) continue;
      if (!keep(concrete.store)) {
        discoveryStopped = true;
        return;
      }
      for (const [output, fact] of edge.outputs.entries())
        if (!available.has(fact)) {
          workspace.establish(fact, { ...support, output });
          available.add(fact);
          publish.push(fact);
          counters.facts++;
        }
      pending.delete(id);
    }
    if (publish.length)
      agenda.notify(
        publish.map((id) => workspace.facts[id]),
        publish.map((id) => factKey(workspace.facts[id])),
      );
  }
}
