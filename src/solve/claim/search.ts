import { observationEnabled, observePhase, observeProofEvent } from '../observation';
import { runInferenceSearch } from './inferenceSearch';
import { bindCheckedInferenceViewObservation } from './inferenceViewObservation';
import { createProofAgenda } from './agenda';
import { createRuleCheckMemo } from './ruleCheckMemo';
import { compareProofRank, objectiveRejection, rankCompleteProof } from './ranking';
import { createFactIndex } from './factIndex';
import { applicationId, compare, factKey, immutable, stableKey } from './identity';
import { proofContext, ruleAllowed } from './policy';
import { buildSchoolRenderPlan } from './render';
import { checkedProofQuality, completeProofArithmetic, proofSemanticSignature } from './proofQuality';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import { createReplaySession, replay, searchLimits } from './replay';
import type {
  Application,
  Candidate,
  Claim,
  EvidenceRef,
  ReplayedProof,
  RenderPlan,
  RuleProposal,
  ObjectiveRejection,
  RuleId,
  SearchLimits,
  SearchRequest,
  SearchResult,
  SearchStats,
} from './types';

interface Alternative {
  readonly completeRank?: { readonly cost: number; readonly signature: string } | ObjectiveRejection;
  readonly identity: string;
  readonly candidate: Candidate;
  readonly proof: ReplayedProof;
  readonly signature: string;
  /** False when building the render plan of this root throws. */
  readonly presentable: boolean;
  readonly renderError?: string;
  readonly renderPlan: SchoolRenderPlan;
}
const rank = (a: Alternative, b: Alternative): number =>
  compareProofRank(
    {
      cost: a.completeRank && 'rejected' in a.completeRank ? Infinity : (a.completeRank?.cost ?? a.proof.quality?.cost ?? a.proof.cost),
      blocks: 0,
      get signature() {
        return (a.completeRank && 'signature' in a.completeRank ? a.completeRank.signature : undefined) ?? a.signature;
      },
    },
    {
      cost: b.completeRank && 'rejected' in b.completeRank ? Infinity : (b.completeRank?.cost ?? b.proof.quality?.cost ?? b.proof.cost),
      blocks: 0,
      get signature() {
        return (b.completeRank && 'signature' in b.completeRank ? b.completeRank.signature : undefined) ?? b.signature;
      },
    },
  );
export interface SearchJob<Plan extends SchoolRenderPlan = RenderPlan> {
  /** Undefined is pending work, never an answer or a mathematical refusal. */
  resume(maxDispatches?: number): SearchResult<Plan> | undefined;
  /** Latest independently checked partial extraction, without completing or restarting discovery. */
  current?(): SearchResult<Plan> | undefined;
}

/** Bounded alternative-DAG search. A frontier eviction never rewrites archived provenance. */
export function search(request: SearchRequest): SearchResult;
export function search(request: SearchRequest<SchoolContinuationPolicy | undefined>): SearchResult<SchoolRenderPlan>;
export function search(request: SearchRequest<SchoolContinuationPolicy | undefined>): SearchResult<SchoolRenderPlan> {
  const job = createSearchJob(request);
  let result: SearchResult<SchoolRenderPlan> | undefined;
  while (!(result = job.resume())) {
    /* Resume the same archive, agenda and producer stage. */
  }
  return result;
}

export function createSearchJob(request: SearchRequest): SearchJob;
export function createSearchJob(request: SearchRequest<SchoolContinuationPolicy | undefined>): SearchJob<SchoolRenderPlan>;
export function createSearchJob(request: SearchRequest<SchoolContinuationPolicy | undefined>): SearchJob<SchoolRenderPlan> {
  if ((request.continuation?.length || request.preparedContinuation) && !request.workspace)
    throw Error('Fragment continuation requires an inference workspace');
  if (request.continuation?.length && request.preparedContinuation) throw Error('Ambiguous fragment continuation');
  const inferenceObservation = bindCheckedInferenceViewObservation(request.workspace !== undefined);
  // Capture owned data before the first slice, including when a caller resumes the job later.
  request = {
    ...request,
    workspace: request.workspace?.fork(),
    snapshot: immutable(request.snapshot),
    context: proofContext(request.context),
    limits: searchLimits(request.limits),
    rules: Object.freeze(request.rules.map((rule) => Object.freeze({ ...rule }))),
    ...(request.continuation ? { continuation: immutable(request.continuation) } : {}),
  };
  let current: SearchResult<SchoolRenderPlan> | undefined;
  const callerCheckpoint = request.onCheckpoint;
  request = {
    ...request,
    onCheckpoint: (value) => {
      current = value;
      callerCheckpoint?.(value);
    },
  };
  const iterator = request.workspace ? runInferenceSearch(request, inferenceObservation) : runSearch(request);
  let result: SearchResult<SchoolRenderPlan> | undefined;
  return {
    current: () => result ?? current,
    resume(maxDispatches = 64) {
      if (!Number.isSafeInteger(maxDispatches) || maxDispatches < 1 || maxDispatches > 1_000_000) throw Error('Invalid search slice');
      if (result) return result;
      inferenceObservation?.beforeResume();
      return observePhase('search', () => {
        for (let i = 0; i < maxDispatches; i++) {
          let next: IteratorResult<void, SearchResult<SchoolRenderPlan>>;
          try {
            next = iterator.next();
          } catch (error) {
            inferenceObservation?.discard();
            throw error;
          }
          if (next.done) {
            result = next.value;
            inferenceObservation?.deliver(result);
            return result;
          }
        }
        return undefined;
      });
    },
  };
}

function* runSearch(request: SearchRequest<SchoolContinuationPolicy | undefined>): Generator<void, SearchResult<SchoolRenderPlan>> {
  const snapshot = immutable(request.snapshot);
  const limits = searchLimits(request.limits, snapshot);
  const context = proofContext(request.context);
  if ((context.method === 'volume' || request.snapshot.section) && !request.goalPolicy)
    throw new Error(request.snapshot.section ? 'Section proof requires a goal policy' : 'Volume proof requires a goal policy');
  const rules = [...request.rules].sort((a, b) => compare(a.id, b.id));
  if (new Set(rules.map((rule) => rule.id)).size !== rules.length) throw new Error('Duplicate rule registration');
  const replayCandidate = createReplaySession(
    snapshot,
    rules,
    limits,
    request.authority,
    context,
    false,
    true,
    'full-cooutput-ancestor-v1',
  );
  const store: Record<string, Application> = Object.create(null);
  const facts = new Map<string, Claim>(),
    frontier = new Map<string, Alternative[]>();
  const frontierRevisions = new Map<string, number>();
  const chargedGoals: { root: EvidenceRef; accepted: boolean }[] = [];
  let attemptedHits = 0,
    frontierAdditions = 0,
    frontierEvictions = 0;
  const firstAdmissions = new Map<
    RuleId,
    { rule: RuleId; sequence: number; outputs: string[]; omittedOutputs: number; truncatedOutputs: number }
  >();
  const checkedBindings = request.ruleCheckMemo ?? createRuleCheckMemo(rules, context);
  const memoStart = checkedBindings.statistics();
  const attempted = new Set<string>(),
    caps = new Set<keyof SearchLimits>();
  const pruned = new Set<'incompatible-producers'>();
  const counters = { proposals: 0, combinations: 0, expansions: 0, goals: 0, applications: 0, facts: 0, discarded: 0 };
  let stopped = false,
    best: Alternative | undefined;
  // With deferred producers, stage A keeps one per fact and the rest are widened in place afterwards.
  let alternativeCap =
      request.producers === undefined || request.producers === 'all' ? limits.alternatives : Math.min(1, limits.alternatives),
    proposalCeiling = limits.proposals;
  const reserve = new Set<string>();
  const charge = (key: 'proposals' | 'combinations' | 'expansions' | 'goals'): boolean => {
    if (!request.prolongedWork && counters[key] >= (key === 'proposals' ? Math.min(limits.proposals, proposalCeiling) : limits[key])) {
      caps.add(key);
      stopped = true;
      return false;
    }
    counters[key]++;
    return true;
  };
  const bounded = (key: keyof SearchLimits) => {
    caps.add(key);
    stopped = true;
    if (request.prolongedWork) request.onResidentCapacity?.();
  };
  const capFromReplay = (error: string) => {
    if (error.includes('depth budget')) caps.add('depth');
    if (error.includes('Goal corner budget')) caps.add('goalCorners');
    if (error.includes('Auxiliary point budget')) caps.add('auxiliaries');
    if (error.includes('operation budget')) caps.add('replayOperations');
  };
  // Semantic presentation can depend on the root output slot, as well as the immutable premise DAG.
  // A presentation error while ranking is a property of that candidate, never of the whole search.
  const plans = new Map<string, SchoolRenderPlan | { readonly failed: string }>();
  const completed = new Map<string, Alternative>();
  let omittedGoals = 0;
  const renderRejected: { root: EvidenceRef; rule: string; error: string }[] = [];
  let renderRejectedCount = 0;
  // A goal is rated once, after its arithmetic ledger is complete; `rated` false defers that.
  const alternative = (candidate: Candidate, proof: ReplayedProof, rated = true): Alternative => {
    let signature: string | undefined;
    const claim = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
    const completeRank = rated && claim && request.goal(claim) ? rankCompleteProof(request, snapshot, proof, rules) : undefined;
    const plan = (): SchoolRenderPlan | { readonly failed: string } => {
      const key = stableKey([candidate.root.app, candidate.root.output]);
      let found = plans.get(key);
      if (!found) {
        try {
          found = buildSchoolRenderPlan(snapshot, proof, rules, {
            policy: request.renderPolicy,
            schoolPresentation: request.schoolPresentation,
          });
        } catch (error) {
          found = { failed: error instanceof Error ? error.message : String(error) };
        }
        plans.set(key, found);
      }
      return found;
    };
    return {
      completeRank,
      identity: stableKey([candidate.root, candidate.applications]),
      candidate,
      proof,
      get renderPlan() {
        const found = plan();
        if ('failed' in found) throw Error(found.failed);
        return found;
      },
      get presentable() {
        return !objectiveRejection(completeRank) && !('failed' in plan());
      },
      get renderError() {
        const found = plan();
        return objectiveRejection(completeRank) ?? ('failed' in found ? found.failed : undefined);
      },
      get signature() {
        return (signature ??= proofSemanticSignature(proof));
      },
    };
  };
  const index = createFactIndex();
  const agenda = createProofAgenda<Alternative>({
    ...(request.prolongedWork ? { proposalCapacity: { limit: limits.proposals, reached: () => bounded('proposals') } } : {}),
    rules: rules.filter((rule) => ruleAllowed(rule, context)),
    publish: (claims, spend) =>
      index.append(
        claims.map((claim) => ({ key: factKey(claim), claim })),
        spend,
      ),
    view: (spend, shapes, kinds) => {
      const entries = kinds ? index.captureKinds(kinds, spend) : index.capture(shapes, spend);
      return (
        entries && {
          snapshot,
          facts: entries,
          byKey: index.keyed(entries),
          byShape: index.shaped(entries),
          factRevision: shapes === undefined ? index.revision : undefined,
          spend,
        }
      );
    },
    frontier: (key) => ({ revision: frontierRevisions.get(key) ?? 0, alternatives: (frontier.get(key) ?? []).slice(0, alternativeCap) }),
    identity: (entry) => entry.identity,
    spend: charge,
    stopped: () => stopped,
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
  while (!observePhase('agenda-scheduling', () => agenda.run(1))) yield;
  if (request.prolongedWork && stopped) {
    request.onResidentCapacity?.();
    for (;;) yield;
  }
  // A producer-stage transition cannot spend a second dispatch inside the same slice slot.
  yield;
  if (!stopped && reserve.size && (!best || request.producers === 'first-then-all' || request.prolongedWork)) {
    // Stage B: re-admit the deferred producers of facts that had several, and combine only the new tuples.
    // A proof already found may use at most as much again to improve; without one, the whole budget remains.
    if (best && !request.prolongedWork) proposalCeiling = Math.min(limits.proposals, counters.proposals * 2);
    alternativeCap = limits.alternatives;
    const widened = [...reserve].sort(compare);
    for (const key of widened) frontierRevisions.set(key, (frontierRevisions.get(key) ?? 0) + 1);
    reserve.clear();
    agenda.notify([], widened);
    while (!observePhase('agenda-scheduling', () => agenda.run(1))) yield;
    if (request.prolongedWork && stopped) {
      request.onResidentCapacity?.();
      for (;;) yield;
    }
  }
  // Deferred producers that were never combined make the closure bounded, not exhausted.
  if (reserve.size) caps.add('alternatives');
  const stats: SearchStats = immutable({ ...counters, caps: [...caps].sort(compare), pruned: [...pruned] });
  const archive = immutable(store);
  const diagnose = () =>
    immutable({
      ...agenda.diagnostics(),
      ruleCheckMemo: {
        ...checkedBindings.statistics(),
        hits: checkedBindings.statistics().hits - memoStart.hits,
        misses: checkedBindings.statistics().misses - memoStart.misses,
        evictions: checkedBindings.statistics().evictions - memoStart.evictions,
      },
      firstAdmissions: [...firstAdmissions.values()],
      attemptedHits,
      frontierAdditions,
      frontierEvictions,
      chargedGoals,
      renderRejected,
      renderRejectedCount,
    });
  if (!best)
    return {
      agenda: diagnose(),
      status: 'not-found',
      reason: caps.size ? 'budget' : renderRejectedCount ? 'presentation' : pruned.size ? 'pruned' : 'closure-exhausted',
      store: archive,
      stats,
    };
  const final = replay(snapshot, best.candidate, archive, rules, limits, request.authority, { context, goalPolicy: request.goalPolicy });
  if (!final.ok) throw new Error(`Final proof replay failed: ${final.error}`);
  let renderPlan: SchoolRenderPlan;
  try {
    renderPlan = buildSchoolRenderPlan(snapshot, final.proof, rules, {
      policy: request.renderPolicy,
      schoolPresentation: request.schoolPresentation,
    });
  } catch (error) {
    reject(best.candidate.root, error instanceof Error ? error.message : String(error));
    return { agenda: diagnose(), status: 'not-found', reason: 'presentation', store: archive, stats };
  }
  return {
    agenda: diagnose(),
    status: 'proved',
    ...(request.retainGoals
      ? {
          // Proof records are already owned; checked render plans also carry identity-bound Map metadata.
          completedGoals: Object.freeze(
            [...completed.values()].map((goal) =>
              Object.freeze({ candidate: goal.candidate, proof: goal.proof, renderPlan: goal.renderPlan }),
            ),
          ),
          goalCollection: { retained: completed.size, omitted: omittedGoals },
        }
      : {}),
    renderPlan,
    candidate: best.candidate,
    proof: final.proof,
    store: archive,
    stats,
    search: caps.size || pruned.size ? 'bounded' : 'exhausted',
  };

  function reject(root: EvidenceRef, error: string): void {
    renderRejectedCount++;
    if (renderRejected.length < 16) renderRejected.push({ root, rule: store[root.app]?.rule ?? '', error });
  }

  function admit(proposal: RuleProposal, selected: readonly Alternative[]): void {
    const rule = rules.find((item) => item.id === proposal.binding.kind)!;
    const premises: EvidenceRef[] = selected.map((entry) => entry.candidate.root);
    const stamp = stableKey([proposal.binding, premises]);
    if (attempted.has(stamp)) {
      attemptedHits++;
      return;
    }
    attempted.add(stamp);
    if (request.prolongedWork && attempted.size > Math.max(32, limits.applications)) attempted.delete(attempted.values().next().value!);
    const premiseClaims = premises.map((ref) => store[ref.app].outputs[ref.output]);
    const checked = observePhase('rule-check-cache', () => checkedBindings.check(snapshot, context, rule, proposal.binding, premiseClaims));
    if (!checked || !checked.outputs.length || checked.outputs.length > limits.facts) {
      counters.discarded++;
      return;
    }
    const payload = {
      snapshot: snapshot.id,
      rule: rule.id,
      revision: rule.revision,
      binding: proposal.binding,
      premises,
      outputs: checked.outputs,
      introduces: checked.introduces,
    };
    const app: Application = immutable({ ...payload, id: applicationId(payload) });
    if (store[app.id]) {
      if (stableKey(store[app.id]) !== stableKey(app)) throw new Error('Application identity collision');
      return;
    }
    if (counters.applications >= limits.applications) {
      bounded('applications');
      return;
    }
    const added = new Set(app.outputs.map(factKey).filter((key) => !facts.has(key)));
    if (facts.size + added.size > limits.facts) {
      bounded('facts');
      return;
    }
    // Every cooutput has this same dependency closure. Own it once so candidate
    // identities and frontier comparisons reuse its immutable serialization.
    const ids = immutable([...new Set([...selected.flatMap((entry) => entry.candidate.applications), app.id])].sort(compare));
    // Evidence refs keep their exact producers. Independent equal cooutputs may coexist;
    // the explicitly selected discovery language normalizes ancestor repeats while replay checks ownership and the full DAG.
    const root = { app: app.id, output: 0, fact: factKey(app.outputs[0]) };
    const candidate = immutable({ root, applications: ids });
    const candidateStore = observePhase('candidate-store', () => {
      // Replay reads only the declared dependency closure. Keep its own-record lookup
      // isolated without copying unrelated archive entries or mutating accepted evidence.
      const selected: Record<string, Application> = Object.create(null);
      for (const id of ids) {
        if (id === app.id) selected[id] = app;
        else if (Object.hasOwn(store, id)) selected[id] = store[id];
      }
      return selected;
    });
    const result = observationEnabled()
      ? observePhase('candidate-verification', () => replayCandidate(candidate, candidateStore))
      : replayCandidate(candidate, candidateStore);
    if (!result.ok) {
      if (result.error === 'Conclusion depends on itself' || result.error === 'Conflicting construction ownership')
        pruned.add('incompatible-producers');
      capFromReplay(result.error);
      counters.discarded++;
      return;
    }
    store[app.id] = app;
    counters.applications++;
    if (!firstAdmissions.has(rule.id))
      firstAdmissions.set(rule.id, {
        rule: rule.id,
        sequence: counters.applications,
        outputs: app.outputs.slice(0, 2).map((claim) => factKey(claim).slice(0, 1024)),
        omittedOutputs: Math.max(0, app.outputs.length - 2),
        truncatedOutputs: app.outputs.slice(0, 2).filter((claim) => factKey(claim).length > 1024).length,
      });
    const newClaims: Claim[] = [],
      changedKeys: string[] = [];
    for (const [output, claim] of app.outputs.entries()) {
      const key = factKey(claim);
      if (!facts.has(key)) {
        facts.set(key, claim);
        newClaims.push(claim);
        counters.facts++;
      }
      const nextCandidate = immutable({ ...candidate, root: { app: app.id, output, fact: key } });
      let proof =
        output === 0
          ? result.proof
          : immutable({
              ...result.proof,
              root: nextCandidate.root,
              quality: checkedProofQuality(snapshot, { ...result.proof, root: nextCandidate.root }, rules, false),
            });
      const isGoal = request.goal(claim);
      let next = alternative(nextCandidate, proof, !isGoal);
      if (isGoal) {
        if (!charge('goals')) {
          omittedGoals++;
          return;
        }
        proof = completeProofArithmetic(snapshot, proof);
        next = alternative(nextCandidate, proof);
        const accepted = !request.goalPolicy || request.goalPolicy.accept(snapshot, proof);
        if (!request.prolongedWork || chargedGoals.length < 256) chargedGoals.push({ root: nextCandidate.root, accepted });
        if (accepted) observeProofEvent('first-checked-goal');
        if (accepted && !next.presentable) {
          // A root that cannot be printed never becomes the answer; it may still print inside a larger proof.
          reject(nextCandidate.root, next.renderError!);
          counters.discarded++;
        } else if (accepted) {
          if (request.retainGoals) {
            const semantic = next.signature;
            if (!completed.has(semantic)) {
              if (request.prolongedWork || completed.size < limits.goals) completed.set(semantic, next);
              else omittedGoals++;
              if (request.prolongedWork && completed.size > limits.goals) bounded('goals');
            }
          }
          if (!best || rank(next, best) < 0) best = next;
          if (request.prolongedWork)
            request.onCheckpoint?.({
              status: 'proved',
              candidate: best!.candidate,
              proof: best!.proof,
              renderPlan: best!.renderPlan,
              store: immutable(store),
              search: 'bounded',
              stats: immutable({ ...counters, caps: [...caps].sort(compare), pruned: [...pruned] }),
              ...(request.retainGoals
                ? {
                    completedGoals: [...completed.values()].map((goal) => ({
                      candidate: goal.candidate,
                      proof: goal.proof,
                      renderPlan: goal.renderPlan,
                    })),
                    goalCollection: { retained: completed.size, omitted: omittedGoals },
                  }
                : {}),
            });
        } else counters.discarded++;
      }
      const options = frontier.get(key) ?? [];
      if (options.some((existing) => stableKey(existing.candidate.applications) === stableKey(ids))) continue;
      const ranked = [...options, next].sort(rank);
      if (request.prolongedWork && ranked.length > limits.alternatives) bounded('alternatives');
      const retained = request.prolongedWork ? ranked : ranked.slice(0, limits.alternatives);
      if (ranked.length > retained.length) {
        counters.discarded += ranked.length - retained.length;
        caps.add('alternatives');
      }
      // The agenda sees only the active prefix; the rest waits in reserve for the widening stage.
      const before = options.slice(0, alternativeCap),
        active = retained.slice(0, alternativeCap);
      if (retained.length > active.length) reserve.add(key);
      if (active.length !== before.length || active.some((entry, i) => entry !== before[i])) {
        frontierRevisions.set(key, (frontierRevisions.get(key) ?? 0) + 1);
        changedKeys.push(key);
        frontierAdditions += active.filter((entry) => !before.includes(entry)).length;
        frontierEvictions += before.filter((entry) => !active.includes(entry)).length;
      }
      frontier.set(key, retained);
    }
    agenda.notify(
      newClaims.sort((a, b) => compare(factKey(a), factKey(b))),
      [...new Set(changedKeys)].sort(compare),
    );
  }
}
